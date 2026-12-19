"""Somente emuladores locais. O navegador não acessa origens externas."""
import asyncio
import http.server
import shutil
import threading
import uuid
import integracao as lab
from playwright.async_api import async_playwright, expect


async def run():
    async with async_playwright() as p:
        browser = await p.chromium.launch(executable_path=shutil.which('chromium'))
        ctx = await browser.new_context(service_workers='block')
        await ctx.route('**/*',lab.lab.route_local)
        page = await ctx.new_page()
        await page.goto(lab.base+'biblioteca.html')
        await lab.login(page,'lab'+uuid.uuid4().hex,uuid.uuid4().hex,True)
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
        await page.goto(lab.base+'treino-administrativo.html')
        await expect(page.locator('#status')).to_contain_text('Jogo apenas local')
        await expect(page.locator('#menu')).to_be_hidden()
        await page.goto(lab.base+'treino-constitucional.html')
        await expect(page.locator('#status')).to_contain_text('Jogo apenas local')
        await expect(page.locator('#menu')).to_be_hidden()
        await browser.close()
        print('Direito sem recomendação autenticada e sem prática na conta')


if __name__=='__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),lab.lab.Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(run())
