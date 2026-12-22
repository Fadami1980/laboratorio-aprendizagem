"""Somente emuladores locais. O navegador não acessa origens externas."""
import asyncio
import http.server
import shutil
import threading
import uuid
import integracao as lab
from playwright.async_api import async_playwright, expect


async def run():
    game_url=lab.base+'treino-informatica.html'
    for target in ('pilares','acesso','ameacas','protecao'):
        lab.lab.assets[game_url+'?conteudo=info.'+target]=lab.lab.assets[game_url]
    maps=lab.base+'treino-mapas.html'
    directed=maps+'?conteudo=cartografia.escala'
    lab.lab.assets[directed]=lab.lab.assets[maps]
    for file,ids in [('constitucional',['dc.fundamentos','dc.poderes','dc.objetivos','dc.internacional']),
                     ('proposicoes',['rl.proposicao','rl.valor','rl.composta'])]:
        url=lab.base+'treino-'+file+'.html'
        for target in ids:
            lab.lab.assets[url+'?conteudo='+target]=lab.lab.assets[url]
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=shutil.which('chromium'))
        ctx = await browser.new_context(service_workers='block')
        await ctx.route('**/*',lab.lab.route_local)
        page = await ctx.new_page()
        await page.goto(lab.base+'biblioteca.html')
        info=page.locator('#games [data-game="info.lab.associacao"]')
        await expect(info.locator('strong')).to_have_text('inativo')
        await info.get_by_role('button',name='Ativar',exact=True).click()
        links=page.locator('#suggestion a[href*="treino-informatica"]')
        await expect(links.first).to_be_visible()
        card_maps=page.locator('#games [data-game="cart.lab.elementos"]')
        await expect(card_maps.locator('strong')).to_have_text('inativo')
        await card_maps.get_by_role('button',name='Ativar',exact=True).click()
        await expect(card_maps.locator('strong')).to_have_text('ativo')
        await lab.login(page,'lab'+uuid.uuid4().hex,uuid.uuid4().hex,True)
        # As ativações locais não são herdadas pela conta.
        for card in (card_maps,info):
            await expect(card.locator('strong')).to_have_text('inativo')
        for topic,query,path in [('Cartografia','cartografia','mapas'),('Informática','phishing','informatica'),
                                 ('Direito Administrativo','administrativo','administrativo')]:
            await expect(page.locator('#tree')).to_contain_text(topic)
            await expect(page.locator(f'a[href*="treino-{path}"]')).to_have_count(0)
            await page.fill('#query',query)
            await expect(page.locator('#games [data-game]')).to_have_count(1)
            await page.fill('#query','')
        for game,path in [('dc.lab.principios','constitucional'),('rl.lab.proposicoes','proposicoes')]:
            card=page.locator('#games [data-game="'+game+'"]')
            await card.get_by_role('button',name='Ativar',exact=True).click()
            await expect(card.locator('strong')).to_have_text('ativo')
            await lab.send(page)
            await page.reload()
            await expect(card.locator('strong')).to_have_text('ativo')
            await expect(page.locator('#network')).to_have_text('sincronizado')
            await expect(card.locator('a')).to_have_attribute('href',f'treino-{path}.html')
            link=page.locator(f'#suggestion a[href*="treino-{path}"]').first
            await link.click()
            await expect(page.locator('#network')).to_have_text('sincronizado')
            await expect(page.locator('#guided')).to_be_visible()
            await expect(page.locator('#tasks button').first).to_be_visible()
            await page.goto(lab.base+'biblioteca.html')
            await expect(page.locator('#network')).to_have_text('sincronizado')
        for url in [maps,directed,lab.base+'treino-administrativo.html',game_url+'?conteudo=info.pilares']:
            await page.goto(url)
            await expect(page.locator('#network')).to_have_text('sincronizado')
            await expect(page.locator('#activate')).to_be_visible()
            await expect(page.locator('#guided')).to_be_hidden()
        await page.goto(lab.base+'biblioteca.html')
        await expect(page.locator('#network')).to_have_text('sincronizado')
        await lab.logout(page)
        await expect(card_maps.locator('strong')).to_have_text('ativo')
        await expect(info.locator('strong')).to_have_text('ativo')
        await links.first.click()
        await expect(page.locator('#free')).to_be_visible()
        await page.goto(directed)
        await expect(page.locator('#target')).to_have_value('cartografia.escala')
        await expect(page.locator('#guided')).to_be_visible()
        await browser.close()
        print('E39 e E41 · planejamento autenticado e isolamento local OK')


if __name__=='__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),lab.lab.Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(run())
