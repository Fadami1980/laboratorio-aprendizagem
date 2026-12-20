import {activeTime} from './tempo.mjs';

export const disciplineId='raciocinio_logico', gameId='rl.lab.proposicoes';
export const labels={'rl.proposicao':'Reconhecimento','rl.valor':'Valores lógicos','rl.composta':'Construção e operadores'};
export const settings=Object.freeze({profileVersion:'rl.proposicoes.v1',reviewHours:24,recent:10,retryEvery:3});
export const rules={
  '¬':'A negação inverte o valor.',
  '∧':'A conjunção exige duas verdades.',
  '∨':'O ou inclusivo exige ao menos uma verdade.',
  '→':'A condicional só é falsa quando o antecedente é verdadeiro e o consequente é falso.',
  '↔':'A bicondicional é verdadeira quando os dois valores coincidem.'
};
const operations={'¬':p=>!p,'∧':(p,q)=>p&&q,'∨':(p,q)=>p||q,'→':(p,q)=>!p||q,'↔':(p,q)=>p===q};
export function value(form,p,q) {
  if(typeof p!=='boolean'||typeof form!=='string') throw Error('Expressão inválida');
  if(form==='¬P') return !p;
  if(!/^P[∧∨→↔]Q$/u.test(form)||typeof q!=='boolean') throw Error('Use ¬P ou P, operador binário e Q, nessa ordem.');
  return operations[form[1]](p,q);
}
const simple=(id,kind,prompt,answer,why)=>({exerciseId:'rl.'+id,contentId:'rl.'+kind,
  bloom:'compreender',prompt,answer,why});
const compound=(id,p,q,phrase,op)=>({exerciseId:'rl.'+id,contentId:'rl.composta',
  bloom:'aplicar',p,q,prompt:phrase,form:op==='¬'?'¬P':'P'+op+'Q',why:rules[op]});
export const bank=[
  simple('par','proposicao','“7 é par.”',true,'Mesmo falsa, a declaração tem valor lógico.'),
  simple('ordem','proposicao','“Feche a janela!”',false,'Uma ordem não afirma um fato.'),
  simple('pergunta','proposicao','“Quanto é 2 + 3?”',false,'A pergunta solicita informação.'),
  simple('aberta','proposicao','“x > 2”, com x livre nos inteiros.',false,'Falta atribuir ou quantificar x.'),
  simple('primo','valor','11 é primo.',true,'Os únicos divisores positivos de 11 são 1 e 11.'),
  simple('dobro','valor','O dobro de 6 é 10.',false,'O dobro de 6 é 12.'),
  simple('zero','valor','Zero é par.',true,'Zero é duas vezes zero.'),
  simple('quadrado','valor','O quadrado de 3 é 6.',false,'3 × 3 = 9.'),
  compound('neg',true,false,'Não P','¬'),
  compound('ambas',true,false,'P e Q','∧'),
  compound('alguma',true,true,'P ou Q (inclusive)','∨'),
  compound('se',true,false,'Se P, então Q','→'),
  compound('equiv',false,false,'P se e somente se Q','↔'),
  compound('antecedente',false,true,'Se P, então Q','→'),
  compound('nenhuma',false,false,'P ou Q (inclusive)','∨'),
  compound('diferentes',false,true,'P se e somente se Q','↔')
];

export function evaluate(item,response) {
  if(typeof response?.answer!=='boolean') throw Error('Escolha uma resposta.');
  const build=!!item.form, errorTags=[];
  let score=0;
  const maxScore=build?2:1;
  if(build) {
    value(response.form,item.p,item.q);
    if(response.form===item.form) {
      score++;
      if(response.answer===value(item.form,item.p,item.q)) score++;
      else errorTags.push('valor');
    } else errorTags.push('estrutura');
  } else if(response.answer===item.answer) score++;
  else errorTags.push(item.contentId==='rl.valor'?'valor':'reconhecimento');
  const result=score===maxScore?'correct':score?'partial':'incorrect';
  const key=build?item.form+' = '+(value(item.form,item.p,item.q)?'V':'F'):
    item.contentId==='rl.valor'?(item.answer?'Verdadeiro':'Falso'):(item.answer?'É proposição':'Não é proposição');
  return {evidence:{exerciseId:item.exerciseId,contentId:item.contentId,bloom:item.bloom,
    skillId:build?'rl.construir':item.contentId,result,score,maxScore,errorTags,rubricVersion:1},
    feedback:key+'. '+item.why+(errorTags.includes('estrutura')?' O valor só recebe crédito com a estrutura solicitada.':'')};
}
const measure=rows=>({count:rows.length,correct:rows.filter(e=>e.result==='correct').length,
  partial:rows.filter(e=>e.result==='partial').length});
