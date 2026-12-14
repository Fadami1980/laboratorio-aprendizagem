import { laboratory, recovery, encodeBackup, decodeBackup } from './backup.mjs';
import { createCore } from './nucleo.mjs';
import { check } from './validacao.mjs';

const store = 'eventos';
const arity = new Map([
  ['register', 1], ['activate', 1], ['startSession', 3],
  ['pauseSession', 1], ['resumeSession', 1], ['endSession', 1], ['record', 1]
]);

// CRC-32 detecta alterações acidentais inclusive em valores ainda válidos.
function checksum({ version, sequence, action, args }) {
  const bytes = new TextEncoder().encode(JSON.stringify([version, sequence, action, args]));
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

// Diário exclusivo do laboratório. Somente os comandos confirmados são duráveis.
// Reconstrução integral para volumes experimentais, sem salvar projeções.
function apply(core, entry, sequence) {
  check(entry?.version === 1, 'Versão de registro incompatível');
  const { action, args } = entry;
  check(entry.sequence === sequence && arity.has(action) &&
    Array.isArray(args) && args.length === arity.get(action), 'Registro inválido');
  if (action === 'startSession') check(typeof args[2] === 'string', 'Sessão sem ID');
  return core[action](...args);
}

function replay(entries, core = createCore()) {
  entries.forEach((entry, i) => {
    check(entry?.version === 1, 'Versão de registro incompatível');
    check(Object.keys(entry).length === 5 && entry.crc === checksum(entry), 'Registro corrompido');
    check(apply(core, entry, i + 1) !== 'reenvio', 'Tentativa duplicada no diário');
  });
  return core;
}

function open(name) {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(store, {keyPath:'sequence'});
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('Banco bloqueado por outra página'));
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

export async function openExperimentalCore({ restoreLab = false } = {}) {
  const name = restoreLab ? recovery : laboratory;
  const db = await open(name);
  let projection;

  // A mesma transação serializa abas e impede que uma leitura antiga substitua dados.
  function transact(action, ...values) {
    return new Promise((resolve, reject) => {
      const args = structuredClone(values);
      const tx = db.transaction(store, action ? 'readwrite' : 'readonly');
      const log = tx.objectStore(store);
      const read = log.getAll();
      let next = createCore();
      let result, failure;
      tx.onabort = () => reject(failure ?? tx.error ?? new Error('Gravação interrompida'));
      tx.oncomplete = () => {
        projection = next;
        resolve(result);
      };
      read.onsuccess = () => {
        try {
          const entries = read.result;
          replay(entries, next);
          if (action === 'export') {
            result = entries;
            return;
          }
          if (action === 'restore') {
            // Só estender um diário comum. Nunca apagar ou mesclar linhas divergentes.
            const incoming = args[0];
            const common = Math.min(entries.length, incoming.length);
            for (let i = 0; i < common; i++) {
              check(JSON.stringify(entries[i]) === JSON.stringify(incoming[i]),
                'Conflito de identificadores ou histórico divergente');
            }
            const suffix = incoming.slice(common);
            suffix.forEach(entry => log.add(entry));
            if (suffix.length) next = replay(incoming);
            result = suffix.length;
            return;
          }
          if (!action) return;
          const entry = { version: 1, sequence: entries.length + 1, action, args };
          result = apply(next, entry, entry.sequence);
          if (result !== 'reenvio') log.add({ ...entry, crc: checksum(entry) });
          if (action === 'record' && result !== 'reenvio') result = 'registrado-localmente';
        } catch (error) {
          failure = error;
          tx.abort();
        }
      };
    });
  }

  try {
    await transact();
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    exportBackup: async () => encodeBackup(name, await transact('export')),
    async importBackup(text) {
      const entries = await decodeBackup(text);
      replay(entries); // Validar todo o diário antes de abrir a transação de escrita.
      return transact('restore', entries);
    },
    register: manifest => transact('register', manifest),
    activate: id => transact('activate', id),
    startSession: (id, content = null, session = crypto.randomUUID()) =>
      transact('startSession', id, content, session),
    pauseSession: id => transact('pauseSession', id),
    resumeSession: id => transact('resumeSession', id),
    endSession: id => transact('endSession', id),
    record: event => transact('record', event),
    count: () => projection.count(),
    byContent: id => projection.byContent(id),
    refresh: () => transact(),
    close: () => db.close()
  };
}
