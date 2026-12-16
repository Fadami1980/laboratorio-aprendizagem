import { credited, residualEvent } from './tempo.mjs';
// Planejador experimental puro. Datas civis em São Paulo, semana iniciada na segunda.
const calendar = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'});
const dateOf = instant => calendar.format(new Date(instant));
const seconds = value => Math.round(value * 100) / 100;
const pair = r => JSON.stringify([r.disciplineId, r.contentId]);

export function buildPlan({now, immediate, weekly, disciplineId = null, mode = 'general',
  recommendations, activeIds, attempts = [], blocks = []}) {
  if (![immediate, weekly].every(n => Number.isFinite(n) && n >= 0) ||
      !['general','discipline','free'].includes(mode)) throw Error('Disponibilidade ou modo inválido');
  const date = dateOf(now);
  const midnight = new Date(date);
  midnight.setUTCDate(midnight.getUTCDate() - (midnight.getUTCDay()+6)%7);
  const monday = midnight.toISOString().slice(0,10);
  const sessions = new Map();
  const progress = new Map();
  let used = 0, planned = 0;
  for (const block of [...blocks].sort((a,b)=>a.sessionId.localeCompare(b.sessionId))) {
    if (sessions.has(block.sessionId)) continue;
    sessions.set(block.sessionId, block);
    if (block.date !== date) continue;
    const key = pair(block);
    const prior = progress.get(key);
    if (!prior) progress.set(key, {...block, done:0});
    else if (prior.target !== block.target) {
      prior.conflictingTargets = [...new Set([...(prior.conflictingTargets ?? [prior.target]),block.target])]
        .sort((a,b)=>a-b);
    }
  }
  // O tempo residual é só o da questão interrompida, nunca o total da sessão.
  function account(id, day, duration) {
    if (day >= monday && day <= date) used += duration;
    const block = sessions.get(id);
    if (block?.date === date) {
      progress.get(pair(block)).done += duration;
      planned += duration;
    }
  }
  const timed=[...attempts];
  for (const block of sessions.values()) {
    const residual=residualEvent(block);
    if (residual) timed.push(residual);
    else account(block.sessionId,block.date,block.residual ?? 0);
  }
  for (const [e,duration] of credited(timed)) {
    account(e.sessionId, e.blockDay ?? e.legacy?.original?.day ?? dateOf(e.occurredAt), duration);
  }
  const weeklyLeft = seconds(Math.max(0, weekly*60-used));
  let left = Math.max(0, Math.min(weeklyLeft, seconds(immediate*60-planned)));
  const tasks = [];
  const history = [...progress.values()].map(b => ({...b, done:seconds(b.done),
    completed:seconds(b.done) >= (b.conflictingTargets?.[0] ?? b.target)}));
  const result = {date, tasks, history, weeklyLeft, used:seconds(used), planned:seconds(planned)};
  if (mode === 'free') return result;
  // Heurística provisória: urgência informada, desempate pela ordem de entrada.
  // Um bloco por conteúdo no dia. Não repetir para preencher o orçamento.
  const assigned = new Set();
  for (const r of [...recommendations].sort((a,b) => b.urgency-a.urgency)) {
    if (mode === 'discipline' && r.disciplineId !== disciplineId) continue;
    const gameId = r.gameIds.find(id => activeIds.includes(id));
    const key = pair(r);
    if (!gameId || assigned.has(key)) continue;
    const prior = progress.get(key);
    if (prior?.conflictingTargets) continue;
    const min = r.minutesMin*60;
    const suggested = Math.min(r.minutesSuggested, r.minutesMax)*60;
    if (!(min > 0 && Number.isFinite(suggested) && suggested >= min)) continue;
    const target = prior?.target ?? Math.min(left, suggested);
    const duration = seconds(Math.min(left, target-(prior?.done ?? 0), suggested));
    if (duration <= 0 || duration < min && (!prior || duration < seconds(target-prior.done))) continue;
    tasks.push({gameId, disciplineId:r.disciplineId, contentId:r.contentId, date, target,
      duration, reason:r.reason, type:r.type, sampleSize:r.sampleSize, confidence:r.confidence});
    assigned.add(key);
    left = seconds(left-duration);
  }
  return result;
}
