"""E36-01. Chromium e IndexedDB reais, relógios e respostas fictícios."""
import json
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright, expect
from soma import launch, assets, url, journal


def alternate(page, manifests, shift, mixed=False):
    # Durações definidas no ensaio, independentes do relógio e do planejador.
    before = [120]*7
    after = [130]*6+[180]
    expected = sum(before)+sum(after)
    assert expected == 1800
    # O cenário misto combina um salto na primeira retomada e recuos
    # progressivos nas seguintes. Nos demais, o ajuste é sempre o mesmo.
    resume_offsets = [(i+7)*shift for i in range(7)] if mixed else None
    page.reload()
    result = page.evaluate("""async ({games,before,after,shift,resumeOffsets})=>{
      const {openExperimentalCore:open}=await import('/sgpa/persistencia.mjs');
      const {questionRecovery}=await import('/sgpa/tempo.mjs');
      const {buildPlan}=await import('/sgpa/geral.mjs');
      const day='2026-12-14',base=Date.parse(day+'T12:00:00Z');
      const options={localProfile:crypto.randomUUID()};
      let core=await open(options),elapsed=0,origin=base;
      Object.defineProperty(performance,'now',{value:()=>elapsed});
      Object.defineProperty(performance,'timeOrigin',{get:()=>origin});
      await core.discover(games);
      const sessions=[],saved=[],events=[];
      function measure(session,seconds) {
        elapsed=0;
        const ctx={session,core,exerciseId:'teste.54',planned:true};
        const recovery=questionRecovery(()=>ctx,msg=>{throw Error(msg)});
        ctx.timer=recovery.restore(core,session).timer;
        for(let n=0;n<seconds;n++) {
          ctx.timer.add(elapsed,elapsed+1000);
          elapsed+=1000;
          if(n===10) elapsed+=15000; // pausa de 15 s sem crédito
        }
        return {recovery,timer:ctx.timer};
      }
      for(const [i,g] of games.entries()) {
        const {gameId,disciplineId,contentIds:[contentId]}=g;
        await core.activate(gameId);
        const sessionId=await core.startBlock({gameId,disciplineId,contentId,
          duration:300,target:300,date:day,type:'acquisition',reason:'Teste'});
        const session=core.openSession(gameId);
        sessions.push(session);
        const {recovery}=measure(session,before[i]);
        await recovery.pause();
        saved.push(core.draft(sessionId));
        await core.pauseSession(sessionId);
        origin+=elapsed+shift; // nova página, com o ajuste civil entre sessões
        core.close();
        core=await open(options); // reconstruir pelo diário a cada troca
      }
      const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      if(core.count()!==0) throw Error('Rascunho virou resposta');
      for(const [i,g] of games.entries()) {
        const {sessionId}=sessions[i];
        if(!equal(core.draft(sessionId),saved[i])) throw Error('Rascunho alterado');
        await core.resumeSession(sessionId);
        if(resumeOffsets) origin=base+resumeOffsets[i];
        const {timer}=measure(core.openSession(g.gameId),after[i]);
        const event={schemaVersion:1,attemptId:crypto.randomUUID(),sessionId,
          gameId:g.gameId,gameVersion:g.gameVersion,disciplineId:g.disciplineId,
          contentId:g.contentIds[0],exerciseId:'teste.54',score:1,maxScore:1,
          result:'correct',...timer.evidence(elapsed)};
        await core.record(event);
        if(await core.record(event)!=='reenvio') throw Error('Reenvio duplicado');
        events.push(event);
        await core.finishBlock(sessionId,0);
        origin+=elapsed+shift;
      }
      core.close();
      core=await open(options);
      const rows=games.flatMap(g=>core.byContent(g.contentIds[0]));
      const plan=buildPlan({now:new Date(day+'T20:00:00Z'),immediate:60,weekly:120,
        attempts:rows,blocks:core.planning().blocks,recommendations:[],activeIds:[]});
      const intact=equal(rows,events)&&core.count()===7&&rows.every((r,i)=>
        r.clockErrorMs===null&&equal(r.spansV1.slice(0,4),saved[i].timing.spansV1));
      core.close();
      return {intact,seconds:rows.map(r=>r.activeSeconds),used:plan.used,total:plan.total,unassigned:plan.unassigned,
        done:games.map(g=>plan.history.find(h=>h.gameId===g.gameId).done)};
    }""",dict(games=manifests,before=before,after=after,shift=shift,resumeOffsets=resume_offsets))
    print(shift, "misto" if mixed else "fixo", expected, result)
    assert result['intact']
    assert result['seconds']==[a+b for a,b in zip(before,after)]
    assert abs(result['total']-expected)<=36
    assert result['done']==result['seconds'] and result['total']==expected
    assert result['used']==0 and result['unassigned']==expected