const ids=new Map(bank.map(i=>[i.exerciseId,i]));
export function summarizeProgress(history,now=new Date(),scope=gameId) {
  const events=history.filter(e=>e.disciplineId===disciplineId&&e.gameId===scope&&e.rubricVersion===1&&
    ids.get(e.exerciseId)?.contentId===e.contentId&&['correct','partial','incorrect'].includes(e.result))
    .sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.attemptId.localeCompare(b.attemptId));
  const topics=Object.keys(labels).map(contentId=>{
    const rows=events.filter(e=>e.contentId===contentId);
    const last=new Map(rows.map(e=>[e.exerciseId,e]));
    const items=bank.filter(i=>i.contentId===contentId).map(item=>{
      const e=last.get(item.exerciseId), at=e?Date.parse(e.occurredAt):-Infinity;
      const state=!e?'new':e.result!=='correct'||e.helpUsed!==false?'retry':
        now-at>=settings.reviewHours*3600000?'due':'recent';
      return {item,state,at};
    });
    const errors={};
    for(const e of rows) for(const tag of e.errorTags??[]) errors[tag]=(errors[tag]??0)+1;
    return {contentId,items,errors,accumulated:measure(rows),recent:measure(rows.slice(-settings.recent)),
      application:measure(rows.filter(e=>e.bloom==='aplicar')),concept:measure(rows.filter(e=>e.bloom==='compreender')),
      autonomous:measure(rows.filter(e=>e.helpUsed===false)),assisted:rows.filter(e=>e.helpUsed===true).length,
      retry:items.filter(i=>i.state==='retry').length,due:items.filter(i=>i.state==='due').length};
  });
  const timed=events.filter(e=>Number.isFinite(e.activeSeconds));
  return {gameId:scope,topics,last:events.at(-1)?.exerciseId,activeSeconds:timed.length?activeTime(timed):null,
    uncertain:timed.some(e=>e.clockErrorMs==null)};
}
export function selectExercise(summary,target=null) {
  const topics=summary.topics.filter(t=>!target||t.contentId===target);
  const count=topics.reduce((n,t)=>n+t.accumulated.count,0);
  const recover=(count+1)%settings.retryEvery===0;
  const rank=recover?{retry:0,due:1,new:2,recent:3}:{new:0,due:1,retry:1,recent:1};
  return topics.flatMap(t=>t.items).sort((a,b)=>Number(a.item.exerciseId===summary.last)-Number(b.item.exerciseId===summary.last)
    || rank[a.state]-rank[b.state] || a.at-b.at)[0]?.item;
}
export function recommend(summary,providers) {
  return summary.topics.flatMap(t=>{
    const games=providers.filter(g=>g.gameId===summary.gameId&&g.evaluationProfile===settings.profileVersion&&
      g.disciplineId===disciplineId&&g.state==='ativo'&&
      g.contentIds.includes(t.contentId)&&g.capabilities.includes('directed'));
    if(!games.length||t.items.every(i=>i.state==='recent')) return [];
    const minutes=Math.min(...games.map(g=>g.estimatedMinutes)), sampleSize=t.accumulated.count;
    return [{disciplineId,contentId:t.contentId,profileVersion:settings.profileVersion,
      type:t.retry?'relearning':t.due?'review':'acquisition',
      reason:t.retry?'Retomar '+t.retry+' item(ns) sem acerto autônomo confirmado.':
        t.due?'Revisar '+t.due+' item(ns) após 24 h.':sampleSize?'Explorar novos exemplos.':'Obter as primeiras evidências.',
      confidence:sampleSize?'low':'unknown',sampleSize,urgency:(t.retry+t.due)/t.items.length,
      minutesMin:1,minutesSuggested:minutes,minutesMax:minutes,gameIds:games.map(g=>g.gameId)}];
  });
}
