// Pares [início,fim) em centésimos UTC. O relógio monotônico mede duração.
// Um ponto de referência é mantido por questão, inclusive durante pausas.
export function activeClock(sample, localOrigin=performance.timeOrigin, saved=null) {
  const origin=sample?.origin ?? localOrigin;
  if (saved && !validSpans(saved)) throw Error('Tempo salvo inválido');
  const spans=saved ? [...saved.spansV1] : [];
  let ticks=saved ? Math.round(saved.activeSeconds*100) : 0;
  return {
    add(from,to) {
      const start=Math.max(spans.at(-1)??0,Math.round((origin+from)/10)), end=Math.round((origin+to)/10);
      if (end<=start) return;
      if (spans.at(-1)===start) spans[spans.length-1]=end;
      else spans.push(start,end);
      ticks+=end-start;
    },
    elapsed:()=>ticks/100,
    uncertainty:now=>sample && now-sample.at<=60000 && saved?.clockErrorMs!==null ?
      Math.max(saved?.clockErrorMs??0,Math.ceil(sample.rtt/2)+1) : null,
    evidence(now) {
      const clockErrorMs=this.uncertainty(now);
      return {spansV1:[...spans],clockErrorMs,activeSeconds:ticks/100,
        occurredAt:new Date(saved ? Math.max(origin+now,Date.parse(saved.occurredAt)) : origin+now).toISOString()};
    }
  };
}

export function validSpans(event) {
  const {spansV1:spans,activeSeconds,clockErrorMs}=event;
  if (!Number.isFinite(Date.parse(event.occurredAt)) || !Array.isArray(spans) || spans.length%2 || spans.length>4096 ||
      !(clockErrorMs===null || Number.isSafeInteger(clockErrorMs) && clockErrorMs>=0)) return false;
  let ticks=0;
  for(let i=0;i<spans.length;i+=2) {
    const start=spans[i], end=spans[i+1];
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) ||
        start<0 || end<=start || (i && start<spans[i-1]) ||
        end>Math.round(Date.parse(event.occurredAt)/10)+1) return false;
    ticks+=end-start;
  }
  return ticks/100===activeSeconds;
}

// Cada trecho recebe crédito uma vez, sem alterar o diário.
export function credited(events) {
  const seen=new Set(), intervals=[], totals=new Map();
  for (const event of events) {
    const {attemptId,activeSeconds,occurredAt,spansV1}=event;
    if (attemptId && seen.has(attemptId)) continue;
    if (attemptId) seen.add(attemptId);
    const end=Date.parse(occurredAt);
    if (!attemptId || event.legacy || !Number.isFinite(end) || !(activeSeconds>0)) {
      // Descrições antigas sem identidade podem repetir o mesmo objeto.
      totals.set(event,(totals.get(event)??0)+(activeSeconds??0)*1000);
      continue;
    }
    totals.set(event,0);
    if (spansV1!==undefined) {
      if (!validSpans(event)) throw Error('Intervalos inválidos');
      for (let i=0;i<spansV1.length;i+=2)
        intervals.push({event,start:spansV1[i]*10,end:spansV1[i+1]*10});
    } else {
      // Estimativa compatível para registros anteriores sem segmentos.
      intervals.push({event,start:end-activeSeconds*1000,end});
    }
  }
  intervals.sort((a,b)=>a.start-b.start || a.end-b.end ||
    (a.event.attemptId<b.event.attemptId ? -1 : 1));
  let until=-Infinity;
  for (const {event,start,end} of intervals) {
    totals.set(event,totals.get(event)+Math.max(0,end-Math.max(start,until)));
    until=Math.max(until,end);
  }
  return [...totals].map(([e,ms])=>[e,ms/1000]);
}

export function activeTime(events) {
  return credited(events).reduce((sum,[,duration])=>sum+duration,0);
}

// O campo opcional preserva os trechos da questão interrompida sem gerar
// uma tentativa artificial. Os blocos anteriores conservam o total escalar.
export function residualEvent(block) {
  if (block.residualV1===undefined) return null;
  const data=JSON.parse(block.residualV1);
  if (!validSpans(data) || data.activeSeconds!==block.residual)
    throw Error('Intervalo residual inválido');
  return {attemptId:'residual/'+block.sessionId,sessionId:block.sessionId,
    occurredAt:data.occurredAt,activeSeconds:data.activeSeconds,spansV1:data.spansV1,
    clockErrorMs:data.clockErrorMs,blockDay:block.date};
}
