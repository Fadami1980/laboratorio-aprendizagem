import {activeTime} from './tempo.mjs';

export const gameId='da.lab.atos', disciplineId='direito_administrativo';
export const settings=Object.freeze({profileVersion:'da.atos.v1',reviewHours:24,recent:10,retryEvery:3});
export const labels={
  'da.margem':'Margem de decisão','da.alcance':'Destinatários',
  'da.formacao':'Formação da vontade','da.combinacao':'Critérios combinados'
};
export const axes={
  margem:{title:labels['da.margem'],options:['Vinculado','Discricionário'],
    hint:'A norma impõe uma única solução ou permite escolher entre alternativas legais?'},
  alcance:{title:labels['da.alcance'],options:['Geral','Individual'],
    hint:'O ato se dirige a uma classe aberta ou a pessoas determinadas?'},
  formacao:{title:labels['da.formacao'],options:['Simples','Complexo','Composto'],
    hint:'Distinga uma vontade, vontades que formam um só ato e ato principal com controle acessório.'}
};
const source=Object.freeze({id:'da.d1',version:'1.0',title:'Síntese didática de classificações doutrinárias',
  reference:'docs/administrativo-experimental.md'});
const law='Lei 9.784/1999, art. 53 · redação original';
function exercise(code,bloom,statement,key,why,norm=null) {
  const criteria=Object.keys(key);
  return Object.freeze({exerciseId:source.id+'.'+code,source,norm,bloom,statement,
    contentId:'da.'+(criteria.length>1?'combinacao':criteria[0]),
    criteria:Object.freeze(criteria),key:Object.freeze(key),why,active:true});
}
export const editions=Object.freeze([
  exercise('unica','compreender','Atendidos os pressupostos, a norma impõe uma única decisão à autoridade.',
    {margem:'Vinculado'},'Não há juízo de conveniência na escolha do resultado.'),
  exercise('escolha','compreender','A lei admite duas soluções válidas e deixa à autoridade a escolha motivada pela conveniência pública.',
    {margem:'Discricionário'},'Há liberdade de escolha dentro dos limites legais, sem autorização para arbitrariedade.'),
  exercise('certificado','aplicar','Em um programa fictício, o regulamento obriga a emitir o certificado assim que se cumprem os requisitos. Todos foram comprovados.',
    {margem:'Vinculado'},'A norma do caso já determina a emissão.'),
  exercise('revogacao','aplicar','Na Administração federal, um ato válido e revogável é revogado por conveniência, respeitados os direitos adquiridos. Classifique a decisão de revogar.',
    {margem:'Discricionário'},'O art. 53 admite revogação por conveniência ou oportunidade. A classificação quanto à margem é doutrinária.',law),
  exercise('aberto','compreender','O comando abstrato alcança uma classe indeterminada de destinatários presentes e futuros.',
    {alcance:'Geral'},'A classe é aberta e os destinatários não são individualizados.'),
  exercise('plural','compreender','Uma única decisão concede vantagens concretas a três pessoas identificadas nominalmente.',
    {alcance:'Individual'},'A pluralidade de pessoas determinadas não torna a decisão geral.'),
  exercise('visitantes','aplicar','Uma portaria estabelece regras abstratas para todas as pessoas que venham a visitar um museu público.',
    {alcance:'Geral'},'As regras valem para qualquer visitante que se enquadre na situação.'),
  exercise('bolsa','aplicar','A comissão concede uma bolsa específica à pessoa identificada no processo.',
    {alcance:'Individual'},'O benefício tem destinatário determinado.'),
  exercise('orgao','compreender','Um único órgão manifesta sua vontade, sem depender da manifestação de outro órgão.',
    {formacao:'Simples'},'A decisão provém de uma única vontade orgânica.'),
  exercise('fusao','compreender','Duas vontades de órgãos distintos se fundem para formar um único ato. Nenhuma é mero controle da outra.',
    {formacao:'Complexo'},'As duas manifestações integram a formação do mesmo ato.'),
  exercise('controle','compreender','Há um ato principal já formado e outro ato, acessório e autônomo, de controle necessário à eficácia do primeiro.',
    {formacao:'Composto'},'Na convenção adotada, a aprovação acessória não se funde com a decisão principal.'),
  exercise('conselho','aplicar','Um conselho decide por maioria. Só a vontade colegiada produz a decisão, sem aprovação externa.',
    {formacao:'Simples'},'Vários votos internos formam a vontade de um só órgão.'),
  exercise('conjunta','aplicar','Em regime fictício, dois órgãos devem unir suas vontades para constituir uma única decisão de criação de um parque. Não há ato principal nem acessório.',
    {formacao:'Complexo'},'Os órgãos participam da constituição de uma decisão única.'),
  exercise('visto','aplicar','Em um procedimento fictício, a direção já decidiu. Um segundo órgão pratica um visto autônomo, apenas para liberar a eficácia da decisão.',
    {formacao:'Composto'},'O visto é ato acessório de controle na convenção deste jogo.'),
  exercise('auxilio','aplicar','A lei fictícia obriga a conceder o auxílio ao requerente identificado que comprove os requisitos. A comprovação ocorreu.',
    {margem:'Vinculado',alcance:'Individual'},'O resultado é obrigatório e o requerente está determinado.'),
  exercise('horario','aplicar','Uma autoridade escolhe por conveniência entre horários legalmente permitidos e fixa regra abstrata para todos os futuros usuários de uma praça.',
    {margem:'Discricionário',alcance:'Geral'},'Há escolha entre alternativas válidas e os usuários formam uma classe aberta.'),
  exercise('licenca','aplicar','Em regime fictício, dois órgãos fundem suas vontades em uma decisão única, sem controle acessório, concedendo licença à empresa identificada no pedido.',
    {alcance:'Individual',formacao:'Complexo'},'A empresa é determinada e ambas as vontades constituem o ato.'),
  exercise('tarifa','aplicar','Uma agência colegiada, sem participação de outro órgão, deve aplicar exatamente o reajuste imposto por lei. Classifique a decisão quanto à margem e à formação.',
    {margem:'Vinculado',formacao:'Simples'},'O índice é obrigatório e a decisão exprime uma única vontade colegiada.')
]);
export const bank=Object.freeze(editions.filter(i=>i.active));
const current=new Map(bank.map(i=>[i.exerciseId,i]));
export function evaluate(item,answers) {
  if(current.get(item.exerciseId)!==item) throw Error('Edição indisponível.');
  const maxScore=item.criteria.length;
  if(!answers||Object.keys(answers).length!==maxScore||
     !item.criteria.every(k=>Object.hasOwn(answers,k)&&axes[k].options.includes(answers[k])))
    throw Error('Selecione uma classe em cada critério.');
  const missed=item.criteria.filter(k=>answers[k]!==item.key[k]);
  const score=maxScore-missed.length;
  const result=score===maxScore?'correct':score?'partial':'incorrect';
  const key=item.criteria.map(k=>axes[k].title+' — '+item.key[k]).join(' · ');
  return {evidence:{exerciseId:item.exerciseId,contentId:item.contentId,skillId:item.contentId+'.classificar',
    bloom:item.bloom,rubricVersion:1,score,maxScore,result,errorTags:missed.map(k=>'da.'+k)},
    feedback:[key+'.',item.why,item.norm,'Convenção doutrinária DA v'+item.source.version+'.'].filter(Boolean).join(' ')};
}

