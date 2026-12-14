import { digest } from './backup.mjs';
import { check, validateAttempt } from './validacao.mjs';

const ops = ['soma', 'subtracao', 'multiplicacao', 'divisao'];
const games = [...ops, 'operacoes'];
const map = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const nonnegative = v => Number.isFinite(v) && v >= 0;
const integer = v => Number.isSafeInteger(v) && v >= 0;
const date = v => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().startsWith(v);
const provider = t => ops.includes(t.op) && [t.op, 'operacoes'].includes(t.gameId);

function validateSnapshot(s) {
  check(s?.version === 1 && Array.isArray(s.events) && map(s.items) &&
    map(s.enabled) && map(s.statuses), 'Formato legado inválido');
  check(nonnegative(s.goal) && integer(s.days) && s.days <= 7 &&
    nonnegative(s.selected), 'Configuração inválida');
  for (const [key, value] of Object.entries(s.enabled))
    check(games.includes(key) && typeof value === 'boolean', 'Ativação inválida');
  for (const [key, value] of Object.entries(s.statuses))
    check(games.includes(key) && ['ativo','inativo','arquivado'].includes(value), 'Estado inválido');
  const p = s.plan;
  check(p === null || (map(p) && typeof p.id === 'string' && p.id.length &&
    date(p.date) && nonnegative(p.minutes) && Array.isArray(p.tasks) &&
    p.tasks.every(t => map(t) && provider(t) && nonnegative(t.minutes) &&
      nonnegative(t.done) && typeof t.reason === 'string')), 'Plano inválido');
  for (const [key, item] of Object.entries(s.items)) {
    const [op, a, b] = key.split(':');
    check(ops.includes(op) && /^[a-z]+:(10|[0-9]):(10|[0-9])$/.test(key) &&
      (op !== 'subtracao' || +a >= +b) && (op !== 'divisao' || +b > 0) &&
      map(item) && integer(item.stage) && integer(item.hits) && integer(item.errors) &&
      date(item.due) && integer(item.last), 'Revisão inválida');
  }
  for (const e of s.events) {
    check(map(e) && provider(e) && typeof e.id === 'string' &&
      e.id.startsWith(e.op + ':') && Object.hasOwn(s.items, e.id) &&
      typeof e.label === 'string' && typeof e.ok === 'boolean' &&
      nonnegative(e.seconds) && integer(e.at) && e.at <= 8640000000000000 &&
      date(e.day), 'Evento legado inválido');
  }
}

// UUIDv8 derivado do SHA-256. O índice distingue até respostas idênticas.
async function uuid(key) {
  const h = await digest(key);
  return [h.slice(0,8), h.slice(8,12), '8'+h.slice(13,16),
    'a'+h.slice(17,20), h.slice(20,32)].join('-');
}

export async function legacyCommands(text) {
  check(typeof text === 'string', 'Esperado JSON da v2.1');
  const snapshot = JSON.parse(text);
  validateSnapshot(snapshot);
  const source = await digest(text);
  const commands = [['legacySnapshot', [{ source, snapshot }]]];
  const sessions = new Map();
  for (const [index, original] of snapshot.events.entries()) {
    const { gameId, id, op, ok, seconds, at } = original;
    if (!sessions.has(gameId)) sessions.set(gameId, await uuid(source + ':batch:' + gameId));
    const attempt = {
      schemaVersion: 1, attemptId: await uuid(source + ':event:' + index),
      sessionId: sessions.get(gameId), gameId, gameVersion: '2.1.0',
      exerciseId: id, disciplineId: 'matematica', contentId: 'mat.' + op,
      result: ok ? 'correct' : 'incorrect', score: Number(ok), maxScore: 1,
      activeSeconds: seconds, occurredAt: new Date(at).toISOString(),
      legacy: { source, index, original, syntheticSession: true }
    };
    commands.push(['legacyAttempt', [attempt]]);
  }
  return commands;
}

// Revalidar também na reconstrução do diário. Nenhum jogo é ativado pela migração.
export function legacyReplay(insert) {
  let batch, index = 0;
  return {
    legacySnapshot(value) {
      check(!batch && typeof value?.source === 'string' && /^[a-f0-9]{64}$/.test(value.source),
        'Origem inválida');
      validateSnapshot(value.snapshot);
      batch = value;
    },
    legacyAttempt(a) {
      const e = batch?.snapshot.events[index];
      check(e && a?.legacy?.index === index && a.legacy.source === batch.source &&
        JSON.stringify(a.legacy.original) === JSON.stringify(e) &&
        a.exerciseId === e.id && a.activeSeconds === e.seconds &&
        a.occurredAt === new Date(e.at).toISOString() && a.score === Number(e.ok) &&
        a.maxScore === 1, 'Tentativa divergente');
      validateAttempt(a, { gameId:e.gameId, gameVersion:'2.1.0',
        disciplineId:'matematica', contentIds:['mat.' + e.op] });
      index++;
      return insert(a);
    },
    complete() {
      check(!batch || index === batch.snapshot.events.length, 'Migração incompleta');
    }
  };
}
