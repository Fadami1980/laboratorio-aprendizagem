"""Regressão local em Chromium, sem serviços externos. Execute com python -B tests/etapa22.py."""
from tempfile import TemporaryDirectory
from playwright.sync_api import sync_playwright
from soma import launch

with TemporaryDirectory() as profile, sync_playwright() as p:
    page = launch(p, profile)
    page.wait_for_selector('#activate')
    print(page.evaluate("""async () => {
      const {openExperimentalCore:open}=await import('/sgpa/persistencia.mjs');
      const {buildPlan}=await import('/sgpa/geral.mjs');
      const {summarizeProgress}=await import('/sgpa/matematica.mjs');
      const assert=(b,msg)=>{if (!b) throw Error(msg)};
      const rejects=async (promise,msg)=>{
        try {await promise} catch(error) {assert(error.message.includes(msg),error.message);return}
        throw Error('Aceitou: '+msg);
      };
      const a=await open({localProfile:'alpha'}), b=await open({localProfile:'beta'});
      const mat={protocolVersion:1,gameId:'lab.soma',gameVersion:'1.0.0',title:'Soma',
        disciplineId:'matematica',contentIds:['mat.soma'],keywords:['soma'],mechanic:'direta',
        evaluationProfile:'mat.teste',capabilities:['timing','directed'],estimatedMinutes:5};
      await a.register(mat);
      await a.activate(mat.gameId);
      const c=await open({localProfile:'alpha'});
      const start=core=>core.startSession(mat.gameId, 'mat.soma');
      const race=await Promise.allSettled([start(a),start(c)]);
      assert(race.filter(r=>r.status==='fulfilled').length===1,'Duas aberturas');
      const sessionId=race.find(r=>r.status==='fulfilled').value;
      await rejects(c.startBlock({gameId:mat.gameId}), 'sessão ativa');
      const event={schemaVersion:1,attemptId:crypto.randomUUID(),sessionId,gameId:mat.gameId,
        gameVersion:'1.0.0',exerciseId:'mat.soma.001',disciplineId:'matematica',contentId:'mat.soma',
        result:'correct',score:1,maxScore:1,occurredAt:'2026-12-14T12:00:00.000Z',activeSeconds:30};
      await Promise.all([a.record(event),c.record({...event,attemptId:crypto.randomUUID()})]);
      await a.refresh();
      const attempts=a.byContent(event.contentId);
      const plan=items=>buildPlan({now:new Date(event.occurredAt),weekly:60,immediate:10,
        recommendations:[],activeIds:[],attempts:items}).used;
      assert(attempts.length===2 && plan(attempts)===30 && summarizeProgress(attempts,new Date(event.occurredAt),mat.gameId).activeSeconds===30,'Tempo');
      assert(summarizeProgress(attempts).attempts===0,'Jogo independente contaminou a Soma');
      const more=[...attempts,{...event,sessionId:crypto.randomUUID(),attemptId:crypto.randomUUID(),
        occurredAt:'2026-12-14T12:00:15.000Z'}];
      assert(plan(more)===45 && plan(more.reverse())===45,'Sobreposição parcial');
      assert(await a.record(event)==='reenvio','Reenvio');
      const backup=await a.exportBackup();
      await rejects(b.importBackup(backup),'vínculo');
      await rejects(b.importBackup(backup.replace('alpha','beta')),'SHA-256');
      const lab=await open();
      await rejects(a.importBackup(await lab.exportBackup()),'vínculo');
      await rejects(lab.importBackup(backup),'vínculo');
      assert(!b.count() && !b.outbox().pending.length,'Contaminação');
      assert(await c.importBackup(backup)===0,'Reimportação');
      await a.pauseSession(sessionId);
      const next=await start(c);
      await rejects(a.resumeSession(sessionId),'sessão ativa');
      await c.endSession(next);
      await a.resumeSession(sessionId);
      const original=IDBObjectStore.prototype.getAll;
      let reads=0, rows=0;
      IDBObjectStore.prototype.getAll=function(...args) {
        const request=original.apply(this,args);
        request.addEventListener('success',()=>{reads++;rows+=request.result.length});
        return request;
      };
      try {
        for(let n=0;n<100;n++) await a.record({...event,attemptId:crypto.randomUUID()});
      } finally {IDBObjectStore.prototype.getAll=original}
      assert(rows<=105 && a.count()===102,'Diário integral '+rows);
      await c.refresh();
      assert(c.count()===102 && c.outbox().pending.length===102,'Aba desatualizada');
      a.close(); c.close(); lab.close(); b.close();
      const reopened=await open({localProfile:'alpha'});
      assert(reopened.count()===102,'Recuperação');
      reopened.close();
      return {reads,rows,attempts:102};
    }"""))
    page.context.close()
