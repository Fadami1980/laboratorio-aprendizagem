import {activeTime} from './tempo.mjs';

export const disciplineId='direito_constitucional', gameId='dc.lab.principios';
export const settings=Object.freeze({profileVersion:'dc.principios.v1',reviewHours:24,recent:10,retryEvery:3});
export const source=Object.freeze({
  id:'cf88.19881005', title:'Constituição da República Federativa do Brasil de 1988',
  version:'Texto promulgado em 05/10/1988 · Título I',
  url:'https://www.planalto.gov.br/ccivil_03/constituicao/constituicao.htm'
});
export const labels={
  'dc.fundamentos':'Fundamentos da República','dc.poderes':'Separação dos Poderes',
  'dc.objetivos':'Objetivos fundamentais','dc.internacional':'Relações internacionais'
};

// Revisões substantivas recebem um novo ID. Conservar a linha antiga com active=false.
function item(id,topic,bloom,article,statement,answer,why,active=true) {
  return Object.freeze({exerciseId:source.id+'.'+id,contentId:'dc.'+topic,bloom,article,
    statement,answer,why,source,active});
}
export const editions=Object.freeze([
  item('soberania','fundamentos','recordar','1º, I',
    'A soberania é um fundamento da República Federativa do Brasil.',true,
    'A soberania abre a lista dos fundamentos da República.'),
  item('pluralismo','fundamentos','compreender','1º, V',
    'O pluralismo político integra a lista de objetivos fundamentais do art. 3º.',false,
    'O pluralismo político é fundamento da República. Os objetivos estão em outra lista, no art. 3º.'),
  item('trabalho','fundamentos','recordar','1º, IV',
    'O art. 1º menciona os valores sociais do trabalho, mas exclui a livre iniciativa.',false,
    'O inciso reúne os valores sociais do trabalho e da livre iniciativa.'),
  item('representacao','fundamentos','aplicar','1º, parágrafo único',
    'Uma turma afirma que o povo só exerce o poder por representantes eleitos. Essa explicação está completa.',false,
    'O povo também exerce o poder diretamente, nos termos da Constituição.'),
  item('dignidade','fundamentos','compreender','1º, III',
    'A dignidade da pessoa humana é fundamento da República, e não um dos Poderes da União.',true,
    'A dignidade da pessoa humana é um fundamento. A enumeração dos Poderes fica no art. 2º.'),
  item('uniao','poderes','recordar','2º',
    'Legislativo, Executivo e Judiciário são os Poderes da União.',true,
    'O art. 2º enumera esses três Poderes.'),
  item('harmonia','poderes','compreender','2º',
    'A independência entre os Poderes dispensa a harmonia entre eles.',false,
    'Independência e harmonia são exigidas conjuntamente.'),
  item('hierarquia','poderes','aplicar','2º',
    'Um organograma apresenta o Judiciário como subordinado ao Executivo da União. Ele respeita a independência dos Poderes.',false,
    'A subordinação indicada no organograma contradiz a independência entre os Poderes.'),
  item('dialogo','poderes','aplicar','2º',
    'Representantes dos três Poderes dialogam sem abrir mão da independência. O simples diálogo é compatível com a harmonia exigida pela Constituição.',true,
    'Dialogar sem subordinação é compatível com a independência e a harmonia.'),
  item('desenvolvimento','objetivos','recordar','3º, II',
    'Garantir o desenvolvimento nacional é um objetivo fundamental da República.',true,
    'O desenvolvimento nacional aparece expressamente entre os objetivos fundamentais.'),
  item('cidadania','objetivos','compreender','1º, II',
    'A cidadania está enumerada no art. 3º como objetivo fundamental.',false,
    'A cidadania figura entre os fundamentos do art. 1º, e não na lista de objetivos do art. 3º.'),
  item('regioes','objetivos','aplicar','3º, III',
    'Um programa voltado a reduzir desigualdades entre regiões brasileiras busca uma finalidade prevista no art. 3º.',true,
    'O inciso prevê reduzir as desigualdades sociais e regionais, além de erradicar a pobreza e a marginalização.'),
  item('idade','objetivos','aplicar','3º, IV',
    'Uma campanha contra o preconceito de idade promove uma finalidade expressamente prevista no art. 3º.',true,
    'Promover o bem de todos sem preconceitos inclui expressamente a idade.'),
  item('sociedade','objetivos','recordar','3º, I',
    'A construção de uma sociedade livre, justa e solidária é objetivo fundamental da República.',true,
    'O inciso associa liberdade, justiça e solidariedade na sociedade a construir.'),
  item('asilo','internacional','recordar','4º, X',
    'A concessão de asilo político é princípio das relações internacionais do Brasil.',true,
    'A concessão de asilo político consta expressamente da lista do art. 4º.'),
  item('igualdade','internacional','compreender','4º, V',
    'Nas relações internacionais, o art. 4º estabelece a superioridade dos Estados de maior território.',false,
    'O princípio é a igualdade entre os Estados, sem hierarquia territorial.'),
  item('conflito','internacional','aplicar','4º, VII',
    'O Brasil propõe negociar uma controvérsia internacional sem violência. A proposta exemplifica a solução pacífica dos conflitos.',true,
    'A negociação pacífica concretiza o princípio de solução pacífica dos conflitos.'),
  item('integracao','internacional','compreender','4º, parágrafo único',
    'A integração dos povos da América Latina buscada pela Constituição é exclusivamente econômica.',false,
    'O texto inclui integração econômica, política, social e cultural.')
]);
export const bank=editions.filter(i=>i.active);
const current=new Map(bank.map(i=>[i.exerciseId,i]));
export function evaluate(i,response) {
  if(current.get(i.exerciseId)!==i) throw Error('Edição indisponível para treino.');
  if(typeof response!=='boolean') throw Error('Escolha Certo ou Errado.');
  const correct=response===i.answer;
  return {evidence:{exerciseId:i.exerciseId,contentId:i.contentId,skillId:i.contentId+'.'+i.bloom,
    bloom:i.bloom,rubricVersion:1,result:correct?'correct':'incorrect',score:Number(correct),maxScore:1},
    feedback:'Gabarito — '+(i.answer?'Certo':'Errado')+'. '+i.why+' CF/88, art. '+i.article+' · '+i.source.version+'.'};
}

