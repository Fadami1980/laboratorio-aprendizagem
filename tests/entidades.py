"""Transferência de bloco e conflito de preferência entre perfis isolados."""
import asyncio
import http.server
import shutil
import threading
import uuid
from playwright.async_api import async_playwright, expect
import integracao as i


async def synced(page):
    await expect(page.locator('#network')).to_have_text('sincronizado', timeout=15000)


async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=shutil.which('chromium'))
        alias, secret = 'lab'+uuid.uuid4().hex, uuid.uuid4().hex
        pages = []
        for mobile in [False, True]:
            ctx = await browser.new_context(service_workers='block', is_mobile=mobile,
                has_touch=mobile, viewport={'width':360 if mobile else 1100,'height':780})
            await ctx.route('**/*', i.lab.route_local)
            page = await ctx.new_page()
            page.set_default_timeout(9000)
            await page.goto(i.base+'biblioteca.html')
            await i.login(page,alias,secret,not mobile)
            pages.append(page)
        a,b = pages
        await b.context.set_offline(True)
        await b.locator('[data-game="mat.lab.soma"]').get_by_role('button',name='Arquivar',exact=True).first.click()
        await expect(b.locator('#games [data-game="mat.lab.soma"] strong')).to_have_text('arquivado')
        await a.locator('[data-game="mat.lab.soma"]').get_by_role('button',name='Ativar',exact=True).first.click()
        await expect(a.locator('#games [data-game="mat.lab.soma"] strong')).to_have_text('ativo')
        await synced(a)
        await b.context.set_offline(False)
        await expect(b.locator('#collision')).to_be_visible()
        await b.reload()
        await expect(b.locator('#collision')).to_be_visible()
        await b.click('#theirs')
        await synced(b)
        await expect(b.locator('#games [data-game="mat.lab.soma"] strong')).to_have_text('ativo')
        for page in pages:
            await page.goto(i.base+'soma.html')
            await synced(page)
            await expect(page.locator('#free')).to_be_visible()
        await a.click('#startTask')
        await expect(a.locator('#play')).to_be_visible()
        await a.keyboard.type(str(sum(map(int,(await a.inner_text('#eq')).split('+')))))
        await expect(a.locator('#status')).to_contain_text('salva localmente')
        await synced(a)
        await a.context.set_offline(True)
        await a.click('#pause')
        await expect(a.locator('#pause')).to_have_text('Retomar')
        await a.route(i.firestore,lambda r:r.abort())
        await a.context.set_offline(False)
        await a.reload()
        await expect(a.locator('#pause')).to_have_text('Retomar')
        await a.unroute(i.firestore)
        await i.send(a)
        await i.send(b)
        await expect(b.locator('#pause')).to_have_text('Retomar')
        # Perder a resposta da transferência depois de o lote ser aceito.
        committed=asyncio.Event()
        async def interrupt(route):
            if route.request.url.endswith(':commit') and route.request.method=='POST':
                response=await route.fetch()
                assert response.ok
                committed.set()
                await route.abort()
            else:
                await route.continue_()
        await b.route(i.firestore,interrupt)
        await b.click('#pause')
        await asyncio.wait_for(committed.wait(),10)
        await expect(b.locator('#status')).to_contain_text('Retomada não confirmada')
        await expect(b.locator('#exercise')).to_be_hidden()
        await b.unroute(i.firestore,interrupt)
        await b.click('#pause')
        await expect(b.locator('#pause')).to_have_text('Pausar')
        await synced(b)
        await i.send(a)
        await expect(a.locator('#play')).to_be_hidden()
        await b.keyboard.type(str(sum(map(int,(await b.inner_text('#eq')).split('+')))))
        await expect(b.locator('#status')).to_contain_text('salva localmente')
        await b.click('#end')
        await expect(b.locator('#play')).to_be_hidden()
        await synced(b)
        await i.send(a)
        await i.send(b)
        left,right = await i.summary(a),await i.summary(b)
        assert left['events']==right['events'] and len(left['events'])==2
        assert len({e['sessionId'] for e in left['events']})==1
        await expect(a.locator('#progress')).to_contain_text('Interrompida')
        for selector in ['#budget','#progress']:
            assert await a.inner_text(selector)==await b.inner_text(selector)
        for page in (a,b):
            await i.check_transfer(page)
        # Dois perfis tentam assumir a mesma sessão já pausada.
        await a.click('#free')
        await expect(a.locator('#play')).to_be_visible()
        await a.click('#pause')
        await expect(a.locator('#pause')).to_have_text('Retomar')
        await synced(a)
        await i.send(b)
        await expect(b.locator('#pause')).to_have_text('Retomar')
        await asyncio.gather(a.click('#pause'),b.click('#pause'))
        for page in pages:
            await expect(page.locator('#pause')).to_be_enabled()
        winners = [page for page in pages if await page.is_visible('#exercise')
                   and await page.inner_text('#pause')=='Pausar']
        assert len(winners)==1
        winner = winners[0]
        loser = b if winner==a else a
        if await loser.is_visible('#collision'):
            await loser.click('#theirs')
        await synced(loser)
        await expect(loser.locator('#play')).to_be_hidden()
        await winner.click('#end')
        await expect(winner.locator('#play')).to_be_hidden()
        await synced(winner)
        await i.send(loser)
        await browser.close()
        print('Conflito, pausa offline, recarga, transferência e convergência OK')


if __name__=='__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),i.lab.Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(run())
