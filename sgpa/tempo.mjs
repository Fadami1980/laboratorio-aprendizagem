// Pares [início,fim) em centésimos UTC. O relógio monotônico mede duração.
// Um ponto de referência é mantido por questão, inclusive durante pausas.
export function activeClock(sample, localOrigin=performance.timeOrigin, saved=null, restoredAt=0, confirmedUntil=-Infinity) {
  if (saved && !validSpans(saved)) throw Error('Tempo salvo inválido');
  // A última confirmação é o limite inferior da projeção, nunca tempo ativo.
  // Se o UTC recuou, só os deltas monotônicos posteriores serão creditados.
  const reference=sample?.origin ?? localOrigin;
  const confirmed=Math.max(confirmedUntil,saved ? Date.parse(saved.occurredAt) : -Infinity);
  const rollback=reference+restoredAt<confirmed;
  const origin=rollback ? confirmed-restoredAt : reference;
  const spans=saved ? [...saved.spansV1] : [];
  let ticks=saved ? Math.round(saved.activeSeconds*100) : 0;
  const savedLength=spans.length;
  return {
    recoveryOrigin:rollback ? origin : null,
    add(from,to) {
      const start=Math.max(spans.at(-1)??0,Math.round((origin+from)/10)), end=Math.round((origin+to)/10);
      if (end<=start) return;
      if (spans.length>savedLength && spans.at(-1)===start) spans[spans.length-1]=end;
      else spans.push(start,end);
      ticks+=end-start;
    },
    elapsed:()=>ticks/100,
    uncertainty:now=>!rollback && sample && now-sample.at<=60000 && saved?.clockErrorMs!==null ?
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
export function credited(events, onInterval, onSegments) {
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
  // O planejamento precisa comparar todas as referências antes do desempate por ID.
  onSegments?.(intervals);
  let until=-Infinity;
  for (const {event,start,end} of intervals) {
    // Expor ao planejamento apenas a parcela ainda não creditada.
    const from=Math.max(start,until);
    if (end>from) {
      totals.set(event,totals.get(event)+(end-from));
      onInterval?.(event,from,end);
    }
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

// Adaptador para questões de blocos planejados. O jogo identifica a questão
// e mede atividade. O núcleo mantém um único rascunho até registrar a resposta.
export function questionRecovery(context, report, closeVisible) {
  // A fronteira vem do diário, não do tempo de vida da página ou do jogo.
  // Só projetar trechos futuros. Nunca deslocar uma evidência já medida.
  let projected=null;
  function clock(core,saved) {
    const sample=core.clock?.();
    const reference=sample?.origin ?? performance.timeOrigin;
    const uncertain=projected!=null && reference<projected;
    const timer=activeClock(uncertain ? null : sample,uncertain ? projected : reference,
      saved,performance.now(),core.confirmedUntil?.());
    projected=timer.recoveryOrigin ?? (uncertain ? projected : null);
    return timer;
  }
  function restore(core,session) {
    const draft=core.draft(session.sessionId);
    return {exerciseId:draft?.exerciseId,helpUsed:draft?.helpUsed??false,
      timer:clock(core,draft?.timing)};
  }
  function resume() {
    const {core,timer}=context();
    const timing=timer.evidence(performance.now());
    if (!(core.confirmedUntil?.()>Date.parse(timing.occurredAt))) return timer;
    return clock(core,timing);
  }
  async function save(pausing=false) {
    const {core,session,planned,busy,answered,timer,exerciseId,helpUsed=false}=context();
    if (!planned || session?.state!=='ativa' || answered || (busy&&!pausing) || !timer?.elapsed()) return;
    await core.checkpoint(session.sessionId,{exerciseId,helpUsed,timing:timer.evidence(performance.now())});
  }
  const flush=()=>save().catch(error=>report('Tempo não confirmado. '+error.message));
  let visible=!document.hidden;
  document.addEventListener('visibilitychange',()=>{
    // O evento já chega com hidden=true. Fechar o trecho antes do checkpoint.
    if (visible && document.hidden) {
      closeVisible?.();
      flush();
    }
    visible=!document.hidden;
  });
  window.addEventListener('pagehide',flush);
  return {restore,resume,pause:()=>save(true),pulse:()=>{if(!document.hidden) flush();}};
}
