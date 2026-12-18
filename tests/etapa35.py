"""Perfis descartáveis. Conferência independente dos intervalos do diário."""
import tempfile
from playwright.sync_api import expect, sync_playwright
from soma import answer, journal, launch, url


def submit(page, math):
    page.wait_for_selector('#eq' if math else '#word')
    page.wait_for_timeout(450)
    if math:
        page.keyboard.type(answer(page))
    else:
        page.click('#choices button:first-child')
        page.click('#submit')
    expect(page.locator('#status')).to_contain_text('salva localmente')


def run(p, math, shift, restart):
    with tempfile.TemporaryDirectory() as profile:
        page = launch(p, profile)
        if not math:
            page.goto(url+'experimental/treino-silabas.html')
        page.click('#activate')
        page.click('#free')
        submit(page, math)
        page.click('#end' if restart else '#pause')
        if restart:
            expect(page.locator('#menu')).to_be_visible()
        else:
            expect(page.locator('#pause')).to_have_text('Retomar')
        rows = journal(page)
        first = next(e['args'][0] for e in rows if e['action']=='record')
        assert not any(e['action']=='checkpoint' for e in rows)
        # Forçar a falha depois da validação, antes de confirmar a transação.
        if not restart:
            assert page.evaluate("""async event=>{
              const {openExperimentalCore}=await import('/sgpa/persistencia.mjs');
              const core=await openExperimentalCore();
              const end=event.spansV1.at(-1)*10;
              await core.resumeSession(event.sessionId);
              const add=IDBObjectStore.prototype.add;
              let aborted=false;
              try {
                IDBObjectStore.prototype.add=function(row){
                  if(row.action==='record') {aborted=true;this.transaction.abort();return;}
                  return add.call(this,row);
                };
                await core.record({...event,attemptId:crypto.randomUUID(),
                  spansV1:event.spansV1.map(n=>n+6000),
                  occurredAt:new Date(Date.parse(event.occurredAt)+60000).toISOString()});
                return false;
              } catch {
                return aborted && core.confirmedUntil()===end;
              } finally {
                IDBObjectStore.prototype.add=add;
                await core.pauseSession(event.sessionId);
                core.close();
              }
            }""",first)
        page.add_init_script(f"""Object.defineProperty(performance,'timeOrigin',
          {{value:{first['spansV1'][-1]*10+shift}}})""")
        page.reload()
        if not restart:
            expect(page.locator('#pause')).to_have_text('Retomar')
        page.click('#free' if restart else '#pause')
        submit(page, math)
        page.click('#end')
        expect(page.locator('#menu')).to_be_visible()
        a,b = [e['args'][0] for e in journal(page) if e['action']=='record']
        assert a==first and (a['sessionId']!=b['sessionId'])==restart
        assert b['clockErrorMs'] is None
        assert a['spansV1'][-1]<=b['spansV1'][0]
        assert b['activeSeconds']>0
        if shift<0:
            assert b['spansV1'][0]<a['spansV1'][-1]+6000
        print('Soma' if math else 'Português',shift,'nova sessão' if restart else 'retomada', 'OK')
        page.context.close()


if __name__=='__main__':
    with sync_playwright() as p:
        for math in (True,False):
            for restart in (False,True):
                for shift in (-600000,600000):
                    run(p,math,shift,restart)
