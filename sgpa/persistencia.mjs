import { entities } from './entidades.mjs';
import { laboratory, recovery, encodeBackup, decodeBackup } from './backup.mjs';
import { legacyCommands, legacyReplay } from './migracao.mjs';
import { createReplayCore } from './nucleo.mjs';
import { check, validateAttempt } from './validacao.mjs';

const store = 'eventos';
const arity = new Map([
  ['entityRevision',4], ['claimSession',2],
  ['confirmed',1], ['planRevision',3],
  ['discover',2], ['archive',1],
  ['configurePlan',1], ['startBlock',2], ['finishBlock',2],
  ['legacySnapshot', 1], ['legacyAttempt', 1], ['register', 1], ['activate', 1], ['startSession', 3],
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
// O diário continua sendo a única fonte durável.
function apply(core, entry, sequence) {
  check(entry?.version === 1, 'Versão de registro incompatível');
  const { action, args } = entry;
  check(entry.sequence === sequence && arity.has(action) &&
    Array.isArray(args) && args.length === arity.get(action), 'Registro inválido');
  if (action === 'startBlock') check(typeof args[1] === 'string', 'Bloco sem sessão');
  if (action === 'startSession') check(typeof args[2] === 'string', 'Sessão sem ID');
  return core[action](...args);
}

function replay(entries) {
  let history, accept;
  const local = createReplayCore(insert => {
    history = legacyReplay(insert);
    accept = insert;
  });
  // A fila é uma projeção do próprio diário: não há segunda escrita local.
  const pending = new Map();
  let dirty = false, revision = null, generation = 0;
  const core = {
    ...local,
    ...entities(local),
    record(event) {
      const result = local.record(event);
      if (result !== 'reenvio') pending.set(event.attemptId,event);
      return result;
    },
    confirmed(events) {
      let changed = false;
      for (const event of events) {
        // Evidência remota não cria sessões nem ativa provedores neste aparelho.
        validateAttempt(event,{...event,contentIds:[event.contentId]});
        const added = accept(event) !== 'reenvio';
        if (pending.delete(event.attemptId) || added) changed = true;
      }
      return changed ? 'atualizado' : 'inalterado';
    },
    configurePlan(value) {
      local.configurePlan(value);
      generation++;
      dirty = true;
    },
    planRevision(expected, remote, keepLocal) {
      check(expected === generation, 'Configuração local alterada. Reenvie.');
      if (!keepLocal && !dirty && revision === remote.revision) return 'inalterado';
      if (!keepLocal && remote.value) local.configurePlan(remote.value);
      revision = remote.revision;
      dirty = keepLocal;
      generation++;
    },
    outbox: () => structuredClone({pending:[...pending.values()],dirty,revision,generation,
      value:local.planning().availability})
  };
  const actions = { ...core, ...history };
  core.advance = (tail, offset) => {
    tail.forEach((entry, i) => {
      check(entry?.version === 1, 'Versão de registro incompatível');
      check(Object.keys(entry).length === 5 && entry.crc === checksum(entry), 'Registro corrompido');
      check(apply(actions, entry, offset + i + 1) !== 'reenvio', 'Tentativa duplicada no diário');
    });
    history.complete();
  };
  core.advance(entries, 0);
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

export async function openExperimentalCore({ restoreLab = false, account = null } = {}) {
  const name = restoreLab ? recovery : laboratory;
  check(account === null || (typeof account === 'string' && /^[a-zA-Z0-9_-]+$/.test(account)), 'Conta inválida');
  const db = await open(account ? 'demo-sgpa-integrado-'+account : name);
  // Duas projeções alternadas. Só publicamos a candidata após o commit.
  // Um abort descarta a candidata, sem modificar a visão confirmada.
  let projection, spare, length = 0, spareLength = 0;
  let queue = Promise.resolve();
  function transact(action, ...values) {
    const args = structuredClone(values);
    const result = queue.then(() => execute(action, args));
    queue = result.catch(() => {});
    return result;
  }

  function exclusive(core, action, args) {
    if (!['startSession','startBlock','resumeSession','claimSession'].includes(action)) return;
    const rows = core.entities();
    const game = action === 'startSession' ? args[0] : action === 'startBlock' ? args[0].gameId :
      rows.find(r => r.key === 'sessions/'+args[0])?.value.gameId;
    check(!rows.some(r => r.key.startsWith('sessions/') && r.value.gameId === game &&
      r.value.state === 'ativa'), 'Já existe sessão ativa neste jogo');
  }

  // A mesma transação serializa abas e impede que uma leitura antiga substitua dados.
  function execute(action, args) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction(store, action ? 'readwrite' : 'readonly');
      const log = tx.objectStore(store);
      const full = !spare || action === 'restore' || action === 'export';
      const offset = full ? 0 : spareLength;
      const read = full ? log.getAll() : log.getAll(IDBKeyRange.lowerBound(offset, true));
      let size;
      let next;
      let result, failure;
      tx.onabort = () => {
        spare = null;
        reject(failure ?? tx.error ?? new Error('Gravação interrompida'));
      };
      tx.oncomplete = () => {
        spare = projection;
        spareLength = length;
        projection = next;
        length = size;
        resolve(result);
      };
      read.onsuccess = () => {
        try {
          const entries = read.result;
          size = offset + entries.length;
          next = full ? replay(entries) : spare;
          if (!full) next.advance(entries, offset);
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
            if (suffix.length) {
              next = replay(incoming);
              size = incoming.length;
            }
            result = suffix.length;
            return;
          }
          if (!action) return;
          exclusive(next, action, args);
          const entry = { version: 1, sequence: size + 1, action, args };
          result = apply(next, entry, entry.sequence);
          if (result !== 'reenvio' && result !== 'inalterado') {
            log.add({ ...entry, crc: checksum(entry) });
            size++;
          }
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
    async migrateV21(text) {
      check(!account, 'Migração permitida apenas no laboratório local');
      const commands = await legacyCommands(text);
      const entries = commands.map(([action, args], i) => {
        const entry = { version: 1, sequence: i + 1, action, args };
        return { ...entry, crc: checksum(entry) };
      });
      replay(entries);
      return transact('restore', entries);
    },
    exportBackup: async () => encodeBackup(name, await transact('export'), account),
    async importBackup(text) {
      const entries = await decodeBackup(text, account);
      replay(entries); // Validar todo o diário antes de abrir a transação de escrita.
      return transact('restore', entries);
    },
    ...(account ? {
      entities: () => projection.entities(),
      entityRevision: (...args) => transact('entityRevision',...args),
      claimSession: id => transact('claimSession',id,crypto.randomUUID()),
      outbox: () => projection.outbox(),
      confirmed: events => transact('confirmed',events),
      planRevision: (...args) => transact('planRevision',...args)
    } : {}),
    planning: () => projection.planning(),
    configurePlan: value => transact('configurePlan', value),
    startBlock: task => transact('startBlock', task, crypto.randomUUID()),
    finishBlock: (id, residual) => transact('finishBlock', id, residual),
    manifests: () => projection.manifests(),
    discover: (manifests,invalid=[]) => transact('discover',manifests,invalid),
    archive: id => transact('archive',id),
    gameStatus: id => projection.gameStatus(id),
    openSession: id => projection.openSession(id),
    register: manifest => transact('register', manifest),
    activate: id => transact('activate', id),
    startSession: (id, content = null, session = crypto.randomUUID()) =>
      transact('startSession', id, content, session),
    pauseSession: id => transact('pauseSession', id),
    resumeSession: id => transact('resumeSession', id),
    endSession: id => transact('endSession', id),
    record: event => transact('record', event),
    count: () => projection.count(),
    byContent(id) {
      const events = projection.byContent(id);
      return account ? events.sort((a,b) => Date.parse(a.occurredAt)-Date.parse(b.occurredAt) ||
        (a.attemptId < b.attemptId ? -1 : a.attemptId === b.attemptId ? 0 : 1)) : events;
    },
    refresh: () => transact(),
    close: () => db.close()
  };
}
