"""Emuladores descartáveis demo-sgpa-oficial. Auth 19099 e Firestore 18080."""
import asyncio
import http.server
import threading
import shutil
import subprocess
import sys
import tempfile
import uuid
from pathlib import Path
from urllib.error import HTTPError
from playwright.async_api import async_playwright, expect
from etapa65 import answer, synced

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from distribuicao.integracao import assemble
from oficial.regras import rules

import json
import urllib.request as req
import urllib.parse as parse


def google(email,verified=True):
    return json.dumps(dict(sub=email,email=email,email_verified=verified))


def login(email,verified=True):
    body=dict(postBody=parse.urlencode({'providerId':'google.com','id_token':google(email,verified)}),
              requestUri='http://localhost',returnSecureToken=True)
    url='http://127.0.0.1:19099/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo'
    return json.load(req.urlopen(req.Request(url,json.dumps(body).encode(),{'Content-Type':'application/json'})))

PROJECT = 'demo-sgpa-oficial'
DB = 'http://127.0.0.1:18080'
BASE = 'http://127.0.0.1:18766/'
LIB = BASE+'experimental/biblioteca.html'


def security(user, email):
    uid = user['localId']
    url = DB+'/emulator/v1/projects/'+PROJECT+':securityRules'
    def install(owner, address):
        data = dict(rules=dict(files=[dict(content=rules(owner,address))]))
        req.urlopen(req.Request(url,json.dumps(data).encode(),{'Content-Type':'application/json'},method='PUT')).close()
    def read(account, target=uid, write=False):
        url = DB+'/v1/projects/'+PROJECT+'/databases/(default)/documents/users/'+target+'/attempts'
        headers = {'Authorization':'Bearer '+account['idToken']} if account else {}
        try:
            if write:
                url=url.removesuffix('attempts')+'settings/plan'
                fields={'weekly':{'integerValue':'420'},'immediate':{'integerValue':'15'},
                        'mode':{'stringValue':'general'}}
                headers['Content-Type']='application/json'
                return req.urlopen(req.Request(url,headers=headers,method='PATCH',
                    data=json.dumps(dict(fields=fields)).encode())).status
            return req.urlopen(req.Request(url,headers=headers)).status
        except HTTPError as exc:
            return exc.code
    other = login('outro@example.invalid')
    unverified=login('pendente@example.invalid',False)
    install(unverified['localId'],'pendente@example.invalid')
    assert read(unverified,unverified['localId'])==403
    install(uid, 'diferente@example.invalid')
    assert read(user)==403
    install(uid,email)
    assert read(user)==200 and read(None)==403
    assert read(other)==403 and read(other,other['localId'])==403
    assert read(None,write=True)==403 and read(other,write=True)==403
    assert read(user,write=True)==200
    assert read(user,other['localId'])==403
    print('Regras e isolamento OK',flush=True)


def bundle(email,extras):
    # A única substituição do fluxo Google é a janela externa do provedor.
    source = """import {initializeAuth as init,GoogleAuthProvider} from './sdk.mjs';
        import {connectAuthEmulator,signInWithCredential} from '@firebase/auth';
        export * from './sdk.mjs';
        export function initializeAuth(app,opts){
          const auth=init(app,opts);
          connectAuthEmulator(auth,'http://127.0.0.1:19099',{disableWarnings:true});
          return auth;
        }
        export function signInWithPopup(auth){
          return signInWithCredential(auth,GoogleAuthProvider.credential(MOCK));
        }""".replace('MOCK',json.dumps(google(email)))
    with tempfile.TemporaryDirectory() as tmp:
        for name in ['package.json','package-lock.json','sdk.mjs']:
            (Path(tmp)/name).write_text(extras['oficial/'+name])
        subprocess.run(['npm','ci','--ignore-scripts','--no-audit','--no-fund'],cwd=tmp,check=True)
        cmd=['node_modules/.bin/esbuild','--bundle','--format=esm','--platform=browser']
        subprocess.run(cmd+['sdk.mjs'],cwd=tmp,check=True,stdout=subprocess.DEVNULL)
        return subprocess.check_output(cmd,input=source,cwd=tmp,text=True)


