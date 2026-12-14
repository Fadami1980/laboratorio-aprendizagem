"""Execute com python3 tests/persistencia.py e Playwright em perfil descartável."""
import http.server
import shutil
import tempfile
import threading
from functools import partial
from pathlib import Path
from playwright.sync_api import sync_playwright, Error

root = Path(__file__).resolve().parents[1]


def launch(p, profile):
    context = p.chromium.launch_persistent_context(profile, executable_path=shutil.which("chromium"))
    context.route("**/*", lambda r: r.continue_() if r.request.url.startswith(url) else r.abort())
    page = context.new_page()
    page.goto(url + "sgpa_teste_protocolo.html")
    return page


def connect(page):
    page.evaluate("""async () => {
      window.openCore = (await import('./sgpa/persistencia.mjs')).openExperimentalCore;
      window.core = await openCore();
    }""")


def rejected(page, expression, message):
    try:
        page.evaluate(expression)
    except Error as error:
        assert message in str(error), error
    else:
        raise AssertionError("Operação indevidamente aceita")


def run(p, profile):
    page = launch(p, profile)
    page.click("#run")
    assert page.locator("li.ok").count() == 19
    connect(page)
    event = page.evaluate("""async () => {
      const gameId='lab.jogo', disciplineId='lab', contentId='lab.topico', gameVersion='1.0.0';
      await core.register({protocolVersion:1,gameId,disciplineId,gameVersion,title:'Teste',
        contentIds:[contentId],keywords:[],mechanic:'teste',evaluationProfile:'lab.v1',
        capabilities:[],estimatedMinutes:1});
      await core.activate(gameId);
      const sessionId=await core.startSession(gameId);
      const e={schemaVersion:1,attemptId:crypto.randomUUID(),sessionId,gameId,disciplineId,
        gameVersion,contentId,exerciseId:'lab.item',result:'correct',score:1,maxScore:1,
        occurredAt:new Date().toISOString()};
      await core.record(e);
      await core.pauseSession(sessionId);
      return e;
    }""")
    page.reload()
    connect(page)
    assert page.evaluate("core.byContent('lab.topico')") == [event]
    page.evaluate("e=>window.e=e", event)
    assert page.evaluate("core.record(e)") == "reenvio"
    rejected(page, "core.record({...e, score:0,result:'incorrect'})", "Conflito")
    rejected(page, "core.record({...e,attemptId:crypto.randomUUID()})", "inativa")
    page.evaluate("core.resumeSession(e.sessionId)")
    page.evaluate("""() => {
      const add=IDBObjectStore.prototype.add;
      IDBObjectStore.prototype.add=function(value){
        IDBObjectStore.prototype.add=add;
        this.transaction.abort();
      };
    }""")
    rejected(page, "core.record({...e,attemptId:crypto.randomUUID()})", "interrompida")
    assert page.evaluate("core.count()") == 1
    page.context.close()

    page = launch(p, profile)
    connect(page)
    assert page.evaluate("core.byContent('lab.topico')") == [event]
    results = page.evaluate("""async e => {
      const other=await openCore();
      const second={...e,attemptId:crypto.randomUUID()};
      const results=await Promise.all([core.record(second),other.record(second)]);
      other.close();
      return results;
    }""", event)
    assert sorted(results) == ["reenvio", "registrado-localmente"]
    page.evaluate("core.refresh()")
    assert page.evaluate("core.count()") == 2
    page.evaluate("""() => {
      core.close();
      window.inspectLog = change => new Promise((resolve,reject)=>{
        const req=indexedDB.open('sgpa-laboratorio-ficticio');
        req.onsuccess=()=>{
          const db=req.result, tx=db.transaction('eventos','readwrite');
          const log=tx.objectStore('eventos'), read=log.getAll();
          tx.oncomplete=()=>{db.close();resolve(read.result)};
          tx.onabort=()=>reject(tx.error);
          read.onsuccess=()=>{
            const row=read.result.at(-1);
            if(change==='version') row.version=2;
            if(change==='damage') {row.version=1;row.args[0].exerciseId='lab.alterado'}
            if(change) log.put(row);
          };
        };
      });
    }""")
    for change, message in [('version', 'incompatível'), ('damage', 'corrompido')]:
        before = page.evaluate("change=>inspectLog(change)", change)
        rejected(page, "openCore()", message)
        assert page.evaluate("inspectLog()") == before
    page.context.close()
    print("19 testes e cenários de persistência aprovados")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as p:
        shutil.copytree(root / "sgpa", Path(tmp) / "sgpa")
        shutil.copy(root / "sgpa_teste_protocolo.html", tmp)
        handler = partial(http.server.SimpleHTTPRequestHandler, directory=tmp)
        with http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler) as server:
            url = f"http://127.0.0.1:{server.server_port}/"
            threading.Thread(target=server.serve_forever, daemon=True).start()
            with tempfile.TemporaryDirectory() as profile:
                run(p, profile)
            server.shutdown()
