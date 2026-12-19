"""Somente emuladores locais. O navegador não acessa origens externas."""
import asyncio
import http.server
import shutil
import threading
import uuid
import integracao as lab
from playwright.async_api import async_playwright, expect


async def run():
    game=lab.base+'treino-informatica.html'
    for target in ('pilares','acesso','ameacas','protecao'):
        lab.lab.assets[game+'?conteudo=info.'+target]=lab.lab.assets[game]
    maps=lab.base+'treino-mapas.html'
    directed=maps+'?conteudo=cartografia.escala'
    lab.lab.assets[directed]=lab.lab.assets[maps]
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
        await expect(card_maps).to_have_count(0)
        await expect(page.locator('#tree')).to_contain_text('Cartografia')
        await expect(page.locator('a[href*="treino-mapas"]')).to_have_count(0)
        await page.fill('#query','cartografia')
        await expect(page.locator('#count')).to_contain_text('Nenhum')
        await page.fill('#query','')
        await expect(info).to_have_count(0)
        await expect(page.locator('#tree')).to_contain_text('Informática')
        await expect(page.locator('a[href*="treino-informatica"]')).to_have_count(0)
        await page.fill('#query','phishing')
        await expect(page.locator('#games [data-game]')).to_have_count(0)
        await page.fill('#query','')
        for game in ('dc.lab.principios','rl.lab.proposicoes'):
            card=page.locator('#games [data-game="'+game+'"]')
            await card.get_by_role('button',name='Ativar',exact=True).click()
            await expect(card.locator('strong')).to_have_text('ativo')
            await lab.send(page)
            await page.reload()
            await expect(card.locator('strong')).to_have_text('ativo')
            await expect(page.locator('#suggestion a[href*="treino-constitucional"]')).to_have_count(0)
        print('Recomendações de Lógica em conta (E39)',await page.locator('#suggestion a[href*="treino-proposicoes"]').count())
        await expect(page.locator('#tree')).to_contain_text('Direito Administrativo')
        await expect(page.locator('[data-game="da.lab.atos"]')).to_have_count(0)
        await expect(page.locator('a[href*="treino-administrativo"]')).to_have_count(0)
        print('E41 · links de Constitucional',await page.locator('a[href*="treino-constitucional"]').count())
        for url in [maps,directed]:
            await page.goto(url)
            await expect(page.locator('#status')).to_contain_text('Jogo apenas local')
            await expect(page.locator('#menu')).to_be_hidden()
        await page.goto(lab.base+'treino-administrativo.html')
        await expect(page.locator('#status')).to_contain_text('Jogo apenas local')
        await expect(page.locator('#menu')).to_be_hidden()
        await page.goto(lab.base+'treino-constitucional.html')
        await expect(page.locator('#status')).to_contain_text('Jogo apenas local')
        await expect(page.locator('#menu')).to_be_hidden()
        await page.goto(lab.base+'treino-informatica.html?conteudo=info.pilares')
        await expect(page.locator('#status')).to_contain_text('Jogo apenas local')
        await expect(page.locator('#menu')).to_be_hidden()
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
        print('Direito sem recomendação autenticada e sem prática na conta')


if __name__=='__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),lab.lab.Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(run())
