import {activeTime} from './tempo.mjs';

export const gameId='info.lab.associacao', disciplineId='informatica';
export const settings=Object.freeze({profileVersion:'info.seg.v1',reviewHours:24,recent:10,retryEvery:3});
export const labels={'info.pilares':'Propriedades da informação','info.acesso':'Identidade e acesso',
  'info.ameacas':'Ameaças e manipulação','info.protecao':'Medidas de proteção'};
const source=Object.freeze({id:'info.s1',version:'1.0',title:'Síntese didática de segurança da informação',
  reference:'docs/informatica-experimental.md'});
// O fundamento de cada termo é usado na devolutiva de cada par.
export const terms={
  sigilo:['Confidencialidade','Restringe a divulgação a quem tem permissão.'],
  integridade:['Integridade','Protege contra alteração ou destruição indevida.'],
  disponibilidade:['Disponibilidade','Assegura acesso e uso oportunos e confiáveis.'],
  identidade:['Autenticação','Verifica a identidade alegada.'],
  permissao:['Autorização','Determina quais ações são permitidas.'],
  fatores:['Autenticação multifator','Exige fatores de categorias distintas, como conhecimento e posse.'],
  fraude:['Phishing','Usa uma comunicação enganosa que se passa por fonte confiável. É uma forma de engenharia social.'],
  manipulacao:['Engenharia social','É a categoria ampla de manipulação de pessoas para induzir ações ou revelações.'],
  virus:['Vírus','Replica-se infectando um hospedeiro, como um arquivo executável.'],
  verme:['Worm','Propaga cópias de forma autônoma pela rede, sem precisar infectar um arquivo hospedeiro.'],
  disfarce:['Cavalo de Troia (trojan)','Apresenta-se como programa legítimo e oculta uma função maliciosa.'],
  resgate:['Ransomware','Restringe o acesso a dados ou sistemas e exige resgate.'],
  copia:['Backup','Mantém cópias para permitir restauração após perda ou dano.'],
  cifra:['Criptografia (cifragem)','Transforma dados em texto cifrado para ocultar seu conteúdo sem a chave adequada.']
};

