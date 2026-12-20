import { credited, residualEvent } from './tempo.mjs';
// Planejador experimental puro. Datas civis em São Paulo, semana iniciada na segunda.
const calendar = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'});
const dateOf = instant => calendar.format(new Date(instant));
const seconds = value => Math.round(value * 100) / 100;
const pair = r => JSON.stringify([r.disciplineId, r.contentId]);

// Primeiro milissegundo de uma data civil, respeitando o fuso do calendário.
// Só é necessário localizar a fronteira quando um trecho a atravessa.
function civilStart(day) {
  let lo=Date.parse(day), hi=lo+86400000;
  while(hi-lo>1) {
    const mid=Math.floor((lo+hi)/2);
    if(dateOf(mid)<day) lo=mid;
    else hi=mid;
  }
  return hi;
}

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
  // Progresso pertence à tarefa. A semana é calculada separadamente,
  // depois da união dos intervalos, sem modificar os eventos.
  let total=0, unassigned=0, estimated=false;
  function progressOf(id,duration) {
    total+=duration;
    const block=sessions.get(id);
    if (block?.date===date) {
      progress.get(pair(block)).done+=duration;
      planned+=duration;
    }
  }
  function byDay(day,duration,estimate=false) {
    if (!duration) return;
    if (!day) unassigned+=duration;
    else if (day>=monday && day<=date) {
      used+=duration;
      if (estimate) estimated=true;
    }
  }
  const reliable=e=>e.attemptId && e.spansV1 && Number.isFinite(e.clockErrorMs) && !e.legacy;
  function byInterval(e,start,end) {
    if (!reliable(e)) return;
    const first=dateOf(start), last=dateOf(end-1);
    if (last<monday || first>date) {
      if (dateOf(end-1+e.clockErrorMs)>=monday && dateOf(start-e.clockErrorMs)<=date) estimated=true;
      return;
    }
    if (first<monday) start=civilStart(monday);
    if (last>date) end=civilStart(new Date(Date.parse(date)+86400000).toISOString().slice(0,10));
    used+=(end-start)/1000;
    if (dateOf(start-e.clockErrorMs)<monday || dateOf(end-1+e.clockErrorMs)>date) estimated=true;
  }
  const timed=[...attempts];
  for (const block of sessions.values()) {
    const residual=residualEvent(block);
    if (residual) timed.push(residual);
    else if (block.residual) {
      progressOf(block.sessionId,block.residual);
      byDay(block.date,block.residual,true);
    }
  }
  for (const [e,duration] of credited(timed,byInterval)) {
    progressOf(e.sessionId,duration);
    if (reliable(e)) continue;
    // Se o horário foi projetado, a data do bloco é a referência do plano.
    // Treino livre sem referência civil fica separado de qualquer semana.
    const legacy=e.legacy?.original?.day;
    const blockDay=sessions.get(e.sessionId)?.date;
    const oldDate=e.clockErrorMs===undefined && Number.isFinite(Date.parse(e.occurredAt))
      ? dateOf(e.occurredAt) : null;
    byDay(legacy ?? blockDay ?? oldDate,duration,!legacy);
  }
  const weeklyLeft = seconds(Math.max(0, weekly*60-used));
  let left = Math.max(0, Math.min(weeklyLeft, seconds(immediate*60-planned)));
  const tasks = [];
  const history = [...progress.values()].map(b => ({...b, done:seconds(b.done),
    completed:seconds(b.done) >= (b.conflictingTargets?.[0] ?? b.target)}));
  const result = {date, tasks, history, weeklyLeft, used:seconds(used), planned:seconds(planned),
    total:seconds(total),unassigned:seconds(unassigned),estimated};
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
