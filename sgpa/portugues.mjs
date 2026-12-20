import {activeTime} from './tempo.mjs';

export const gameId='port.fon.divisao_silabica';
export const profileVersion='port.segmentacao.v1';
export const hiato='port.fon.hiato', ditongo='port.fon.ditongo';
export const labels={[hiato]:'Hiato',[ditongo]:'Ditongo'};
// Parâmetros experimentais de prática. Sem inferência de domínio ou fluência.
// Seleção experimental: dois exemplos novos por rodada de três enquanto
// houver inéditos. Depois, alternar pelos menos recentes independentemente
// do resultado. A terceira posição prioriza o erro mais antigo.
export const settings=Object.freeze({profileVersion,reviewDays:1,recent:10,retryEvery:3});
const day=86400000;

// IDs explícitos e permanentes. O par destacado é o único alvo diagnóstico.
const examples=[
  ['port.fon.hiato.001',hiato,'sa-í-da','aí'],
  ['port.fon.ditongo.001',ditongo,'cai-xa','ai'],
  ['port.fon.hiato.002',hiato,'sa-ú-de','aú'],
  ['port.fon.ditongo.002',ditongo,'noi-te','oi'],
  ['port.fon.hiato.003',hiato,'po-e-ta','oe'],
  ['port.fon.ditongo.003',ditongo,'pau-sa','au'],
  ['port.fon.hiato.004',hiato,'ba-ú','aú'],
  ['port.fon.ditongo.004',ditongo,'lei-te','ei']
];
export const bank=examples.flatMap(([id,contentId,answer,pair])=>{
  const word=answer.replaceAll('-','');
  const cuts=answer.split('-').slice(0,-1).map((_,i,parts)=>parts.slice(0,i+1).join('').length);
  const base={word,answer,contentId,pair,cuts,focus:word.indexOf(pair)+1};
  return [{...base,exerciseId:id,bloom:'aplicar'},
    {...base,exerciseId:id+'.regra',bloom:'compreender'}];
});

export function evaluate(item,response) {
  const {contentId,exerciseId,bloom,word,cuts,focus,pair,answer}=item;
  const application=bloom==='aplicar';
  const errorTags=[];
  let score, maxScore;
  if (application) {
    if (!Array.isArray(response) || response.some(i=>!Number.isInteger(i)||i<1||i>=word.length))
      throw Error('Posição inválida');
    // Rubrica v1: interseção / união. Cortes extras também contam.
    score=cuts.filter(i=>response.includes(i)).length;
    maxScore=new Set([...cuts,...response]).size;
    if (response.includes(focus)!==cuts.includes(focus))
      errorTags.push(contentId===hiato?'hiato_nao_separado':'ditongo_separado');
  } else {
    if (!Object.hasOwn(labels,response)) throw Error('Escolha uma regra');
    score=Number(response===contentId);
    maxScore=1;
    if (!score) errorTags.push('classificacao_incorreta');
  }
  const result=score===maxScore?'correct':score?'partial':'incorrect';
  const feedback=answer+' · '+labels[contentId]+'. Em “'+word+'”, as letras de “'+pair+'” '+
    (contentId===hiato?'ficam em sílabas diferentes.':'ficam juntas na mesma sílaba.');
  return {feedback,evidence:{exerciseId,contentId,bloom,result,score,maxScore,errorTags,
    skillId:application?'aplicar.segmentacao':'identificar.encontro',rubricVersion:1}};
}

const byId=new Map(bank.map(item=>[item.exerciseId,item]));
function measures(events) {
  return {count:events.length,correct:events.filter(e=>e.result==='correct').length,
    partial:events.filter(e=>e.result==='partial').length};
}
export function summarizeProgress(history,now=new Date(),config=settings) {
  const attempts=history.filter(e=>e.gameId===(config.gameId??gameId) && e.disciplineId==='portugues' &&
    byId.get(e.exerciseId)?.contentId===e.contentId && e.rubricVersion===1 &&
    ['correct','partial','incorrect'].includes(e.result))
    .sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.attemptId.localeCompare(b.attemptId));
  const topics=Object.keys(labels).map(contentId=>{
    const rows=attempts.filter(e=>e.contentId===contentId);
    const latest=new Map(rows.map(e=>[e.exerciseId,e]));
    const items=bank.filter(i=>i.contentId===contentId).map(item=>{
      const last=latest.get(item.exerciseId);
      const at=last ? Date.parse(last.occurredAt) : null;
      const state=!last?'new':last.result!=='correct'||last.helpUsed?'retry':
        +now>=at+config.reviewDays*day?'review':'recent';
      return {item,at,state};
    });
    const errors={};
    for (const e of rows) for (const tag of e.errorTags??[]) errors[tag]=(errors[tag]??0)+1;
    return {contentId,items,errors,assisted:rows.filter(e=>e.helpUsed).length,accumulated:measures(rows),recent:measures(rows.slice(-config.recent)),
      application:measures(rows.filter(e=>e.bloom==='aplicar')),
      concept:measures(rows.filter(e=>e.bloom==='compreender')),
      due:items.filter(i=>i.state==='review').length,retry:items.filter(i=>i.state==='retry').length};
  });
  const timed=attempts.filter(e=>Number.isFinite(e.activeSeconds));
  return {gameId:config.gameId??gameId,profileVersion:config.profileVersion,retryEvery:config.retryEvery??settings.retryEvery,topics,activeSeconds:timed.length?activeTime(timed):null,
    uncertain:timed.some(e=>e.clockErrorMs==null),last:attempts.at(-1)?.exerciseId};
}

export function selectExercise(summary,contentId=null) {
  const topics=summary.topics.filter(t=>!contentId||t.contentId===contentId);
  const candidates=topics.flatMap(t=>t.items);
  const count=topics.reduce((n,t)=>n+t.accumulated.count,0);
  const recover=(count+1)%summary.retryEvery===0;
  const rank=recover?{retry:0,review:1,new:2,recent:3}:{new:0,review:1,retry:1,recent:1};
  return candidates.sort((a,b)=>Number(a.item.exerciseId===summary.last)-Number(b.item.exerciseId===summary.last)
    ||rank[a.state]-rank[b.state] || a.at-b.at)[0]?.item;
}

export function recommend(summary,providers) {
  return summary.topics.flatMap(t=>{
    const games=providers.filter(g=>g.gameId===summary.gameId && g.state==='ativo' &&
      g.evaluationProfile===profileVersion && g.disciplineId==='portugues' && g.contentIds.includes(t.contentId)
      && g.capabilities.includes('directed'));
    if (!games.length || t.items.every(i=>i.state==='recent')) return [];
    const minutes=Math.min(...games.map(g=>g.estimatedMinutes));
    const sampleSize=t.accumulated.count;
    return [{disciplineId:'portugues',contentId:t.contentId,profileVersion:summary.profileVersion,
      type:t.retry?'relearning':t.due?'review':'acquisition',
      reason:t.retry?'Retomar itens com erro, resposta parcial ou ajuda ('+t.retry+').':
        t.due?'Revisar após o intervalo experimental ('+t.due+').':
        sampleSize?'Experimentar itens ainda não vistos.':'Obter as primeiras evidências.',
      confidence:sampleSize?'low':'unknown',sampleSize,urgency:(t.retry+t.due)/t.items.length,
      minutesMin:1,minutesSuggested:minutes,minutesMax:minutes,gameIds:games.map(g=>g.gameId)}];
  });
}