function item(id,topic,level,entries) {
  const pairs=entries.map(([term,clue],index)=>Object.freeze({id:'p'+(index+1),term,clue}));
  return Object.freeze({exerciseId:source.id+'.'+id,contentId:'info.'+topic,source,active:true,
    bloom:level,statement:level==='aplicar'?'Associe cada situação ao conceito destacado pelo caso.':
      'Associe cada descrição ao conceito correspondente.',pairs:Object.freeze(pairs)});
}
const concept='compreender',apply='aplicar';
export const editions=Object.freeze([
  item('base','pilares',concept,[
    ['sigilo','Impedir a divulgação não autorizada.'],['integridade','Evitar alterações indevidas.'],
    ['disponibilidade','Garantir acesso no momento necessário.']]),
  item('arquivo','pilares',apply,[
    ['integridade','O valor de um registro foi adulterado. Qual propriedade foi violada pela alteração?'],
    ['disponibilidade','Uma pane deixou um catálogo inacessível durante o expediente.'],
    ['sigilo','Um relatório reservado foi lido por alguém sem permissão.']]),
  item('servico','pilares',apply,[
    ['disponibilidade','Servidores redundantes mantêm a consulta funcionando durante uma falha.'],
    ['sigilo','A tela oculta campos privados de visitantes. Qual propriedade é protegida?'],
    ['integridade','A equipe verifica se os registros sofreram modificações indevidas.']]),
  item('entrada','acesso',concept,[
    ['permissao','Decisão sobre quais operações um usuário pode executar.'],
    ['fatores','Modalidade de autenticação que combina categorias distintas de evidência.'],
    ['identidade','Nome geral do processo de verificar a identidade alegada.']]),
  item('portal','acesso',apply,[
    ['identidade','O portal verifica uma senha para confirmar quem está entrando.'],
    ['permissao','Após a entrada, o sistema permite consultar, mas proíbe excluir.'],
    ['fatores','Senha e chave física de segurança são exigidas juntas. Qual a modalidade específica?']]),
  item('equipe','acesso',apply,[
    ['fatores','A entrada exige posse de cartão e um PIN. Identifique a modalidade específica.'],
    ['identidade','O sistema confere uma impressão digital para verificar a identidade declarada.'],
    ['permissao','O sistema verifica se o perfil já identificado pode aprovar uma despesa.']]),
  item('propagacao','ameacas',concept,[
    ['virus','Código que se replica infectando outros arquivos hospedeiros.'],
    ['verme','Programa que se replica sozinho pela rede sem arquivo hospedeiro.'],
    ['disfarce','Programa que finge ter uma finalidade legítima para ocultar ação maliciosa.']]),
  item('mensagens','ameacas',concept,[
    ['manipulacao','Categoria ampla de técnicas de manipulação humana que inclui phishing.'],
    ['fraude','Nome específico da fraude em que uma mensagem imita uma instituição para obter dados.'],
    ['resgate','Código que bloqueia o acesso aos dados e exige pagamento para liberá-los.']]),
  item('incidente','ameacas',apply,[
    ['resgate','Uma tela exige pagamento após o bloqueio malicioso dos arquivos.'],
    ['virus','Um código se copia para outros executáveis quando o arquivo infectado é executado.'],
    ['verme','Um programa autônomo se copia entre computadores da rede sem se anexar a arquivos.']]),
  item('isca','ameacas',apply,[
    ['fraude','Um e-mail imita o banco e pede dados em uma página falsa. Escolha o tipo específico de fraude.'],
    ['disfarce','Um suposto jogo esconde uma função de espionagem. Classifique o programa pelo disfarce.'],
    ['manipulacao','Um treinamento reúne golpes por mensagem e manipulação presencial. Qual é a categoria abrangente?']]),
  item('defesas','protecao',concept,[
    ['copia','Cópia de segurança destinada à recuperação de dados.'],
    ['cifra','Transformação reversível de dados legíveis em conteúdo cifrado mediante chave.'],
    ['fatores','Verificação baseada em dois ou mais tipos distintos de fator.']]),
  item('perda','protecao',apply,[
    ['cifra','O conteúdo de um notebook extraviado permanece ilegível sem a chave de decifragem.'],
    ['fatores','Uma conta exige senha e confirmação de posse de um dispositivo registrado.'],
    ['copia','Uma equipe recupera a pasta apagada a partir de uma cópia isolada.']]),
  item('continuidade','protecao',apply,[
    ['fatores','Uma pessoa combina uma chave física e biometria para entrar.'],
    ['copia','Uma escola testa a restauração de versões anteriores guardadas separadamente.'],
    ['cifra','Antes do envio, o aplicativo converte a mensagem em texto cifrado.']])
]);
export const bank=Object.freeze(editions.filter(i=>i.active));
const current=new Map(bank.map(i=>[i.exerciseId,i]));
export function shuffled(values,random=Math.random) {
  const copy=[...values];
  for(let i=copy.length-1;i>0;i--) {
    const j=Math.floor(random()*(i+1));
    [copy[i],copy[j]]=[copy[j],copy[i]];
  }
  return copy;
}
export function evaluate(i,answers) {
  if(current.get(i.exerciseId)!==i) throw Error('Edição indisponível.');
  const allowed=new Set(i.pairs.map(p=>p.term));
  if(!answers||typeof answers!=='object'||Array.isArray(answers)||
    Object.keys(answers).length!==i.pairs.length||
    !i.pairs.every(p=>Object.hasOwn(answers,p.id)&&allowed.has(answers[p.id])))
    throw Error('Complete todas as associações.');
  if(new Set(Object.values(answers)).size!==allowed.size) throw Error('Use cada conceito apenas uma vez.');
  const missed=i.pairs.filter(p=>answers[p.id]!==p.term);
  const maxScore=i.pairs.length,score=maxScore-missed.length;
  const feedback=i.pairs.map(p=>{
    const [name,why]=terms[p.term];
    return (answers[p.id]===p.term?'✓ ':'✗ ')+p.clue+' → '+name+'. '+why;
  }).join('\n');
  return {evidence:{exerciseId:i.exerciseId,contentId:i.contentId,skillId:i.contentId+'.associar',
    bloom:i.bloom,rubricVersion:1,score,maxScore,result:score===maxScore?'correct':score?'partial':'incorrect',
    errorTags:missed.map(p=>'info.'+p.term)},feedback};
}

