"""Sete jogos, dois perfis físicos simulados, duas contas fictícias e laboratório local."""
import asyncio
import http.server
import threading
import json
import shutil
import uuid
from playwright.async_api import async_playwright, expect
import integracao as lab

games=json.loads(lab.lab.assets[lab.base+'catalogo.json'])['games']
base='http://127.0.0.1:18762/experimental/'
library=base+'biblioteca.html'

class Handler(lab.lab.Handler):
    def do_GET(self):
        self.path=self.path.split('?')[0]
        super().do_GET()


async def local(route):
    if route.request.url.startswith((base, 'http://127.0.0.1:18762/sgpa/',
                                     'http://127.0.0.1:9099/','http://127.0.0.1:8080/')):
        await route.continue_()
    else:
        await route.abort()


async def synced(page):
    await expect(page.locator('#network')).to_have_text('sincronizado',timeout=15000)


async def snapshot(page):
    return await page.evaluate("""async()=>{
      const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
      const {resume,emulator}=await import('/sgpa/emulador.mjs');
      const token=sessionStorage.getItem('demo-sgpa-tab');
      const identity=await resume(token);
      const core=await openExperimentalCore({account:identity.uid,token,gameScope:null});
      try {
        const local=core.manifests().flatMap(g=>g.contentIds.flatMap(id=>core.byContent(id)));
        return {local,remote:await emulator(identity).list(),pending:core.outbox().pending.length};
      } finally {core.close()}
    }""")


async def answer(page,game):
    await expect(page.locator('#exercise')).to_be_visible()
    assert await page.evaluate('document.documentElement.scrollWidth<=innerWidth')
    if game=='mat.lab.soma':
        await page.keyboard.type(str(sum(map(int,(await page.inner_text('#eq')).split('+')))))
    else:
        if game=='info.lab.associacao':
            for index,select in enumerate(await page.locator('#choices select').all(),1):
                await select.select_option(index=index)
        elif game in ('da.lab.atos','cart.lab.elementos'):
            for group in await page.locator('#choices fieldset').all():
                await group.locator('button').first.click()
        else:
            await page.locator('#choices button').first.click()
        submit=page.locator('#submit')
        if await page.evaluate('navigator.maxTouchPoints>0'):
            await submit.tap()
        else:
            await submit.press('Enter')
    await expect(page.locator('#status')).to_contain_text('salva localmente')


async def action(page,game,label,state):
    card=page.locator(f'#games [data-game="{game}"]')
    await card.get_by_role('button',name=label,exact=True).click()
    await expect(card.locator('strong')).to_have_text(state)
    await synced(page)


async def exercise(a,b,row,previous,second):
    game=row['manifest']['gameId']
    file=row['file']
    print('Início',game,flush=True)
    await a.goto(library)
    await synced(a)
    await action(a,game,'Ativar','ativo')
    links=a.locator(f'#suggestion a[href^="{file}?"]')
    await expect(links.first).to_be_visible()
    await expect(a.locator(f'#tree a[href="{file}"]').first).to_be_visible()
    await links.first.click()
    await synced(a)
    await b.goto(base+file)
    await synced(b)
    await expect(b.locator('#free')).to_be_visible()
    if file=='soma.html':
        await a.click('#startTask')
    else:
        await expect(a.locator('#target')).to_have_value(a.url.split('=')[-1])
        await a.locator('#tasks button').first.click()
    await expect(a.locator('#exercise')).to_be_visible()
    await synced(a)
    # O segundo perfil ainda não recebeu a reserva do primeiro.
    await b.click('#free')
    await expect(b.locator('#status')).to_contain_text('sessão ativa')
    await expect(b.locator('#exercise')).to_be_hidden()
    await a.context.set_offline(True)
    await answer(a,game)
    await expect(a.locator('#network')).to_contain_text('pendente')
    await a.click('#pause')
    await expect(a.locator('#pause')).to_have_text('Retomar')
    await a.route(lab.firestore,lambda r:r.abort())
    await a.context.set_offline(False)
    await a.reload()
    await expect(a.locator('#pause')).to_have_text('Retomar')
    await expect(a.locator("#network")).to_contain_text("erro")
    await a.unroute(lab.firestore)
    pending=await snapshot(a)
    assert pending['pending']==1 and len(pending['local'])==len(previous)+1
    assert len(pending['remote'])==len(previous)
    await a.context.set_offline(True)
    await a.context.set_offline(False)
    await synced(a)
    await lab.send(a)
    await lab.send(b)
    await expect(b.locator('#pause')).to_have_text('Retomar')
    await b.tap('#pause')
    await expect(b.locator('#pause')).to_have_text('Pausar')
    await synced(b)
    await lab.send(a)
    await expect(a.locator('#exercise')).to_be_hidden()
    await answer(b,game)
    await synced(b)
    await b.tap('#end')
    await expect(b.locator('#menu')).to_be_visible()
    await synced(b)
    await lab.send(a)
    await lab.send(b)
    if not previous:
        await lab.check_transfer(b)
    left,right=await snapshot(a),await snapshot(b)
    events=left['local']
    assert len(events)==len(previous)+2 and all(e in events for e in pending['local']+previous)
    assert len({e['attemptId'] for e in events})==len(events)
    current=[e for e in events if e['gameId']==game]
    assert len(current)==2 and len({e['sessionId'] for e in current})==1
    assert len({e['claim'] for e in current})==2
    for data in [left,right]:
        assert not data['pending']
        for key in ('local','remote'):
            assert len(data[key])==len(events) and all(e in data[key] for e in events)
    if file!='soma.html':
        assert await a.inner_text('#metrics')==await b.inner_text('#metrics')
    await lab.logout(b)
    await expect(b.locator('#activate')).to_be_visible()
    await lab.login(b,*second,create=not previous)
    await expect(b.locator('#activate')).to_be_visible()
    assert await snapshot(b)==dict(local=[],remote=[],pending=0)
    await lab.logout(b)
    await a.goto(library)
    await synced(a)
    await action(a,game,'Arquivar','arquivado')
    await expect(links).to_have_count(0)
    await action(a,game,'Reativar','ativo')
    restored=await snapshot(a)
    assert restored['local']==events
    await action(a,game,'Arquivar','arquivado')
    print(game,'OK',len(events),flush=True)
    return events


async def run():
    first,second=[('lab'+uuid.uuid4().hex,uuid.uuid4().hex) for _ in range(2)]
    async with async_playwright() as p:
        browser=await p.chromium.launch(executable_path=shutil.which('chromium'))
        pages=[]
        for mobile in [False,True]:
            context=await browser.new_context(service_workers='block',is_mobile=mobile,has_touch=mobile,
                viewport=dict(width=360 if mobile else 1100,height=780))
            await context.route('**/*',local)
            page=await context.new_page()
            await page.goto(library)
            await lab.login(page,*first,create=not mobile)
            pages.append(page)
        a,b=pages
        history=[]
        for row in games:
            if history:
                await lab.login(b,*first)
            history=await exercise(a,b,row,history,second)
        await lab.logout(a)
        await browser.close()


if __name__=='__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18762),Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(run())
