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
  function byInterval(error,start,end) {
    const first=dateOf(start), last=dateOf(end-1);
    if (last<monday || first>date) {
      if (dateOf(end-1+error)>=monday && dateOf(start-error)<=date) estimated=true;
      return;
    }
    if (first<monday) start=civilStart(monday);
    if (last>date) end=civilStart(new Date(Date.parse(date)+86400000).toISOString().slice(0,10));
    used+=(end-start)/1000;
    if (dateOf(start-error)<monday || dateOf(end-1+error)>date) estimated=true;
  }
  // A duração e o progresso continuam com a união original. Para a semana,
  // só comparar referências que cobrem exatamente o mesmo trecho.
  function assignWeek(intervals) {
    const active=new Set();
    const edges=intervals.flatMap(i=>[i.start,i.end]).sort((a,b)=>a-b);
    let index=0, start=edges[0];
    for (const end of edges) {
      if (start===end) continue;
      while (intervals[index]?.start===start) active.add(intervals[index++]);
      let error=Infinity;
      const dates=new Set();
      for (const i of active) {
        if (i.end<=start) { active.delete(i); continue; }
        const e=i.event;
        if (Number.isFinite(e.clockErrorMs)) error=Math.min(error,e.clockErrorMs);
        else if (e.clockErrorMs===undefined) dates.add(dateOf(e.occurredAt));
      }
      if (Number.isFinite(error)) byInterval(error,start,end);
      else if (active.size) byDay(dates.size===1 ? [...dates][0] : null,(end-start)/1000,true);
      start=end;
    }
  }
  const timed=[...attempts];
  for (const block of sessions.values()) {
    const residual=residualEvent(block);
    if (residual) timed.push(residual);
    else if (block.residual) {
      progressOf(block.sessionId,block.residual);
      unassigned+=block.residual;
    }
  }
  for (const [e,duration] of credited(timed,undefined,assignWeek)) {
    progressOf(e.sessionId,duration);
    // Dados sem segmentos dedutíveis não participam da união.
    if (e.attemptId && !e.legacy && Number.isFinite(Date.parse(e.occurredAt))) continue;
    const legacy=e.legacy?.original?.day;
    const recorded=e.clockErrorMs===undefined && Number.isFinite(Date.parse(e.occurredAt))
      ? dateOf(e.occurredAt) : null;
    byDay(legacy ?? recorded,duration,!legacy);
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
