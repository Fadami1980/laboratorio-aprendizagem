"""Requer Auth e Firestore emulados com o projeto demo-sgpa."""
import asyncio
import http.server
import threading
import shutil
import uuid
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
url = 'http://127.0.0.1:18761/'
assets = {url+str(p.relative_to(ROOT)): p.read_bytes()
          for folder in ('sgpa', 'experimental') for p in (ROOT/folder).iterdir()
          if p.suffix in ('.mjs','.html','.json')}


class Handler(http.server.BaseHTTPRequestHandler):
    def do_GET(self):
        key = url + self.path.lstrip('/')
        if key not in assets:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header('Content-Type', 'text/javascript' if key.endswith('.mjs') else 'text/html')
        self.end_headers()
        self.wfile.write(assets[key])

    def log_message(self, *args):
        pass


async def route_local(route):
    if urlparse(route.request.url).netloc in ('127.0.0.1:18761','127.0.0.1:9099','127.0.0.1:8080'):
        await route.continue_()
    else:
        await route.abort()


async def account(page, alias, password, create=False):
    await page.fill('#alias', alias)
    await page.fill('#pass', password)
    await page.click('#create' if create else '#login button:first-of-type')
    await expect(page.locator('#record')).to_be_enabled()
    await expect(page.locator('#record')).to_be_visible()


async def action(page, name, state):
    await page.click('#'+name)
    await expect(page.locator('#state')).to_contain_text(state)
    await expect(page.locator('#sync')).to_be_enabled()


async def run(p):
    browser = await p.chromium.launch(executable_path=shutil.which('chromium'))
    pages = []
    for _ in range(2):
        ctx = await browser.new_context(service_workers='block')
        await ctx.route('**/*', route_local)
        page = await ctx.new_page()
        await page.goto(url+'experimental/sincronizacao.html')
        pages.append(page)
    a,b = pages
    alias,password = 'lab'+uuid.uuid4().hex,uuid.uuid4().hex
    await account(a,alias,password,True)
    await account(b,alias,password)
    await action(a,'record','pendente')
    await action(a,'sync','sincronizado · 1')
    await action(b,'sync','sincronizado · 1')
    await action(b,'record','pendente')
    await action(b,'sync','sincronizado · 2')
    await action(a,'sync','sincronizado · 2')
    print('D05 OK')

    async def lost(route):
        if route.request.method == 'PATCH':
            response = await route.fetch()
            assert response.ok
            await route.abort()
        else:
            await route.abort()
    pattern = 'http://127.0.0.1:8080/**'
    await action(a,'record','pendente')
    await a.route(pattern,lost)
    await action(a,'sync','erro')
    await a.unroute(pattern)
    await action(b,'sync','sincronizado · 3')
    await action(a,'sync','sincronizado · 3')
    print('D04 OK')

    await action(a,'record','pendente')
    await a.context.set_offline(True)
    await action(a,'sync','erro')
    await a.context.set_offline(False)
    await a.reload()
    await account(a,alias,password)
    await expect(a.locator('#state')).to_contain_text('erro · 4')
    await action(a,'sync','sincronizado · 4')
    await action(b,'sync','sincronizado · 4')
    print('D07 OK')

    # Os dois perfis disputam a mesma reserva. Ambos registram, por turnos.
    await asyncio.gather(*(page.click('#record') for page in pages))
    for page in pages:
        await expect(page.locator('#record')).to_be_enabled()
    winners=[page for page in pages if 'pendente' in await page.inner_text('#state')]
    assert len(winners)==1
    winner=winners[0]
    loser=b if winner==a else a
    await expect(loser.locator('#state')).to_contain_text('erro')
    await action(winner,'sync','sincronizado')
    await action(loser,'record','pendente')
    await asyncio.gather(*(action(page,'sync','sincronizado') for page in pages))
    for page in pages:
        await action(page,'sync','sincronizado · 6')
        await page.evaluate("""async ([user,pass])=>{
          const {connect}=await import('/sgpa/sincronizacao.mjs');
          window.client=await connect(user,pass);
        }""",[alias,password])
    ids = [await page.evaluate('async()=> (await client.rows()).map(r=>r.event.attemptId)') for page in pages]
    assert ids[0] == ids[1] and len(set(ids[0])) == 6
    initial = await a.evaluate("client.configure({weekly:100,immediate:10,mode:'general'},null)")
    results = await asyncio.gather(*(page.evaluate("""([weekly,rev])=>
      client.configure({weekly,immediate:10,mode:'general'},rev)""",[n,initial['revision']])
      for page,n in zip(pages,[200,300])))
    assert sum(bool(r.get('conflict')) for r in results)==1
    conflict = next(r for r in results if r.get('conflict'))
    assert conflict['local']['weekly'] != conflict['current']['value']['weekly']
    assert await b.evaluate('client.settings()') == conflict['current']
    # Nenhum conflito local pode substituir a tentativa confirmada.
    assert await a.evaluate('''async()=>{
      const [row] = await client.rows();
      const changed = {...row.event, score:0, result:'incorrect'};
      try {
        await client.record(changed, {...changed,contentIds:[changed.contentId]});
        return false;
      } catch (error) {
        return error.message.includes('Conflito') && (await client.rows())[0].event.score===1;
      }
    }''')
    print('D06 OK')
    for page in pages:
        assert await page.evaluate("""async()=>{client.logout();
          try {await client.rows();return false} catch {return true}}""")
    await a.click('#logout')
    await expect(a.locator('#state')).to_have_text('local')
    await account(a,'lab'+uuid.uuid4().hex,uuid.uuid4().hex,True)
    await action(a,'sync','local · 0')
    await a.click('#logout')
    await account(a,alias,password)
    await expect(a.locator('#state')).to_have_text('sincronizado · 6 registros')
    print('S05 OK')
    await browser.close()


async def main():
    async with async_playwright() as p:
        await run(p)


if __name__ == '__main__':
    with http.server.ThreadingHTTPServer(('127.0.0.1',18761),Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        asyncio.run(main())
