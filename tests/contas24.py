"""Auth oficial local. Com --firestore, também exige o Firestore de demo-sgpa."""
import http.server
import shutil
import sys
import threading
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright
from sincronizacao import Handler, url

with http.server.ThreadingHTTPServer(('127.0.0.1',18761), Handler) as server, sync_playwright() as p:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    browser=p.chromium.launch(executable_path=shutil.which('chromium'))
    pages=[]
    for _ in range(2):
        ctx=browser.new_context(service_workers='block')
        allowed={'127.0.0.1:18761','127.0.0.1:9099'}
        if '--firestore' in sys.argv:
            allowed.add('127.0.0.1:8080')
        ctx.route('**/*',lambda route: route.continue_() if urlparse(route.request.url).netloc in allowed else route.abort())
        page=ctx.new_page()
        page.goto(url+'experimental/soma.html')
        page.wait_for_selector('#activate')
        page.evaluate("""async()=>{
          const {openExperimentalCore,inspectBackup}=await import('/sgpa/persistencia.mjs');
          const {signIn}=await import('/sgpa/emulador.mjs');
          const {digest}=await import('/sgpa/backup.mjs');
          const mat=JSON.parse(document.getElementById('learning-meta').textContent);
          const reject=async (op,pattern)=>{
            try {await op} catch(e) {if(pattern.test(e.message))return;throw e}
            throw Error('Operação indevidamente aceita');
          };
          const login=async ([alias,pass],create=false)=>{
            const {uid,token}=await signIn(alias,pass,create);
            return openExperimentalCore({account:uid,token});
          };
          const credentials=()=>['lab'+crypto.randomUUID().replaceAll('-',''),crypto.randomUUID()];
          const alter=async(text,account)=>{
            const data=JSON.parse(JSON.parse(text).payload);
            const payload=JSON.stringify({...data,account});
            return JSON.stringify({payload,sha256:await digest(payload)});
          };
          Object.assign(window,{openExperimentalCore,inspectBackup,signIn,mat,reject,login,credentials,alter});
        }""")
        pages.append(page)
    a,b=pages
    credentials=a.evaluate("""async()=>{
      const creds=credentials(), other=credentials();
      const {uid,token}=await signIn(...creds,true);
      const outsider=await signIn(...other,true);
      await reject(openExperimentalCore({account:uid}),/Autenticação/);
      await reject(openExperimentalCore({account:uid,token:outsider.token}),/Titular/);
      const core=window.core=await login(creds);
      window.other=await login(other);
      window.otherId=outsider.uid;
      await core.register(mat);
      const local=await openExperimentalCore({localProfile:'arquivo'});
      await local.register(mat);
      await local.activate(mat.gameId);
      const sessionId=await local.startSession(mat.gameId);
      await local.record({schemaVersion:1,attemptId:crypto.randomUUID(),sessionId,gameId:mat.gameId,
        gameVersion:mat.gameVersion,exerciseId:'soma:1:2',disciplineId:'matematica',contentId:'mat.soma',
        result:'correct',score:1,maxScore:1,occurredAt:'2026-12-14T12:00:00.000Z',activeSeconds:30});
      const legacy=await local.exportBackup();
      await reject(core.importBackup(await alter(legacy,uid)),/não registrado/);
      const view=await inspectBackup(legacy);
      if (view.original!==legacy || view.pending!==1 || view.count!==1 || view.record ||
          view.openSession || core.count() || core.outbox().pending.length) throw Error('Isolamento');
      local.close();
      return creds;
    }""")
    a.context.set_offline(True)
    a.evaluate("""async()=>{
      await reject(core.startSession(mat.gameId),/conexão/);
      await reject(core.claimSession(crypto.randomUUID()),/conexão/);
      if (core.openSession(mat.gameId)) throw Error('Abertura offline');
    }""")
    a.context.set_offline(False)
    print('S02/S05 locais, recuperação isolada, troca de UID e abertura offline OK')
    if '--firestore' in sys.argv:
        text=a.evaluate("""async()=>{
          const text=await core.exportBackup();
          await reject(other.importBackup(text),/vínculo/);
          await reject(other.importBackup(await alter(text,otherId)),/NOT_FOUND|404/);
          await reject(core.importBackup(text.replace('Soma','soma')),/SHA-256/);
          return text;
        }""")
        b.evaluate("""async ([creds,text])=>{
          window.core=await login(creds);
          if(await core.importBackup(text)!==1 || await core.importBackup(text)!==0)
            throw Error('Restauração');
          await core.activate(mat.gameId);
        }""",[credentials,text])
        a.evaluate("""async()=>{
          await core.activate(mat.gameId);
          window.sid=await core.startSession(mat.gameId);
        }""")
        b.evaluate("""async()=>{
          await reject(core.startSession(mat.gameId),/ativa/);
          if(core.openSession(mat.gameId)) throw Error('Reserva duplicada');
        }""")
        print('Backup entre perfis, titularidade e exclusividade OK')
    browser.close()
    server.shutdown()
