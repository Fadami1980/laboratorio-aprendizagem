"""Somente perfis descartáveis. --firestore usa Auth e Firestore oficiais locais."""
import asyncio
import http.server
import shutil
import sys
import tempfile
import threading
import uuid
from playwright.sync_api import sync_playwright, expect
from soma import launch, url, journal
import integracao as lab

portuguese = 'treino-silabas.html'


def timing():
    with sync_playwright() as p, tempfile.TemporaryDirectory() as profile:
        page = launch(p, profile)
        page.set_default_timeout(8000)
        page.goto(url+'experimental/'+portuguese)
        page.click('#activate')
        page.click('#tasks button')
        page.wait_for_selector('#word')
        page.wait_for_timeout(2400)
        displayed = float(page.inner_text('#elapsed').split()[0])
        assert displayed >= 2
        for _ in range(2):
            page.reload()
            expect(page.locator('#pause')).to_have_text('Retomar')
            page.wait_for_timeout(350)
        page.click('#end')
        expect(page.locator('#menu')).to_be_visible()
        entries = journal(page)
        assert not any(r['action']=='record' for r in entries)
        residual = next(r['args'][1] for r in entries if r['action']=='finishBlock')
        assert displayed-.2 <= residual['activeSeconds'] <= displayed+.5
        assert len(residual['spansV1'])==2
        # Recuperar e responder deve consumir o tempo uma única vez.
        page.click('#tasks button')
        page.wait_for_selector('#word')
        page.wait_for_timeout(750)
        page.click('#pause')
        expect(page.locator('#pause')).to_have_text('Retomar')
        page.reload()
        expect(page.locator('#pause')).to_have_text('Retomar')
        page.click('#pause')
        page.click('#choices button:nth-child(3)')
        page.click('#submit')
        expect(page.locator('#status')).to_contain_text('salva localmente')
        page.reload()
        expect(page.locator('#pause')).to_have_text('Retomar')
        page.click('#end')
        expect(page.locator('#menu')).to_be_visible()
        entries = journal(page)
        records=[r['args'][0] for r in entries if r['action']=='record']
        assert len(records)==1 and records[0]['activeSeconds']>=.65
        assert len(records[0]['spansV1'])>=4
        assert [r for r in entries if r['action']=='finishBlock'][-1]['args'][1]['activeSeconds']==0
        print('Recargas e retomada OK',displayed,residual['activeSeconds'])
        page.context.close()


async def tabs(browser,game,authenticated):
    ctx=await browser.new_context(service_workers='block')
    await ctx.route('**/*',lab.lab.route_local)
    alias,password='lab'+uuid.uuid4().hex,uuid.uuid4().hex
    a,b=await ctx.new_page(),await ctx.new_page()
    async def synced(page):
        if authenticated:
            await lab.expect(page.locator('#network')).to_have_text('sincronizado',timeout=15000)
    for page in (a,b):
        page.set_default_timeout(8000)
        await page.goto(lab.base+game)
        if authenticated:
            await lab.login(page,alias,password,page==a)
        if page==a:
            await page.click('#activate')
        await lab.expect(page.locator('#free')).to_be_visible()
        await synced(page)
    await a.click('#free')
    await lab.expect(a.locator('#exercise')).to_be_visible()
    await synced(a)
    await b.reload()
    await synced(b)
    await lab.expect(b.locator('#free')).to_be_visible()
    await lab.expect(a.locator('#exercise')).to_be_visible()
    for page in (a,b):
        await page.evaluate("""async()=>{
          const {openExperimentalCore}=await import('/sgpa/persistencia.mjs')
          const {resume}=await import('/sgpa/emulador.mjs')
          const token=sessionStorage.getItem('demo-sgpa-tab')
          const account=token?(await resume(token)).uid:null
          window.probe=await openExperimentalCore({token,account,gameScope:null})
          window.events=async()=>{
            await probe.refresh()
            return JSON.parse(document.querySelector('#learning-meta').textContent)
              .contentIds.flatMap(id=>probe.byContent(id))
          }
        }""")
    async def answer(page):
        await page.bring_to_front()
        if game==portuguese:
            if await page.is_visible('#next'): await page.click('#next')
            await page.click('#choices button:first-child')
            await page.click('#submit')
        else:
            await page.keyboard.type(str(sum(map(int,(await page.inner_text('#eq')).split('+')))))
        await lab.expect(page.locator('#status')).to_contain_text('salva localmente')
        await synced(page)
    await answer(a)
    first=await a.evaluate('events()')
    assert len(first)==1
    owner,other=a,b
    for n in range(4):
        await owner.click('#pause')
        for page in (owner,other):
            await lab.expect(page.locator('#pause')).to_have_text('Retomar')
            await synced(page)
        if n<2:
            await other.click('#pause')
        else:
            # Disparo concorrente sem aguardar o resultado da primeira aba.
            await asyncio.gather(*(p.evaluate("document.querySelector('#pause').click()") for p in (a,b)))
            for page in (a,b):
                await page.wait_for_function("""!document.querySelector('main').inert &&
                  !document.querySelector('#pause').disabled""")
                await synced(page)
            winners=[p for p in (a,b) if await p.is_visible('#exercise')]
            assert len(winners)==1
            other=winners[0]
            owner=b if other==a else a
        await lab.expect(other.locator('#pause')).to_have_text('Pausar')
        await synced(other)
        if authenticated:
            await lab.send(owner)
        await lab.expect(owner.locator('#exercise')).to_be_hidden()
        assert await owner.evaluate("""async()=>{
          const [event]=await events()
          try { await probe.record({...event,attemptId:crypto.randomUUID()}); return false }
          catch(e) {return e.message.includes('Reserva')}
        }""")
        await answer(other)
        rows=await other.evaluate('events()')
        assert first[0] in rows and len(rows)==n+2
        assert len({r['attemptId'] for r in rows})==n+2
        assert len({r['sessionId'] for r in rows})==1
        owner,other=other,owner
    await owner.click('#end')
    await lab.expect(owner.locator('#menu')).to_be_visible()
    await synced(owner)
    if authenticated:
        assert await owner.evaluate("""async()=>{
          const {emulator,resume}=await import('/sgpa/emulador.mjs')
          return (await emulator(await resume(sessionStorage.getItem('demo-sgpa-tab'))).list()).length
        }""")==5
    print(game, '2 transferências e 2 disputas exclusivas OK', 'emulado' if authenticated else 'local')
    await ctx.close()


async def run(authenticated):
    async with lab.async_playwright() as p:
        browser=await p.chromium.launch(executable_path=shutil.which('chromium'))
        for game in ['soma.html',portuguese]:
            await tabs(browser,game,authenticated)
        await browser.close()


if __name__=='__main__':
    auth='--firestore' in sys.argv
    if not auth:
        timing()
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),lab.lab.Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(run(auth))
