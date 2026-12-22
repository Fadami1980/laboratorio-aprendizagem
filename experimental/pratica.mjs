import {workspace} from './conta.mjs';
import {loadCatalog,inventory} from '../sgpa/catalogo.mjs';
import {activeClock,activeTime,questionRecovery} from '../sgpa/tempo.mjs';
import {planFor} from './perfis.mjs';

export function practice({profile,name,explain,render,hint,localOnly=false,assess}) {
  const {labels,bank,selectExercise}=profile;
  const el=id=>document.getElementById(id);
  const manifest=JSON.parse(el('learning-meta').textContent);
  const {gameId,gameVersion,disciplineId,contentIds}=manifest;
  const requested=new URLSearchParams(location.search).get('conteudo');
  if (contentIds.includes(requested)) el('target').value=requested;
  const history=()=>contentIds.flatMap(id=>core.byContent(id));
  const progressForGame=()=>assess?assess(history(),gameId):profile.summarizeProgress(history());
  let core,data,session,item,timer,last,limit,used=0,busy=false,answered=false,help=false,grade;
  const status=text=>{el('status').textContent=text;};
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
    const summary=progressForGame();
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
      if(t.recall) add(card,'p','Recordação · '+ratio(t.recall));
      if(t.retention) {
        add(card,'p','Aquisição inicial · '+t.acquired+' de '+t.items.length);
        add(card,'p','Retenção sem dica · '+ratio(t.retention));
      }
      if(t.autonomous) add(card,'p','Sem dica · '+ratio(t.autonomous));
      add(card,'p','Com dica · '+t.assisted);
      add(card,'p','Revisões devidas '+t.due+' · Retomadas '+t.retry);
      for (const [tag,count] of Object.entries(t.errors)) add(card,'p',(explain[tag]??tag)+' · '+count);
      add(card,'small',t.accumulated.count?'Confiança experimental baixa':'Não avaliado neste jogo · Sem evidências');
    }
    const box=el('tasks');
    box.replaceChildren();
    const {tasks,history:progress,weeklyLeft,weeklyNotice}=plan();
    add(box,'small','Saldo semanal · '+(weeklyLeft/60).toLocaleString('pt-BR',{maximumFractionDigits:2})+' min');
    if(weeklyNotice) add(box,'p',weeklyNotice);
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
    if(!available.length) add(box,'p',active?'Sem tarefa de '+name+' no plano atual.':'Ative o jogo para receber tarefas.');
  }
  function tick(closing=false) {
    const now=performance.now();
    if(session?.state==='ativa' && !busy && !answered && (closing || !document.hidden) && timer) {
      const from=Math.max(last,now-1250);
      const left=limit==null?Infinity:Math.max(0,limit-used-timer.elapsed())*1000;
      timer.add(from,Math.min(now,from+left));
    }
    last=now;
    if(session && timer) el('elapsed').textContent=(used+timer.elapsed()).toFixed(1)+' s · horário '+
      (timer.uncertainty(now)==null?'incerto':'estimado');
  }
  const recovery=questionRecovery(
    ()=>({core,session,planned:limit,busy,answered,timer,exerciseId:item?.exerciseId,helpUsed:help}),status,()=>tick(true));
  const expired=()=>limit!=null && used+timer.elapsed()>=limit-1e-8;
  setInterval(()=>{
    tick();
    recovery.pulse();
    if(session?.state==='ativa'&&!busy&&expired()&&!answered) run(finish);
  },150);
  document.addEventListener('visibilitychange',()=>{last=performance.now();});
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
      else if (session) (answered?el('next'):el('choices').querySelector('button'))?.focus({preventScroll:true});
      last=performance.now();
    }
  }
  function question() {
    const draft=recovery.restore(core,session);
    item=bank.find(i=>i.exerciseId===draft?.exerciseId) ?? selectExercise(progressForGame(),session.contentId);
    answered=false;
    help=draft?.helpUsed??false;
    timer=draft.timer;
    last=performance.now();
    el('feedback').textContent=el('hint').textContent='';
    el('actions').hidden=false;
    el('next').hidden=true;
    grade=render({el,item,add,locked:()=>answered||busy,status});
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
    status(el('exercise').hidden?'Sessão pausada. Retome quando quiser.':'');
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
    el('hint').textContent=hint(item);
  };
  el('submit').onclick=()=>run(async()=>{
    if(answered) return;
    if(expired()) return finish();
    const result=grade();
    if(!result) return;
    const {evidence,feedback}=result;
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
    if(pause) await recovery.pause();
    session.state=await (pause?core.pauseSession:core.resumeSession)(session.sessionId);
    if (!pause) timer=recovery.resume();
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
    core=await workspace(redraw,gameId,localOnly);
    data=await loadCatalog(core);
    const entry=data.valid.find(r=>r.manifest.gameId===gameId);
    // Apenas perfis com avaliação parametrizada aceitam outro identificador.
    const expected=profile.settings?.profileVersion ?? profile.profileVersion;
    if ((!assess && profile.gameId!==gameId) || manifest.evaluationProfile!==expected ||
        !entry||JSON.stringify(entry.manifest)!==JSON.stringify(manifest)||core.gameStatus(gameId)==='incompatível') {
      status('Manifesto incompatível. Confira a biblioteca.');data=null;return;
    }
    const current=core.openSession(gameId);
    if(current?.state==='ativa') current.state=await core.pauseSession(current.sessionId);
    if(current) show(current);
    else {panel();status('Laboratório experimental · Dados fictícios');}
  });
}