function measure(rows) {
  return {count:rows.length,correct:rows.filter(e=>e.result==='correct').length,
    partial:rows.filter(e=>e.result==='partial').length};
}
export function summarizeProgress(history,now=new Date(),catalog=editions) {
  const active=new Map(catalog.filter(i=>i.active).map(i=>[i.exerciseId,i]));
  const events=history.filter(e=>e.gameId===gameId&&e.disciplineId===disciplineId&&e.rubricVersion===1&&
    active.has(e.exerciseId)&&active.get(e.exerciseId).contentId===e.contentId&&
    ['correct','partial','incorrect'].includes(e.result))
    .sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt)||a.attemptId.localeCompare(b.attemptId));
  const topics=Object.keys(labels).map(contentId=>{
    const rows=events.filter(e=>e.contentId===contentId), latest=new Map(), delayed=[],errors={};
    const interval=settings.reviewHours*3600000;
    for(const e of rows) {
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
    return {contentId,items,errors,accumulated:measure(rows),recent:measure(rows.slice(-settings.recent)),
      concept:measure(rows.filter(e=>e.bloom==='compreender')),application:measure(rows.filter(e=>e.bloom==='aplicar')),
      assisted:rows.filter(e=>e.helpUsed===true).length,autonomous:measure(rows.filter(e=>e.helpUsed===false)),
      retention:measure(delayed),acquired:count('acquired')+count('due'),due:count('due'),retry:count('retry')};
  });
  const timed=events.filter(e=>Number.isFinite(e.activeSeconds));
  return {topics,last:events.at(-1)?.exerciseId,activeSeconds:timed.length?activeTime(timed):null,
    uncertain:timed.some(e=>e.clockErrorMs==null)};
}
export function selectExercise(summary,target=null) {
  const topics=summary.topics.filter(t=>!target||t.contentId===target);
  const turn=1+topics.reduce((n,t)=>n+t.accumulated.count,0);
  const rank=turn%settings.retryEvery===0?{retry:0,due:1,new:2,acquired:3}:{new:0,due:1,retry:1,acquired:1};
  return topics.flatMap(t=>t.items).sort((a,b)=>Number(a.item.exerciseId===summary.last)-Number(b.item.exerciseId===summary.last)
    ||rank[a.state]-rank[b.state]||a.at-b.at)[0]?.item;
}
export function recommend(summary,providers) {
  return summary.topics.flatMap(t=>{
    const g=providers.find(p=>p.evaluationProfile===settings.profileVersion &&
      p.gameId===gameId&&p.disciplineId===disciplineId&&p.state==='ativo'&&
      p.contentIds.includes(t.contentId)&&p.capabilities.includes('directed'));
    if(!g||t.items.every(i=>i.state==='acquired')) return [];
    const sampleSize=t.accumulated.count;
    return [{disciplineId,contentId:t.contentId,profileVersion:settings.profileVersion,
      type:t.retry?'relearning':t.due?'review':'acquisition',sampleSize,confidence:sampleSize?'low':'unknown',
      reason:t.retry?'Retomar associações sem acerto integral autônomo.':t.due?'Revisar após 24 h.':
        sampleSize?'Associar novos exemplos.':'Obter as primeiras evidências.',
      urgency:(t.retry+t.due)/t.items.length,minutesMin:1,minutesSuggested:g.estimatedMinutes,
      minutesMax:g.estimatedMinutes,gameIds:[gameId]}];
  });
}
