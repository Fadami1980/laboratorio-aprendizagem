import {workspace} from './conta.mjs';
import {loadCatalog,inventory} from '../sgpa/catalogo.mjs';
import {activeClock,activeTime} from '../sgpa/tempo.mjs';
import {bank,summarizeProgress,selectExercise,evaluate,labels} from '../sgpa/portugues.mjs';
import {planFor} from './perfis.mjs';

const el=id=>document.getElementById(id);
const manifest=JSON.parse(el('learning-meta').textContent);
const {gameId,gameVersion,disciplineId,contentIds}=manifest;
const requested=new URLSearchParams(location.search).get('conteudo');
if (contentIds.includes(requested)) el('target').value=requested;
const history=()=>contentIds.flatMap(id=>core.byContent(id));
let core,data,session,item,timer,last,limit,used=0,busy=false,answered=false,help=false,choice;
const cuts=new Set();
const status=text=>{el('status').textContent=text;};
const explain={hiato_nao_separado:'Hiato unido',ditongo_separado:'Ditongo separado',
  classificacao_incorreta:'Classificação incorreta'};
function add(parent,tag,text) {
  const node=document.createElement(tag);
  node.textContent=text;
  parent.append(node);
  return node;
}
function plan() {
  return planFor(core,[...data.contents.values()],inventory(data,core),disciplineId);
}
function panel() {
  session=null;
  el('practice').hidden=true;
  el('menu').hidden=false;
  const active=core.gameStatus(gameId)==='ativo';
  el('activate').hidden=active;
  el('modes').hidden=!active;
  const summary=summarizeProgress(history());
  el('time').textContent=summary.activeSeconds==null?'Tempo ainda não medido':
    'Tempo ativo · '+summary.activeSeconds.toFixed(2)+' s · horário '+(summary.uncertain?'incerto':'estimado');
  el('metrics').replaceChildren();
  const ratio=m=>m.count?m.correct+'/'+m.count+' corretas':'não avaliado';
  for (const t of summary.topics) {
    const card=add(el('metrics'),'article','');
    add(card,'h3',labels[t.contentId]);
    add(card,'p','Acumulada · '+ratio(t.accumulated)+' · Parciais '+t.accumulated.partial);
    add(card,'p','Recentes (até 10) · '+ratio(t.recent));
    add(card,'p','Aplicação · '+ratio(t.application));
    add(card,'p','Compreensão da regra · '+ratio(t.concept));
    add(card,'p','Com dica · '+t.assisted);
    add(card,'p','Revisões devidas '+t.due+' · Retomadas '+t.retry);
    for (const [tag,count] of Object.entries(t.errors)) add(card,'p',(explain[tag]??tag)+' · '+count);
    add(card,'small',t.accumulated.count?'Confiança experimental baixa':'Sem evidências');
  }
  const box=el('tasks');
  box.replaceChildren();
  const {tasks,history:progress,weeklyLeft}=plan();
  add(box,'small','Saldo semanal · '+(weeklyLeft/60).toLocaleString('pt-BR',{maximumFractionDigits:2})+' min');
  const available=tasks.filter(t=>t.gameId===gameId);
  for(const h of progress.filter(h=>h.disciplineId===disciplineId))
    add(box,'p',labels[h.contentId]+' · '+(h.completed?'Concluída':'Interrompida')+' · '+h.done+' s');
  for(const task of available) {
    add(box,'p',labels[task.contentId]+' · '+task.duration+' s · '+task.reason);
    const button=add(box,'button','Iniciar tarefa de '+labels[task.contentId]);
    button.onclick=()=>run(async()=>{
      await core.refresh();
      const current=plan().tasks.find(t=>t.gameId===gameId&&t.contentId===task.contentId);
      if (!current) {panel();status('Plano atualizado. Confira as tarefas.');return;}
      await core.startBlock(current);
      show(core.openSession(gameId));
    });
  }
  if(!available.length) add(box,'p',active?'Sem tarefa de Português no plano atual.':'Ative o jogo para receber tarefas.');
}
function tick() {
  const now=performance.now();
  if(session?.state==='ativa' && !busy && !answered && !document.hidden && timer) {
    const from=Math.max(last,now-1250);
    const left=limit==null?Infinity:Math.max(0,limit-used-timer.elapsed())*1000;
    timer.add(from,Math.min(now,from+left));
  }
  last=now;
  if(session && timer) el('elapsed').textContent=(used+timer.elapsed()).toFixed(1)+' s · horário '+
    (timer.uncertainty(now)==null?'incerto':'estimado');
}
// O diário guarda a questão em andamento, nunca uma tentativa fictícia.
// Cada instantâneo substitui a projeção anterior, sem somar o intervalo.
async function checkpoint() {
  if (!limit || session?.state!=='ativa' || answered || !timer || !timer.elapsed()) return;
  await core.checkpoint(session.sessionId,{exerciseId:item.exerciseId,helpUsed:help,
    timing:timer.evidence(performance.now())});
}
const expired=()=>limit!=null && used+timer.elapsed()>=limit-1e-8;
setInterval(()=>{
  tick();
  if(!document.hidden) interrupt();
  if(session?.state==='ativa'&&!busy&&expired()&&!answered) run(finish);
},150);
function interrupt() {
  if (!busy) checkpoint().catch(error=>status('Tempo não confirmado. '+error.message));
}
document.addEventListener('visibilitychange',()=>{
  if(document.hidden) interrupt();
  last=performance.now();
});
window.addEventListener('pagehide',interrupt);
async function run(fn) {
  if (busy) return;
  const previous=document.activeElement;
  tick();
  busy=true;
  document.querySelector('main').inert=true;
  try {await fn();}
  catch(e) {status(e.message);if(data&&!core.openSession(gameId)) panel();}
  finally {
    busy=false;
    document.querySelector('main').inert=false;
    if (previous?.isConnected && previous.offsetParent && !previous.disabled) previous.focus({preventScroll:true});
    else if (session) (answered?el('next'):el('choices').firstElementChild)?.focus({preventScroll:true});
    last=performance.now();
  }
}
function preview() {
  el('word').textContent=[...item.word].map((letter,i)=>(cuts.has(i)?'·':'')+letter).join('');
}
function question() {
  const draft=limit && core.draft(session.sessionId);
  item=bank.find(i=>i.exerciseId===draft?.exerciseId) ?? selectExercise(summarizeProgress(history()),session.contentId);
  cuts.clear();
  choice=null;
  answered=false;
  help=draft?.helpUsed??false;
  timer=activeClock(core.clock?.(),performance.timeOrigin,draft?.timing);
  last=performance.now();
  el('feedback').textContent=el('hint').textContent='';
  el('actions').hidden=false;
  el('next').hidden=true;
  const box=el('choices');
  box.replaceChildren();
  const apply=item.bloom==='aplicar';
  el('prompt').textContent=apply?'Onde ficam as divisões silábicas?':'Como se classifica o encontro “'+item.pair+'”?';
  el('instruction').textContent=apply?'Marque os cortes por posição. Toque novamente para desfazer.':'Observe a divisão indicada e escolha a regra.';
  if (apply) preview();
  else el('word').textContent=item.answer;
  const options=apply?[...item.word].slice(1).map((_,i)=>i+1):Object.keys(labels);
  for (const key of options) {
    const button=add(box,'button',apply?item.word[key-1]+'|'+item.word[key]:labels[key]);
    button.setAttribute('aria-pressed','false');
    if(apply) button.setAttribute('aria-label','Corte após a letra '+key+' ('+item.word[key-1]+')');
    button.onclick=()=>{
      if (answered||busy) return;
      if (apply) {
        if(cuts.has(key)) cuts.delete(key); else cuts.add(key);
        preview();
      } else {
        choice=key;
        for(const other of box.children) other.setAttribute('aria-pressed','false');
      }
      button.setAttribute('aria-pressed',String(!apply||cuts.has(key)));
    };
  }
}
function show(current) {
  session=current;
  limit=core.planning().blocks.find(b=>b.sessionId===session.sessionId)?.duration;
  used=activeTime(history().filter(e=>e.sessionId===session.sessionId));
  el('mode').textContent=limit?'Bloco planejado':session.contentId?'Dirigido':'Livre';
  el('menu').hidden=true;
  el('practice').hidden=false;
  el('exercise').hidden=session.state!=='ativa';
  el('pause').textContent=el('exercise').hidden?'Retomar':'Pausar';
  question();
  status(el('exercise').hidden?'Sessão pausada. Retome com uma nova questão.':'');
}
async function finish() {
  if(limit) await core.finishBlock(session.sessionId,timer.evidence(performance.now()));
  else await core.endSession(session.sessionId);
  panel();
  status('Sessão encerrada. Respostas concluídas preservadas.');
}
el('activate').onclick=()=>run(async()=>{await core.activate(gameId);panel();status('Jogo ativado.');});
for(const mode of ['free','guided']) el(mode).onclick=()=>run(async()=>{
  await core.startSession(gameId,mode==='free'?null:el('target').value);
  show(core.openSession(gameId));
});
el('help').onclick=()=>{
  help=true;
  el('hint').textContent='No hiato, as vogais ficam em sílabas distintas. No ditongo, a vogal e a semivogal permanecem juntas.';
};
el('submit').onclick=()=>run(async()=>{
  if(answered) return;
  if(expired()) return finish();
  if(item.bloom==='aplicar'&&!cuts.size) {status('Marque pelo menos um corte.');return;}
  const {evidence,feedback}=evaluate(item,item.bloom==='aplicar'?[...cuts]:choice);
  const duration=timer.evidence(performance.now());
  await core.record({schemaVersion:1,attemptId:crypto.randomUUID(),sessionId:session.sessionId,
    gameId,gameVersion,disciplineId,...evidence,helpUsed:help,...duration});
  answered=true;
  used+=duration.activeSeconds;
  timer=activeClock(core.clock?.());
  for(const button of el('choices').children) button.disabled=true;
  el('actions').hidden=true;
  el('next').hidden=false;
  const label={correct:'Correto',partial:'Parcial',incorrect:'Incorreto'}[evidence.result];
  el('feedback').textContent=label+' · '+evidence.score+'/'+evidence.maxScore+' · '+feedback;
  status('Resposta salva localmente.');
});
el('next').onclick=()=>run(async()=>{if(expired()) return finish();question();status('');});
el('pause').onclick=()=>run(async()=>{
  const pause=session.state==='ativa';
  if(pause) await checkpoint();
  session.state=await (pause?core.pauseSession:core.resumeSession)(session.sessionId);
  el('exercise').hidden=pause;
  el('pause').textContent=pause?'Retomar':'Pausar';
  status(pause?'Sessão pausada.':'Sessão retomada.');
});
el('end').onclick=()=>run(finish);
function redraw() {
  if(!data||busy) return;
  const current=core.openSession(gameId);
  if(!current) {
    if(session) status('Sessão encerrada ou transferida para outra aba ou dispositivo.');
    panel();
  }
  else if(!session||current.sessionId!==session.sessionId||current.state!==session.state) show(current);
}
run(async()=>{
  core=await workspace(redraw,gameId);
  data=await loadCatalog(core);
  const entry=data.valid.find(r=>r.manifest.gameId===gameId);
  if (!entry||JSON.stringify(entry.manifest)!==JSON.stringify(manifest)||core.gameStatus(gameId)==='incompatível') {
    status('Manifesto incompatível. Confira a biblioteca.');data=null;return;
  }
  const current=core.openSession(gameId);
  if(current?.state==='ativa') current.state=await core.pauseSession(current.sessionId);
  if(current) show(current);
  else {panel();status('Laboratório experimental · Dados fictícios');}
});
