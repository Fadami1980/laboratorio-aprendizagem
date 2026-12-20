import {validSpans,residualEvent} from './tempo.mjs';
import {tabSessions} from './abas.mjs';
import { emulator, resume } from './emulador.mjs';
import { entities } from './entidades.mjs';
import { laboratory, recovery, encodeBackup, decodeBackup } from './backup.mjs';
import { legacyCommands, legacyReplay } from './migracao.mjs';
import { createReplayCore } from './nucleo.mjs';
import { check, validateAttempt } from './validacao.mjs';

const store = 'eventos';
const arity = new Map([
  ['checkpoint',2], ['entityRevision',4], ['claimSession',2],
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
  const drafts = new Map();
  // Índice derivado por perfil, reconstruído no replay. A projeção candidata
  // só se torna visível após o commit da transação que aceitou a evidência.
  let confirmedUntil=-Infinity;
  function observe(event) {
    const end=event?.spansV1?.at(-1);
    if (Number.isSafeInteger(end)) confirmedUntil=Math.max(confirmedUntil,end*10);
  }
  const sync=entities(local);
  let dirty = false, revision = null, generation = 0;
  const core = {
    ...local,
    ...sync,
    confirmedUntil:()=>confirmedUntil,
    finishBlock(id,timing) {
      sync.finishBlock(id,timing);
      observe(timing);
    },
    entityRevision(key,generation,remote,mode) {
      const result=sync.entityRevision(key,generation,remote,mode);
      if (result!=='inalterado' && key.startsWith('sessions/')) {
        const value=sync.sessionRow(key.slice(9))?.value;
        if (value?.state==='encerrada' && value.blockId) observe(residualEvent(value));
      }
      return result;
    },
    draft:id=>structuredClone(drafts.get(id)),
    checkpoint(id,draft) {
      const block=core.sessionRow(id)?.value;
      check(block?.blockId===id && block.state==='ativa' && validSpans(draft.timing) &&
        draft.timing.activeSeconds<=block.duration && typeof draft.exerciseId==='string' &&
        typeof draft.helpUsed==='boolean','Tempo de bloco inválido');
      const old=drafts.get(id);
      if (old) {
        check(old.exerciseId===draft.exerciseId && old.timing.activeSeconds<=draft.timing.activeSeconds,
          'Questão alterada durante a recuperação');
        if (old.timing.activeSeconds===draft.timing.activeSeconds && old.helpUsed===draft.helpUsed)
          return 'inalterado';
      }
      drafts.set(id,draft);
      // O fim do trecho durável orienta a próxima sessão, sem creditar o rascunho.
      observe(draft.timing);
    },
    record(event) {
      const result = local.record(event);
      if (result !== 'reenvio') {
        observe(event);
        pending.set(event.attemptId,event);
        drafts.delete(event.sessionId);
      }
      return result;
    },
    confirmed(events) {
      let changed = false;
      for (const event of events) {
        // Evidência remota não cria sessões nem ativa provedores neste aparelho.
        validateAttempt(event,{...event,contentIds:[event.contentId]});
        const added = accept(event) !== 'reenvio';
        if (added) observe(event);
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

// Recuperação sem escrita. O arquivo original permanece disponível byte por byte.
// A projeção interna não expõe comandos, fila executável ou sessões jogáveis.
export async function inspectBackup(text) {
  const entries = await decodeBackup(text,null,null,true);
  const data = replay(entries);
  return Object.freeze({original:text, entries:structuredClone(entries),
    count:data.count(), pending:data.outbox().pending.length,
    byContent:id=>data.byContent(id), verified:false});
}

export async function openExperimentalCore({ restoreLab = false, account = null,
    token = null, localProfile = null, gameScope, onChange } = {}) {
  check(!localProfile || (!account && !token && !restoreLab),'Perfil local incompatível');
  let registry = null;
  if (account !== null) {
    check(!restoreLab && typeof token==='string' && token.length>0,'Autenticação obrigatória');
    const identity=await resume(token);
    check(identity.uid===account,'Titular divergente');
    registry=emulator(identity);
  } else if (localProfile) account=localProfile;
  const name = restoreLab ? recovery : laboratory;
  check(account === null || (typeof account === 'string' && /^[a-zA-Z0-9_-]+$/.test(account)), 'Conta inválida');
  const db = await open(localProfile ? 'sgpa-perfil-local-'+account :
    account ? 'demo-sgpa-integrado-'+account : name);
  const tabs=tabSessions(db.name);
  const channel=new BroadcastChannel('sgpa/refresh/'+db.name);
  if (onChange) channel.onmessage=()=>transact().then(onChange).catch(()=>{});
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
        if (['pauseSession','finishBlock','endSession'].includes(action)) tabs.release(args[0]);
        if (action==='entityRevision' && args[0].startsWith('sessions/')) {
          const id=args[0].slice(9);
          const row=next.sessionRow(id);
          if (row?.foreign || row?.value.state==='encerrada') tabs.release(id);
        }
        if (['startSession','startBlock','pauseSession','resumeSession','claimSession',
          'endSession','finishBlock','entityRevision','record'].includes(action) && result!=='inalterado')
          channel.postMessage('atualizar');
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
            if (suffix.length && args[1]!=='migration' && (localProfile || (!registry && !restoreLab)))
              throw Error('Use recuperação isolada para arquivos sem registro');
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
          if (restoreLab && ['record','resumeSession','startSession','startBlock'].includes(action))
            throw Error('Recuperação isolada sem prática ativa');
          if (action==='checkpoint') check(tabs.owns(args[0]),'Reserva pertence a outra aba');
          if (['pauseSession','finishBlock','endSession'].includes(action) &&
            next.sessionRow(args[0])?.value.state==='ativa')
            check(tabs.owns(args[0]),'Reserva pertence a outra aba');
          if (registry && action==='record') {
            const row=next.sessionRow(args[0].sessionId);
            check(row?.revision && !row.foreign && !row.dirty && row.value.state==='ativa' &&
              row.value.claim===args[0].claim,'Reserva não confirmada. Evidência não gravada.');
          }
          const entry = { version: 1, sequence: size + 1, action, args };
          result = apply(next, entry, entry.sequence);
          if (action==='record' && result!=='reenvio')
            check(tabs.owns(args[0].sessionId),'Reserva pertence a outra aba');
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
    // Recuperação após recarga ou fechamento. Uma aba observadora não
    // pausa a proprietária e a biblioteca não toma reservas dos jogos.
    if (!restoreLab) for (const row of projection.entities()) {
      const v=row.value;
      if (v.sessionId && v.state==='ativa' && !row.foreign &&
          (gameScope===undefined || gameScope===v.gameId)) await tabs.acquire(v.sessionId);
    }
  } catch (error) {
    db.close();
    throw error;
  }
  async function begin(action,...args) {
    if (registry) check(navigator.onLine,'Reserva requer conexão');
    const id=await tabs.reserve(args.at(-1),()=>transact(action,...args));
    if (!registry) return id;
    const row=projection.sessionRow(id);
    try {
      const result=await registry.writeEntity(row);
      await transact('entityRevision',row.key,row.generation,result,'ack');
    } catch (error) {
      if (error.status===409 || error.status===412 || error.status===400 || error.status===403) {
        // Só abandonar a intenção se o servidor confirmar outro titular
        // da reserva e a ausência desta sessão. Nenhuma jogada foi liberada.
        const docs=await registry.entities();
        if (!docs.has(row.key) && [...docs.values()].some(({value})=>
          value.gameId===row.value.gameId && value.state==='ativa')) {
          await transact('endSession',id);
          throw Error('Já existe sessão ativa neste jogo');
        }
      }
      // O commit pode ter ocorrido apesar da perda da resposta. Nunca iniciar
      // outra sessão às cegas. A reconciliação usa o mesmo ID e a mesma posse.
      throw Error('Reserva pendente. Sincronize para recuperar a sessão.');
    }
    return id;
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
      return transact('restore', entries,'migration');
    },
    exportBackup: async () => encodeBackup(name, await transact('export'), account, registry),
    async importBackup(text) {
      const entries = await decodeBackup(text, account, registry);
      const saved=replay(entries);
      if (registry) check(!saved.outbox().pending.length && !saved.outbox().dirty &&
        !saved.entities().some(r=>r.dirty || r.value.state==='ativa'),
        'Backup com operações em curso. Use recuperação isolada.');
      return transact('restore', entries);
    },
    ...(account ? {
      entities: () => projection.entities(),
      entityRevision: (...args) => transact('entityRevision',...args),
      claimSession: async id => {
        if (registry) check(navigator.onLine,'Retomada requer conexão');
        return tabs.reserve(id,()=>transact('claimSession',id,crypto.randomUUID()));
      },
      outbox: () => projection.outbox(),
      confirmed: events => transact('confirmed',events),
      planRevision: (...args) => transact('planRevision',...args)
    } : {}),
    confirmedUntil:()=>projection.confirmedUntil(),
    draft:id=>projection.sessionRow(id)?.value.state==='encerrada'?null:projection.draft(id),
    checkpoint:(id,draft)=>transact('checkpoint',id,draft),
    planning: () => projection.planning(),
    configurePlan: value => transact('configurePlan', value),
    startBlock: task => begin('startBlock', task, crypto.randomUUID()),
    finishBlock: (id, residual) => transact('finishBlock', id, residual),
    manifests: () => projection.manifests(),
    discover: (manifests,invalid=[]) => transact('discover',manifests,invalid),
    archive: id => transact('archive',id),
    gameStatus: id => projection.gameStatus(id),
    ownsSession:tabs.owns,
    openSession(id) {
      if (restoreLab) return null;
      const current=projection.openSession(id);
      if (current?.state==='ativa' && !tabs.owns(current.sessionId)) return null;
      if (registry && current?.state==='ativa') {
        const row=projection.sessionRow(current.sessionId);
        if (!row?.revision || row.dirty || row.foreign) return null;
      }
      return current;
    },
    register: manifest => transact('register', manifest),
    activate: id => transact('activate', id),
    startSession: (id, content = null, session = crypto.randomUUID()) =>
      begin('startSession', id, content, session),
    pauseSession: id => transact('pauseSession', id),
    resumeSession: async id => {
      check(!registry,'Retomada requer reserva confirmada');
      return tabs.reserve(id,()=>transact('resumeSession', id));
    },
    endSession: id => transact('endSession', id),
    record: event => transact('record', registry ?
      {...event,claim:projection.sessionRow(event.sessionId)?.value.claim} : event),
    count: () => projection.count(),
    byContent(id) {
      const events = projection.byContent(id);
      return account ? events.sort((a,b) => Date.parse(a.occurredAt)-Date.parse(b.occurredAt) ||
        (a.attemptId < b.attemptId ? -1 : a.attemptId === b.attemptId ? 0 : 1)) : events;
    },
    refresh: () => transact(),
    close: () => {channel.close(); db.close();}
  };
}