async def exercise(files):
    errors=[]
    refresh=[]
    async def serve(route):
        url=route.request.url
        if url.startswith(('http://127.0.0.1:19099/',DB+'/')):
            if 'securetoken' in url: refresh.append(url.split('?')[0])
            return await route.continue_()
        if url.startswith(BASE):
            return await route.continue_()
        errors.append(parse.urlsplit(url).hostname)
        return await route.abort()
    class Handler(http.server.BaseHTTPRequestHandler):
        def log_message(self,*args):
            pass
        def do_GET(self):
            name=parse.urlsplit(self.path).path[1:] or 'index.html'
            if name not in files:
                if name!='favicon.ico':
                    errors.append(name)
                self.send_error(404)
                return
            mime={'.mjs':'text/javascript','.html':'text/html','.json':'application/json'}
            self.send_response(200)
            self.send_header('Content-Type',mime[Path(name).suffix]+'; charset=utf-8')
            self.end_headers()
            self.wfile.write(files[name].encode())
    server=http.server.ThreadingHTTPServer(('127.0.0.1',18766),Handler)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    async with async_playwright() as pw:
        browser=await pw.chromium.launch(executable_path=shutil.which('chromium'))
        pages=[]
        for mobile in (False,True):
            page=await browser.new_page(has_touch=mobile,is_mobile=mobile,service_workers='block',
                viewport=dict(width=360 if mobile else 1100,height=800))
            page.set_default_timeout(7000)
            await page.context.route('**/*',serve)
            page.on('pageerror',lambda exc: errors.append(str(exc)))
            await page.goto(LIB)
            await page.click('#login')
            await synced(page)
            await expect(page.locator('#count')).to_have_text('Jogos encontrados · 6')
            pages.append(page)
        a,b=pages
        async def unauthorized(route):
            await route.fulfill(status=401,body='{}',headers={'Access-Control-Allow-Origin':'*'})
        refresh.clear()
        await a.route(DB+'/**',unauthorized,times=1)
        await a.click('#send')
        await expect(a.locator('#send')).to_be_visible()
        await a.wait_for_function("document.querySelector('#network').textContent==='sincronizado'")
        await synced(a)
        assert refresh, 'Sem renovação'
        for index,row in enumerate(json.loads(files['experimental/catalogo.json'])['games'],1):
            game=row['manifest']['gameId']
            await a.goto(BASE+'experimental/'+row['file'])
            await synced(a)
            await a.click('#activate')
            await synced(a)
            await a.click('#free')
            await expect(a.locator('#exercise')).to_be_visible()
            await synced(a)
            await a.context.set_offline(True)
            await answer(a,game)
            await expect(a.locator('#network')).to_contain_text('pendente')
            await a.click('#pause')
            await expect(a.locator('#pause')).to_have_text('Retomar')
            await a.context.set_offline(False)
            await synced(a)
            await a.click('#send')
            await synced(a)
            await b.reload()
            await synced(b)
            ids=await b.evaluate("""async()=>{
              const {resume,remote}=await import('/sgpa/firebase.mjs');
              const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
              const identity=await resume();
              const core=await openExperimentalCore({account:identity.uid,token:identity.token,gameScope:null});
              try {
                const local=core.manifests().flatMap(g=>g.contentIds.flatMap(id=>core.byContent(id)));
                const server=await remote(identity).list();
                const ids=list=>list.map(e=>e.attemptId).sort();
                return [ids(local),ids(server),core.outbox().pending.length];
              } finally {core.close()}
            }""")
            assert ids[0]==ids[1] and len(set(ids[0]))==len(ids[0])==index and ids[2]==0,ids
            print(game,'OK',flush=True)
        names=await b.evaluate('indexedDB.databases().then(d=>d.map(x=>x.name))')
        assert any(n.startswith('sgpa-ensaio-integrado-') for n in names)
        assert not any(n.startswith(('demo-sgpa','sgpa-laboratorio')) for n in names)
        backup=await b.evaluate("""async()=>{
          const {resume}=await import('/sgpa/firebase.mjs');
          const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
          const {uid,token}=await resume();
          const core=await openExperimentalCore({account:uid,token,gameScope:null});
          try {
            const text=await core.exportBackup();
            return [JSON.parse(JSON.parse(text).payload).origin,await core.importBackup(text)];
          } finally {core.close()}
        }""")
        assert backup==['sgpa-ensaio-integrado-'+PROJECT,0],backup
        await b.click('#exit')
        await expect(b.locator('#login')).to_be_enabled()
        await expect(b.locator('#connected')).to_be_hidden()
        await browser.close()
        server.shutdown()
        server.server_close()
        assert not errors, errors
        print('Renovação, fila, reenvio, convergência e saída OK')


if __name__=='__main__':
    email='titular'+uuid.uuid4().hex+'@example.invalid'
    account=login(email)
    security(account,email)
    files=assemble(PROJECT,account['localId'],lambda extras:bundle(email,extras))
    assert 'sgpa/emulador.mjs' not in files and 'experimental/soma.html' not in files
    assert 'signup' not in files['experimental/conta.mjs']
    assert 'https://firestore.googleapis.com' not in files['sgpa/firebase.mjs']
    asyncio.run(exercise(files))