function measure(rows) {
  return {count:rows.length,correct:rows.filter(e=>e.result==='correct').length,
    partial:rows.filter(e=>e.result==='partial').length};
}
export function summarizeProgress(history,now=new Date(),catalog=editions) {
  const active=new Map(catalog.filter(i=>i.active).map(i=>[i.exerciseId,i]));
  const rows=history.filter(e=>e.gameId===gameId&&e.disciplineId===disciplineId&&e.rubricVersion===1&&
    active.has(e.exerciseId)&&active.get(e.exerciseId).contentId===e.contentId&&
    ['correct','partial','incorrect'].includes(e.result))
    .sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.attemptId.localeCompare(b.attemptId));
  const interval=settings.reviewHours*3600000;
  const topics=Object.keys(labels).map(contentId=>{
    const events=rows.filter(e=>e.contentId===contentId), latest=new Map(), delayed=[], errors={};
    for(const e of events) {
      const at=Date.parse(e.occurredAt), prior=latest.get(e.exerciseId);
      if(prior?.state==='acquired'&&at-prior.at>=interval&&e.helpUsed===false) delayed.push(e);
      latest.set(e.exerciseId,{at,state:e.result==='correct'&&e.helpUsed===false?'acquired':'retry'});
      for(const tag of e.errorTags??[]) errors[tag]=(errors[tag]??0)+1;
    }
    const items=[...active.values()].filter(i=>i.contentId===contentId).map(item=>{
      const {at,state}=latest.get(item.exerciseId)??{at:-Infinity,state:'new'};
      return {item,at,state:state==='acquired'&&now-at>=interval?'due':state};
    });
    const count=state=>items.filter(i=>i.state===state).length;
    return {contentId,items,errors,accumulated:measure(events),recent:measure(events.slice(-settings.recent)),
      concept:measure(events.filter(e=>e.bloom==='compreender')),application:measure(events.filter(e=>e.bloom==='aplicar')),
      assisted:events.filter(e=>e.helpUsed===true).length,autonomous:measure(events.filter(e=>e.helpUsed===false)),
      retention:measure(delayed),acquired:count('acquired')+count('due'),due:count('due'),retry:count('retry')};
  });
  const timed=rows.filter(e=>Number.isFinite(e.activeSeconds));
  return {topics,last:rows.at(-1)?.exerciseId,activeSeconds:timed.length?activeTime(timed):null,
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
      reason:t.retry?'Retomar classificações sem acerto integral autônomo.':t.due?'Revisar após 24 h.':
        sampleSize?'Comparar novos exemplos.':'Obter as primeiras evidências.',
      urgency:(t.retry+t.due)/t.items.length,minutesMin:1,minutesSuggested:game.estimatedMinutes,
      minutesMax:game.estimatedMinutes,gameIds:[gameId]}];
  });
}
