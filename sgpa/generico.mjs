import {activeTime} from './tempo.mjs';

function measure(rows) {
  return {count:rows.length,correct:rows.filter(e=>e.result==='correct').length,
    partial:rows.filter(e=>e.result==='partial').length};
}

// Perfil básico para itens objetivos com partes de mesmo peso.
export function genericProfile({disciplineId,gameId,labels,editions,reviewHours=24,retryEvery=3}) {
  const profileVersion='generico.v1';
  const bank=editions.filter(i=>i.active);
  const index=new Map(bank.map(i=>[i.exerciseId,i]));
  if(index.size!==bank.length||bank.some(i=>!labels[i.contentId]||!i.parts.length||
    i.parts.some(p=>!p.options.includes(p.key)||new Set(p.options).size!==p.options.length)))
    throw Error('Banco de exercícios inválido');
  function evaluate(item,answers) {
    const {exerciseId,contentId,bloom,parts}=item;
    if(index.get(exerciseId)!==item||!Array.isArray(answers)||answers.length!==parts.length||
      parts.some((p,k)=>!p.options.includes(answers[k]))) throw Error('Responda a todos os itens.');
    const score=parts.filter((p,k)=>answers[k]===p.key).length,maxScore=parts.length;
    const feedback=parts.map((p,k)=>(answers[k]===p.key?'✓ ':'✗ ')+p.key+' · '+p.why).join('\n');
    return {evidence:{exerciseId,contentId,bloom,rubricVersion:1,score,maxScore,
      result:score===maxScore?'correct':score?'partial':'incorrect'},feedback};
  }
  function summarizeProgress(history,now=new Date()) {
    const rows=history.filter(e=>e.disciplineId===disciplineId&&e.gameId===gameId&&e.rubricVersion===1&&
      index.has(e.exerciseId)&&index.get(e.exerciseId).contentId===e.contentId&&
      ['correct','incorrect','partial'].includes(e.result))
      .sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.attemptId.localeCompare(b.attemptId));
    const topics=Object.keys(labels).map(contentId=>{
      const events=rows.filter(e=>e.contentId===contentId);
      const latest=new Map(events.map(e=>[e.exerciseId,e]));
      const items=bank.filter(i=>i.contentId===contentId).map(item=>{
        const e=latest.get(item.exerciseId),at=e?Date.parse(e.occurredAt):-Infinity;
        const state=!e?'new':e.result!=='correct'||e.helpUsed!==false?'retry':
          now-at>=reviewHours*3600000?'due':'done';
        return {item,state,at};
      });
      return {contentId,items,errors:{},accumulated:measure(events),recent:measure(events.slice(-10)),
        application:measure(events.filter(e=>e.bloom==='aplicar')),
        concept:measure(events.filter(e=>e.bloom==='compreender')),
        autonomous:measure(events.filter(e=>e.helpUsed===false)),assisted:events.filter(e=>e.helpUsed===true).length,
        retry:items.filter(i=>i.state==='retry').length,due:items.filter(i=>i.state==='due').length};
    });
    const timed=rows.filter(e=>Number.isFinite(e.activeSeconds));
    return {topics,last:rows.at(-1)?.exerciseId,activeSeconds:timed.length?activeTime(timed):null,
      uncertain:timed.some(e=>e.clockErrorMs==null)};
  }
  function selectExercise(summary,target=null) {
    const topics=summary.topics.filter(t=>!target||target===t.contentId);
    const turn=topics.reduce((n,t)=>n+t.accumulated.count,1);
    const rank=turn%retryEvery===0?{retry:0,due:1,new:2,done:3}:{new:0,retry:1,due:1,done:1};
    const priority=i=>i.item.exerciseId===summary.last?4:rank[i.state];
    return topics.flatMap(t=>t.items).sort((a,b)=>priority(a)-priority(b)||a.at-b.at)[0]?.item;
  }
  function recommend(summary,providers) {
    return summary.topics.flatMap(t=>{
      const g=providers.find(p=>p.evaluationProfile===profileVersion &&
      p.gameId===gameId&&p.disciplineId===disciplineId&&p.state==='ativo'&&
        p.contentIds.includes(t.contentId)&&p.capabilities.includes('directed'));
      if(!g||t.items.every(i=>i.state==='done')) return [];
      const sampleSize=t.accumulated.count;
      return [{disciplineId,contentId:t.contentId,profileVersion,sampleSize,
        confidence:sampleSize?'low':'unknown',type:t.retry?'relearning':t.due?'review':'acquisition',
        reason:t.retry?'Retomar itens sem acerto integral autônomo.':t.due?'Revisar após '+reviewHours+' h.':'Explorar itens inéditos.',
        urgency:(t.retry+t.due)/t.items.length,minutesMin:1,minutesSuggested:g.estimatedMinutes,
        minutesMax:g.estimatedMinutes,gameIds:[gameId]}];
    });
  }
  return {kind:'genérico',profileVersion,disciplineId,gameId,labels,bank,evaluate,summarizeProgress,selectExercise,recommend};
}
