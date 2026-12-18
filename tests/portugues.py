"""Cenários locais de Português. Com --firestore, usar somente demo-sgpa."""
import asyncio
import http.server
import sys
import tempfile
import threading
import uuid
import shutil
from playwright.sync_api import sync_playwright, expect
from soma import launch, journal, url
import integracao as lab

game = 'experimental/treino-silabas.html'


def practice(p, mobile):
    with tempfile.TemporaryDirectory() as profile:
        page = launch(p,profile,mobile)
        page.set_default_timeout(8000)
        page.goto(url+'experimental/biblioteca.html')
        page.fill('#query','divisao silabica')
        expect(page.locator('#count')).to_have_text('Jogos encontrados · 1')
        page.click('#games button')
        expect(page.locator('#suggestion')).to_contain_text('Língua Portuguesa · Hiato')
        page.click('#games a')
        def press(selector):
            page.wait_for_selector(selector)
            page.wait_for_function("!document.querySelector('main').inert")
            if mobile:
                page.tap(selector)
            else:
                page.locator(selector).press('Enter')
        press('#free')
        expect(page.locator('#word')).to_have_text('saída')
        assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
        press('#choices button:nth-child(3)')
        press('#help')
        press('#pause')
        expect(page.locator('#exercise')).to_be_hidden()
        press('#pause')
        press('#submit')
        expect(page.locator('#feedback')).to_contain_text('Parcial · 1/2')
        expect(page.locator('#feedback')).to_contain_text('sa-í-da')
        press('#next')
        expect(page.locator('#prompt')).to_contain_text('classifica')
        press('#choices button:first-child')
        press('#submit')
        expect(page.locator('#feedback')).to_contain_text('Correto')
        press('#end')
        expect(page.locator('#metrics')).to_contain_text('Hiato unido · 1')
        page.select_option('#target','port.fon.ditongo')
        press('#guided')
        expect(page.locator('#word')).to_have_text('caixa')
        page.reload()
        expect(page.locator('#pause')).to_have_text('Retomar')
        press('#pause')
        press('#choices button:nth-child(3)')
        press('#submit')
        expect(page.locator('#feedback')).to_contain_text('cai-xa')
        press('#end')
        expect(page.locator('#metrics')).to_contain_text('Aplicação · 1/1')
        press('#tasks button:first-of-type')
        expect(page.locator('#mode')).to_have_text('Bloco planejado')
        press('#end')
        expect(page.locator('#tasks')).to_contain_text('Interrompida')
        events=[r['args'][0] for r in journal(page) if r['action']=='record']
        assert len(events)==len({e['attemptId'] for e in events})==3
        assert events[0]['helpUsed'] and events[0]['errorTags']==['hiato_nao_separado']
        assert [e['bloom'] for e in events]==['aplicar','compreender','aplicar']
        assert events[2]['contentId']=='port.fon.ditongo'
        page.context.close()
        print('Português OK', 'toque' if mobile else 'teclado')


async def sync():
    async with lab.async_playwright() as p:
        browser=await p.chromium.launch(executable_path=shutil.which('chromium'))
        alias,secret='lab'+uuid.uuid4().hex,uuid.uuid4().hex
        pages=[]
        for mobile in [False,True]:
            ctx=await browser.new_context(service_workers='block',is_mobile=mobile,has_touch=mobile)
            await ctx.route('**/*',lab.lab.route_local)
            page=await ctx.new_page()
            page.set_default_timeout(10000)
            await page.goto(lab.lab.url+game)
            await lab.login(page,alias,secret,not mobile)
            pages.append(page)
        a,b=pages
        await a.click('#activate')
        await lab.expect(a.locator('#free')).to_be_visible()
        await lab.send(a)
        await lab.send(b)
        await a.click('#guided')
        await lab.expect(a.locator('#word')).to_have_text('saída')
        await a.context.set_offline(True)
        await a.click('#choices button:nth-child(3)')
        await a.click('#submit')
        await lab.expect(a.locator('#feedback')).to_contain_text('Parcial')
        await a.click('#pause')
        await lab.expect(a.locator('#pause')).to_have_text('Retomar')
        await a.context.set_offline(False)
        await lab.expect(a.locator('#network')).to_have_text('sincronizado')
        await lab.send(b)
        await lab.expect(b.locator('#pause')).to_have_text('Retomar')
        await b.tap('#pause')
        await lab.expect(b.locator('#pause')).to_have_text('Pausar')
        await b.tap('#choices button:first-child')
        await b.tap('#submit')
        await lab.expect(b.locator('#feedback')).to_contain_text('Correto')
        await b.tap('#end')
        await lab.expect(b.locator('#practice')).to_be_hidden()
        await lab.expect(b.locator('#network')).to_have_text('sincronizado')
        await lab.send(a)
        await lab.expect(a.locator('#metrics')).to_contain_text('Acumulada · 1/2')
        assert await a.inner_text('#metrics')==await b.inner_text('#metrics')
        for page in (a,b):
            await lab.check_transfer(page)
        await browser.close()
        print('Português · reserva, fila offline, transferência e convergência OK')


if __name__=='__main__':
    if '--firestore' in sys.argv:
        with http.server.ThreadingHTTPServer(('127.0.0.1',18761),lab.lab.Handler) as server:
            threading.Thread(target=server.serve_forever,daemon=True).start()
            asyncio.run(sync())
    else:
        with sync_playwright() as p:
            for mobile in [False,True]:
                practice(p,mobile)
