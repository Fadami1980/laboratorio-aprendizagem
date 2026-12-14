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

  return {
    logout() { closed = true; db.close(); },
    rows,
    async record(event,manifest) {
      const copy = structuredClone(event);
      validateAttempt(copy,manifest);
      await save(copy,'pendente');
    },
    async sync() {
      const failures = [];
      for (const {event,state} of await rows()) {
        if (state === 'sincronizado') continue;
        ready();
        try {
          const confirmed = await remote.put(event);
          check(canonical(confirmed) === canonical(event),'Conflito de identificador');
          await save(event,'sincronizado');
        } catch (error) {
          await save(event,'erro');
          failures.push(error);
        }
      }
      ready();
      for (const event of await remote.list()) {
        // O servidor já verificou as regras. Conferir também o esquema SGPA/1.
        validateAttempt(event,{...event,contentIds:[event.contentId]});
        await save(event,'sincronizado');
      }
      if (failures.length) throw failures[0];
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
