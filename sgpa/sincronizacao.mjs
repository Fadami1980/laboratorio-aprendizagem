import { check, validateAttempt } from './validacao.mjs';
import { signIn, emulator } from './emulador.mjs';

function canonical(event) {
  return JSON.stringify(Object.keys(event).sort().map(key =>
    [key, key === 'occurredAt' ? new Date(event[key]).toISOString() : event[key]]));
}

// O registro local e o marcador de envio são gravados atomicamente por tentativa.
// Nenhum dado do banco local legado ou de uma conta anterior é importado.
function openQueue(uid) {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open('demo-sgpa-sync-'+uid,1);
    request.onupgradeneeded = () => request.result.createObjectStore('attempts',{keyPath:'event.attemptId'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transaction(db, operation) {
  return new Promise((resolve,reject) => {
    const tx = db.transaction('attempts','readwrite');
    let error;
    const result = operation(tx.objectStore('attempts'), reason => {
      error = reason;
      tx.abort();
    });
    tx.oncomplete = () => resolve(result.result);
    tx.onabort = () => reject(error ?? tx.error);
  });
}

export async function connect(alias, password, create = false) {
  const identity = await signIn(alias,password,create);
  const remote = emulator(identity);
  const db = await openQueue(identity.uid);
  let closed = false;
  const ready = () => check(!closed,'Sessão encerrada');
  async function rows() {
    ready();
    const data = await transaction(db, store=>store.getAll());
    ready();
    return data;
  }
  function save(event,state) {
    ready();
    return transaction(db,(store,abort)=>{
      const read = store.get(event.attemptId);
      read.onsuccess = () => {
        const old = read.result;
        if (old && canonical(old.event) !== canonical(event)) {
          abort(Error('Conflito de identificador'));
          return;
        }
        if (!old || old.state !== 'sincronizado' && state !== 'pendente')
          store.put({event:old?.event ?? event,state});
      };
      return read;
    });
  }

  // A tela de diagnóstico usa uma reserva por tentativa. O ID da intenção
  // sobrevive à perda da resposta do commit, sem guardar senha nem token.
  const intent='demo-sgpa-intent-'+identity.uid;
  async function reserve(copy) {
    ready();
    const previous=await transaction(db,store=>store.get(copy.attemptId));
    if (previous) return save({...copy,claim:previous.event.claim},'pendente');
    check(navigator.onLine,'Reserva requer conexão');
    const sessionId=localStorage.getItem(intent) ?? copy.sessionId;
    localStorage.setItem(intent,sessionId);
    const key='sessions/'+sessionId;
    const value={gameId:copy.gameId,contentId:copy.contentId,sessionId,claim:sessionId,
      state:'ativa',blockId:null,residual:0};
    try { await remote.writeEntity({key,value}); }
    catch(error) {
      const current=(await remote.entities()).get(key)?.value;
      if (current?.state!=='ativa' || current.claim!==sessionId ||
          current.gameId!==copy.gameId || current.contentId!==copy.contentId) {
        if (current?.state==='encerrada') localStorage.removeItem(intent);
        throw error;
      }
    }
    await save({...copy,sessionId,claim:sessionId},'pendente');
    localStorage.removeItem(intent);
  }

  return {
    logout() { closed = true; db.close(); },
    rows,
    async record(event,manifest) {
      const copy = structuredClone(event);
      validateAttempt(copy,manifest);
      await navigator.locks.request(intent,()=>reserve(copy));
    },
    async sync() {
      const failures = [];
      for (const {event,state} of await rows()) {
        if (state === 'sincronizado') continue;
        ready();
        try {
          const confirmed = await remote.put(event);
          check(canonical(confirmed) === canonical(event),'Conflito de identificador');
          const key='sessions/'+event.sessionId;
          const row=(await remote.entities()).get(key);
          check(row && row.value.claim===event.claim,'Posse divergente');
          if (row.value.state!=='encerrada') {
            ready();
            await remote.writeEntity({key,revision:row.revision,value:{...row.value,state:'encerrada'}});
          }
          await save(event,'sincronizado');
        } catch (error) {
          await save(event,'erro');
          failures.push(error);
        }
      }
      if (failures.length) throw failures[0];
      ready();
      await remote.pull(async events => {
        for (const event of events) {
          validateAttempt(event,{...event,contentIds:[event.contentId]});
          await save(event,'sincronizado');
        }
      });
      return rows();
    },
    async settings() {
      ready();
      const data = await remote.settings();
      ready();
      return data;
    },
    async configure(value, revision) {
      ready();
      try {
        const updated = await remote.configure(value,revision);
        ready();
        return updated;
      } catch (error) {
        ready();
        if ([400,409,412].includes(error.status)) {
          const current = await remote.settings();
          ready();
          if (current.revision !== revision)
            return {conflict:true,local:value,current};
        }
        throw error;
      }
    }
  };
}
