"""Testes de ponta a ponta. Exigem os emuladores locais do projeto demo-sgpa."""
import asyncio
import http.server
import shutil
import threading
import uuid
from playwright.async_api import async_playwright, expect
import sincronizacao as lab

base = lab.url + 'experimental/'
firestore = 'http://127.0.0.1:8080/**'


async def login(page, alias, password, create=False):
    await page.click('#access summary')
    await page.fill('#alias', alias)
    await page.fill('#password', password)
    async with page.expect_navigation():
        await page.click('#signup' if create else '#credentials button:first-of-type')
    await expect(page.locator('#network')).to_have_text('sincronizado')


async def logout(page):
    async with page.expect_navigation():
        await page.click('#exit')
    await expect(page.locator('#network')).to_have_text('local')


async def send(page):
    await page.click('#send')
    await expect(page.locator('#network')).to_have_text('sincronizado')


async def play(page, correct=True, planned=False):
    await page.click('#startTask' if planned else '#free')
    await expect(page.locator('#play')).to_be_visible()
    await answer_and_end(page,correct)


async def answer_and_end(page,correct=True):
    n = sum(map(int,(await page.inner_text('#eq')).split('+')))
    await page.keyboard.type(str(n) if correct else '0'*len(str(n)) if n else '1')
    await expect(page.locator('#status')).to_contain_text('salva localmente')
    await page.click('#end')
    await expect(page.locator('#play')).to_be_hidden()


async def check_transfer(page):
    """Reabrir o diário do perfil de teste sem assumir sessão ou alterar eventos."""
    events, boundary = await page.evaluate("""async()=>{
      const {resume}=await import('/sgpa/emulador.mjs');
      const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
      const token=sessionStorage.getItem('demo-sgpa-tab');
      const {uid}=await resume(token);
      const core=await openExperimentalCore({account:uid,token,gameScope:null});
      const ids=JSON.parse(document.querySelector('#learning-meta').textContent).contentIds;
      const rows=ids.flatMap(id=>core.byContent(id));
      for(const b of core.planning().blocks)
        if(b.residualV1) rows.push(JSON.parse(b.residualV1));
      const boundary=core.confirmedUntil();
      core.close();
      return [rows,boundary];
    }""")
    spans = sorted((start,end) for e in events
                   for start,end in zip(e['spansV1'][::2],e['spansV1'][1::2]))
    assert len([e for e in events if 'attemptId' in e]) == 2
    assert boundary == spans[-1][1]*10
    assert all(a[1]<=b[0] for a,b in zip(spans,spans[1:]))
    assert sum(end-start for start,end in spans)==sum(round(e['activeSeconds']*100) for e in events)


async def summary(page):
    return await page.evaluate("""async()=>{
      const {resume}=await import('/sgpa/emulador.mjs');
      const {uid}=await resume(sessionStorage.getItem('demo-sgpa-tab'));
      const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
      const core=await openExperimentalCore({account:uid,token:sessionStorage.getItem('demo-sgpa-tab')});
      const events=core.byContent('mat.soma');
      const {summarizeProgress}=await import('/sgpa/matematica.mjs');
      const s=summarizeProgress(events);
      const {pending,dirty}=core.outbox();
      const rows=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('demo-sgpa-integrado-'+uid);
        req.onsuccess=()=>{
          const db=req.result, read=db.transaction('eventos').objectStore('eventos').getAll();
          read.onsuccess=()=>{db.close();resolve(read.result)};
          read.onerror=()=>reject(read.error);
        };
        req.onerror=()=>reject(req.error);
      });
      core.close();
      return {events,items:[...s.items],active:s.activeSeconds,dirty,pending:pending.length,
        local:rows.filter(r=>r.action==='startSession').length};
    }""")


async def configure(page, n):
    await page.fill('#weekly',str(n))
    await page.click('#replan')
    await expect(page.locator('#status')).to_contain_text('Disponibilidade salva')


