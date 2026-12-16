// SGPA/1 registra duração e término. Atribuir cada trecho ao intervalo
// que começa primeiro, com desempate estável independente da ordem de chegada.
// O legado sem relógio confiável conserva a duração original.
export function credited(events) {
  const seen = new Set(), intervals = [], result = [];
  for (const event of events) {
    const {attemptId, activeSeconds, occurredAt} = event;
    if (attemptId && seen.has(attemptId)) continue;
    if (attemptId) seen.add(attemptId);
    const end = Date.parse(occurredAt);
    if (!attemptId || event.legacy || !Number.isFinite(end) || !(activeSeconds > 0)) {
      result.push([event, activeSeconds ?? 0]);
      continue;
    }
    intervals.push({event, start:end - activeSeconds * 1000, end});
  }
  intervals.sort((a,b) => a.start-b.start || a.end-b.end ||
    (a.event.attemptId < b.event.attemptId ? -1 : 1));
  let until = -Infinity;
  for (const {event,start,end} of intervals) {
    result.push([event, Math.max(0,end-Math.max(start,until))/1000]);
    until = Math.max(until,end);
  }
  return result;
}

export function activeTime(events) {
  return credited(events).reduce((sum,[,duration]) => sum+duration,0);
}