def overlap(page, games):
    # Dois cronômetros já em curso. A gravação do primeiro não pode deslocar
    # retroativamente os 20 s simultâneos do segundo.
    page.reload()
    result=page.evaluate("""async games=>{
      const {openExperimentalCore:open}=await import('/sgpa/persistencia.mjs');
      const {activeClock,activeTime}=await import('/sgpa/tempo.mjs');
      const options={localProfile:crypto.randomUUID()};
      const core=await open(options);
      await core.discover(games);
      const origin=Date.parse('2026-12-14T12:00:00Z'),ids=[],clocks=[];
      for(const g of games) {
        await core.activate(g.gameId);
        ids.push(await core.startBlock({gameId:g.gameId,disciplineId:g.disciplineId,
          contentId:g.contentIds[0],duration:300,target:300,date:'2026-12-14',
          type:'acquisition',reason:'Teste'}));
        clocks.push(activeClock(null,origin,null,0,core.confirmedUntil()));
      }
      const [a,b]=clocks;
      a.add(0,30000);
      b.add(10000,30000);
      const draft={exerciseId:'teste.54',helpUsed:false,timing:a.evidence(30000)};
      const add=IDBObjectStore.prototype.add;
      let aborted=false;
      try {
        IDBObjectStore.prototype.add=function(row) {
          if(row.action==='checkpoint') {aborted=true;this.transaction.abort();return;}
          return add.call(this,row);
        };
        await core.checkpoint(ids[0],draft);
      } catch(error) {
        if(!aborted) throw error;
      } finally {IDBObjectStore.prototype.add=add;}
      if(!aborted||core.draft(ids[0])||core.confirmedUntil()!==-Infinity)
        throw Error('Gravação abortada afetou o índice');
      await core.checkpoint(ids[0],draft);
      if(core.confirmedUntil()!==origin+30000) throw Error('Referência incorreta');
      b.add(30000,40000);
      const rows=[];
      for(const [i,g] of games.entries()) {
        const timing=clocks[i].evidence(i===0?30000:40000);
        const event={schemaVersion:1,attemptId:crypto.randomUUID(),sessionId:ids[i],
          gameId:g.gameId,gameVersion:g.gameVersion,disciplineId:g.disciplineId,
          contentId:g.contentIds[0],exerciseId:'teste.54',score:1,maxScore:1,
          result:'correct',...timing};
        await core.record(event);
        await core.finishBlock(ids[i],0);
        rows.push(event);
      }
      core.close();
      const replay=await open(options);
      const events=games.flatMap(g=>replay.byContent(g.contentIds[0]));
      replay.close();
      if(JSON.stringify(events)!==JSON.stringify(rows)) throw Error('Evidências divergentes');
      return activeTime([...events.reverse(),...events]);
    }""",games[:2])
    assert result==30+30-20
    print('Gravação abortada, recuperação, simultaneidade e reenvio OK · 40 s')


def hidden_and_reload(p):
    # Duas interfaces reais. Somente o relógio e a visibilidade são simulados.
    with TemporaryDirectory() as folder:
        page=launch(p,folder)
        page.set_default_timeout(10000)
        page.add_init_script("""
          window.ms=0;
          Object.defineProperty(performance,'now',{value:()=>window.ms});
          Object.defineProperty(performance,'timeOrigin',{value:Date.parse('2026-12-14T12:00:00Z')});
          window.visibility=value=>{
            Object.defineProperty(document,'hidden',{configurable:true,value});
            document.dispatchEvent(new Event('visibilitychange'));
          };
        """)
        games=['soma.html','treino-silabas.html']
        for name in games:
            page.goto(url+'experimental/'+name)
            page.click('#activate')
            page.click('#startTask' if name=='soma.html' else '#tasks button')
            page.wait_for_selector('#eq' if name=='soma.html' else '#word')
            page.wait_for_function("!document.querySelector('main').inert && !document.querySelector('#pause').disabled")
            page.evaluate('window.ms+=1000')
            page.wait_for_function("""()=>/1[.,]0/.test((document.querySelector('#elapsed')||
              document.querySelector('#time')).textContent)""")
            page.evaluate('visibility(true);window.ms+=45000')
            page.wait_for_timeout(400)
            page.evaluate('visibility(false)')
            page.click('#pause')
            expect(page.locator('#pause')).to_have_text('Retomar')
            page.evaluate('window.ms+=20000')
            page.click('#pause')
            expect(page.locator('#pause')).to_have_text('Pausar')
            page.evaluate('window.ms+=1000')
            page.click('#pause')
            expect(page.locator('#pause')).to_have_text('Retomar')
        for name in games:
            page.goto(url+'experimental/'+name)
            expect(page.locator('#pause')).to_have_text('Retomar')
            page.click('#end')
            expect(page.locator('#menu')).to_be_visible()
        rows=journal(page)
        assert not any(r['action']=='record' for r in rows)
        times=[r['args'][1] for r in rows if r['action']=='finishBlock']
        assert [t['activeSeconds'] for t in times]==[2,2],times
        assert times[0]['spansV1'][-1]<=times[1]['spansV1'][0],times
        print('Pausa, aba oculta e recarga OK · 4 s ativos sem respostas')
        page.context.close()


if __name__=='__main__':
    with sync_playwright() as p, TemporaryDirectory() as folder:
        hidden_and_reload(p)
        page=launch(p,folder)
        base=url+'experimental/'
        assets[base+'clock.html']=b'<title>Teste local</title>'
        page.goto(base+'clock.html')
        page.context.set_offline(True)
        games=[row['manifest'] for row in json.loads(assets[base+'catalogo.json'])['games']]
        assert len({g['disciplineId'] for g in games})==7
        overlap(page,games)
        alternate(page,games,-75000,mixed=True)
        for shift in (0,-75000,-600000,600000):
            alternate(page,games,shift)
        page.context.close()
