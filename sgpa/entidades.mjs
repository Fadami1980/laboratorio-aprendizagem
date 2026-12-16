import {check, uuid} from './validacao.mjs';

export const sameEntity = (a,b) => a && b &&
  Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k=>a[k]===b[k]);

// Cada revisão pertence a um documento. O diário local é a fila, inclusive offline.
export function entities(local) {
  const rows = new Map();
  function change(key,value) {
    const old = rows.get(key);
    rows.set(key,{key,value,revision:old?.revision ?? null,dirty:true,
      generation:(old?.generation ?? 0)+1});
  }
  function preference(id, state) {
    const {gameVersion} = local.manifests().find(m=>m.gameId===id);
    change('preferences/'+id,{gameId:id,gameVersion,state});
  }
  function start(gameId,contentId,sessionId,task) {
    const value={sessionId,gameId,contentId,state:'ativa',claim:sessionId,blockId:null,residual:0};
    if (task) {
      const {date,disciplineId,duration,target,reason,type} = task;
      Object.assign(value,{date,disciplineId,duration,target,reason,type,blockId:sessionId,
        taskId:[date,disciplineId,contentId].join('/')});
    }
    change('sessions/'+sessionId,value);
    return sessionId;
  }
  function transition(id,state,residual=0) {
    const key='sessions/'+id;
    const row=rows.get(key);
    check(row && !row.claiming && !row.foreign,'Sessão em uso em outro dispositivo');
    const timing=typeof residual==='object' ?
      {residual:residual.activeSeconds,residualV1:JSON.stringify(residual)} : {residual};
    change(key,{...row.value,state,...timing});
    return state;
  }
  function apply(row,discardUnconfirmed=false) {
    const v=row.value;
    if (row.key.startsWith('preferences/')) {
      local.applyPreference(v);
    } else {
      local.applySession(v,row.foreign,discardUnconfirmed);
    }
  }
  return {
    sessionRow:id=>structuredClone(rows.get('sessions/'+id)),
    entities:()=>structuredClone([...rows.values()]),
    discover(manifests,invalid) {
      const previous = new Set(local.manifests().map(m=>m.gameId));
      const result = local.discover(manifests,invalid);
      for (const m of manifests) {
        const pref=rows.get('preferences/'+m.gameId);
        if (pref && !previous.has(m.gameId)) apply(pref);
      }
      return result;
    },
    activate(id) { local.activate(id); preference(id,'ativo'); },
    archive(id) { local.archive(id); preference(id,'arquivado'); },
    startSession(game,content,id) {
      local.startSession(game,content,id);
      return start(game,content,id);
    },
    startBlock(task,id) {
      local.startBlock(task,id);
      return start(task.gameId,task.contentId,id,task);
    },
    pauseSession(id) { local.pauseSession(id); return transition(id,'pausada'); },
    resumeSession(id) { local.resumeSession(id); return transition(id,'ativa'); },
    endSession(id) { local.endSession(id); return transition(id,'encerrada'); },
    finishBlock(id,residual) { local.finishBlock(id,residual); transition(id,'encerrada',residual); },
    claimSession(id,claim) {
      const key='sessions/'+id;
      const row=rows.get(key);
      check(uuid(claim) && row && !row.dirty && row.value.state==='pausada','Confirme a pausa antes de retomar');
      change(key,{...row.value,state:'ativa',claim});
      rows.get(key).claiming=true;
    },
    entityRevision(key,generation,remote,mode) {
      const old=rows.get(key);
      if (old?.revision===remote.revision && !old.dirty) return 'inalterado';
      const v=remote.value;
      const session=key==='sessions/'+v.sessionId;
      check(session || key==='preferences/'+v.gameId,'Documento incompatível');
      if ((old?.generation ?? 0)!==generation) {
        // Uma edição local posterior ao envio continua na fila.
        check(mode==='ack' && old?.dirty,'Entidade alterada. Atualize.');
        old.revision=remote.revision;
        return;
      }
      if (mode==='keep') {
        check(!session && old?.dirty,'Resolução inválida');
        old.revision=remote.revision;
        old.generation++;
        return;
      }
      if (mode==='ack') check(sameEntity(old?.value,v),'Confirmação divergente');
      const row={key,value:v,generation:generation+1,dirty:false,revision:remote.revision,
        foreign:session && mode!=='ack' && v.state==='ativa'};
      rows.set(key,row);
      if (mode!=='ack' || old.claiming) apply(row,mode==='resolve' && old?.dirty);
    }
  };
}