async def run(p):
    browser = await p.chromium.launch(executable_path=shutil.which('chromium'))
    pages = []
    for mobile in [False,True]:
        ctx = await browser.new_context(service_workers='block',is_mobile=mobile,has_touch=mobile,
            viewport={'width':360 if mobile else 1100,'height':780})
        await ctx.route('**/*', lab.route_local)
        page = await ctx.new_page()
        page.set_default_timeout(8000)
        await page.goto(base+'soma.html')
        pages.append(page)
    a,b = pages
    alias,secret = 'lab'+uuid.uuid4().hex,uuid.uuid4().hex
    await login(a,alias,secret,True)
    await login(b,alias,secret)
    for page in pages:
        await page.click('#activate')
        await expect(page.locator('#free')).to_be_visible()
        await expect(page.locator('#network')).to_have_text('sincronizado', timeout=15000)

    accepted = set()
    async def lose(route):
        if route.request.method == 'PATCH':
            reply = await route.fetch()
            if reply.ok:
                accepted.add(route.request.url)
            else:
                assert route.request.url in accepted and reply.status in (403,409)
        await route.abort()
    # D04 perde a confirmação da resposta, depois de obter a reserva.
    await a.click('#free')
    await expect(a.locator('#play')).to_be_visible()
    await expect(a.locator('#network')).to_have_text('sincronizado')
    await a.route(firestore, lose)
    await answer_and_end(a)
    await expect(a.locator('#network')).to_contain_text('erro')
    await send(b)
    await expect(b.locator('#history')).to_contain_text('· 1')
    await a.unroute(firestore)
    await send(a)
    assert len((await summary(a))['events']) == 1
    print('D04 OK')
    await send(b)
    await play(b,False)
    await expect(b.locator('#network')).to_have_text('sincronizado')
    await send(a)
    assert (await summary(a))['events'] == (await summary(b))['events']
    print('D05 OK')

    # D07: a queda ocorre durante uma sessão confirmada.
    await a.click('#free')
    await expect(a.locator('#play')).to_be_visible()
    await expect(a.locator('#network')).to_have_text('sincronizado')
    await a.context.set_offline(True)
    await answer_and_end(a)
    await configure(a,110)
    await expect(a.locator('#network')).to_contain_text('pendente')
    await a.route(firestore,lambda r:r.abort())
    await a.context.set_offline(False)
    await a.reload()
    await expect(a.locator('#weekly')).to_have_value('110')
    data = await summary(a)
    assert data['dirty'] and data['pending']==1
    await a.context.set_offline(True)
    await a.unroute(firestore)
    await a.context.set_offline(False)
    await expect(a.locator('#network')).to_have_text('sincronizado')
    await send(b)
    await expect(b.locator('#weekly')).to_have_value('110')
    assert len((await summary(b))['events'])==3
    print('D07 OK')

    # D06 não autoriza duas posses simultâneas do mesmo jogo. Concorrer
    # escrita e leitura nos dois sentidos e disputar as revisões do plano.
    await asyncio.gather(play(a,False),send(b))
    await expect(a.locator('#network')).to_have_text('sincronizado')
    await send(b)
    await asyncio.gather(play(b),send(a))
    for page in pages:
        await expect(page.locator('#network')).to_have_text('sincronizado')
        await send(page)
    await send(a)
    left,right=await summary(a),await summary(b)
    assert left['local']==3 and right['local']==2
    assert len({e['attemptId'] for e in left['events']})==5
    assert left['events']==right['events'] and left['items']==right['items']
    # A Soma registra centésimos. Evitar diferenças de soma binária entre JS e Python.
    assert left['active'] == right['active']
    # Oráculo independente: conjunto dos centésimos ocupados, sem usar
    # o algoritmo de ordenação do cliente. Verificar também cada duração.
    occupied=set()
    for event in left['events']:
        spans=event['spansV1']
        assert len(spans)%2==0
        measured=0
        for start,end in zip(spans[::2],spans[1::2]):
            assert 0 < end-start <= 8640000
            measured+=end-start
            occupied.update(range(start,end))
        assert measured==round(event['activeSeconds']*100)
    assert round(left['active']*100)==len(occupied)
    for selector in ['#metrics','#budget','#reason','#task']:
        assert await a.inner_text(selector)==await b.inner_text(selector)
    await b.context.set_offline(True)
    await configure(b,200)
    await configure(a,300)
    await expect(a.locator('#network')).to_have_text('sincronizado')
    await b.context.set_offline(False)
    await expect(b.locator('#collision')).to_be_visible()
    await b.reload()
    await expect(b.locator('#collision')).to_be_visible()
    await b.click('#mine')
    await expect(b.locator('#network')).to_have_text('sincronizado')
    await send(a)
    await expect(a.locator('#weekly')).to_have_value('200')
    print('D06 OK')

    # Etapa 20: ambos recuperam o mesmo vínculo, sem duplicar o bloco.
    await play(a,planned=True)
    await expect(a.locator('#network')).to_have_text('sincronizado')
    await send(b)
    await expect(a.locator('#progress')).to_contain_text('Interrompida')
    await expect(b.locator('#progress')).to_have_text(await a.inner_text('#progress'))
    progress = await a.inner_text('#progress')
    await send(a)
    await expect(a.locator('#progress')).to_have_text(progress)
    left,right = await summary(a),await summary(b)
    assert left['events']==right['events'] and len(left['events'])==6
    assert left['active']==right['active']
    # S01–S03: requisições diretas ao mesmo documento gerado pela Soma.
    owner = await a.evaluate("""async()=>{
      const token=sessionStorage.getItem('demo-sgpa-tab');
      return (await (await import('/sgpa/emulador.mjs')).resume(token)).uid;
    }""")
    async def rules(page, kind):
        return await page.evaluate("""async ([owner,id,kind])=>{
          const base='http://127.0.0.1:8080/v1/projects/demo-sgpa/databases/(default)/documents/users/'+owner+'/attempts/';
          const headers={'Content-Type':'application/json'};
          if(kind!=='anonymous') headers.Authorization='Bearer '+sessionStorage.getItem('demo-sgpa-tab');
          const options={headers,redirect:'error',cache:'no-store'};
          const read=await fetch(base+id,options);
          const data=await read.json();
          if(kind==='invalid'){
            if(!read.ok) return false;
            window.testFields=data.fields;
          } else if(read.status!==403 || data.error?.status!=='PERMISSION_DENIED') return false;
          const next=crypto.randomUUID();
          const fields={...window.testFields,attemptId:{stringValue:next}};
          if(kind==='invalid') fields.score={integerValue:'-1'};
          const write=await fetch(base+next,{...options,method:'PATCH',body:JSON.stringify({fields})});
          return write.status===403 && (await write.json()).error?.status==='PERMISSION_DENIED';
        }""",[owner,left['events'][0]['attemptId'],kind])
    assert await rules(a,'invalid')
    assert await rules(a,'anonymous')
    # Após troca de conta, usar um documento válido gerado a partir da evidência fictícia.
    fields=await a.evaluate('window.testFields')
    print('S01 S03 OK')
    await b.goto(base+'biblioteca.html')
    await expect(b.locator('#suggestion')).to_contain_text('Soma')
    for page in pages:
        await logout(page)
        await login(page,'lab'+uuid.uuid4().hex,secret,True)
        assert (await summary(page))['events']==[]
        await page.evaluate('fields=>{window.testFields=fields}', fields)
        assert await rules(page,'other')
        await page.evaluate('delete window.testFields')
        if page==a:
            await expect(page.locator('#metrics')).to_contain_text('Não avaliado')
            await expect(page.locator('#weekly')).to_have_value('420')
        else:
            await expect(page.locator('#games [data-game="mat.lab.soma"] strong')).to_have_text('inativo')
        await logout(page)
        await login(page,alias,secret)
        assert (await summary(page))['events']==left['events']
    print('S02 S05 OK')
    await browser.close()


async def main():
    async with async_playwright() as p:
        await run(p)


if __name__=='__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),lab.Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(main())