function measure(rows) {
  return {count:rows.length,correct:rows.filter(e=>e.result==='correct').length,partial:0};
}
const interval=settings.reviewHours*3600000;
export function summarizeProgress(history,now=new Date()) {
  const events=history.filter(e=>e.gameId===gameId&&e.disciplineId===disciplineId&&e.rubricVersion===1&&
    current.has(e.exerciseId)&&current.get(e.exerciseId).contentId===e.contentId&&
    ['correct','incorrect'].includes(e.result))
    .sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.attemptId.localeCompare(b.attemptId));
  const topics=Object.keys(labels).map(contentId=>{
    const rows=events.filter(e=>e.contentId===contentId);
    const last=new Map(),retention=[];
    for(const e of rows) {
      const prior=last.get(e.exerciseId);
      const at=Date.parse(e.occurredAt);
      if(prior?.state==='acquired'&&at-prior.at>=interval&&e.helpUsed===false) retention.push(e);
      last.set(e.exerciseId,{at,state:e.result==='correct'&&e.helpUsed===false?'acquired':'retry'});
    }
    const items=bank.filter(i=>i.contentId===contentId).map(item=>{
      const {at,state}=last.get(item.exerciseId)??{at:-Infinity,state:'new'};
      return {item,at,state:state==='acquired'&&now-at>=interval?'due':state};
    });
    const count=state=>items.filter(i=>i.state===state).length;
    const byBloom=level=>measure(rows.filter(e=>e.bloom===level));
    return {contentId,items,accumulated:measure(rows),recent:measure(rows.slice(-settings.recent)),
      recall:byBloom('recordar'),concept:byBloom('compreender'),application:byBloom('aplicar'),
      autonomous:measure(rows.filter(e=>e.helpUsed===false)),assisted:rows.filter(e=>e.helpUsed===true).length,
      retention:measure(retention),acquired:count('acquired')+count('due'),
      due:count('due'),retry:count('retry'),errors:{}};
  });
  const timed=events.filter(e=>Number.isFinite(e.activeSeconds));
  return {topics,last:events.at(-1)?.exerciseId,activeSeconds:timed.length?activeTime(timed):null,
    uncertain:timed.some(e=>e.clockErrorMs==null)};
}
export function selectExercise(summary,target=null) {
  const topics=summary.topics.filter(t=>!target||t.contentId===target);
  const turn=1+topics.reduce((sum,t)=>sum+t.accumulated.count,0);
  const rank=turn%settings.retryEvery===0?{retry:0,due:1,new:2,acquired:3}:{new:0,due:1,retry:1,acquired:1};
  return topics.flatMap(t=>t.items).sort((a,b)=>Number(a.item.exerciseId===summary.last)-Number(b.item.exerciseId===summary.last)
    ||rank[a.state]-rank[b.state]||a.at-b.at)[0]?.item;
}
export function recommend(summary,providers) {
  return summary.topics.flatMap(t=>{
    const game=providers.find(g=>g.evaluationProfile===settings.profileVersion &&
      g.gameId===gameId&&g.state==='ativo'&&g.disciplineId===disciplineId
      &&g.contentIds.includes(t.contentId)&&g.capabilities.includes('directed'));
    if(!game||t.items.every(i=>i.state==='acquired')) return [];
    const sampleSize=t.accumulated.count;
    return [{disciplineId,contentId:t.contentId,profileVersion:settings.profileVersion,
      type:t.retry?'relearning':t.due?'review':'acquisition',sampleSize,confidence:sampleSize?'low':'unknown',
      reason:t.retry?'Retomar itens sem acerto autônomo confirmado.':t.due?'Revisar após 24 h.':
        sampleSize?'Praticar itens inéditos.':'Coletar as primeiras evidências.',
      urgency:(t.retry+t.due)/t.items.length,minutesMin:1,minutesSuggested:game.estimatedMinutes,
      minutesMax:game.estimatedMinutes,gameIds:[gameId]}];
  });
}
