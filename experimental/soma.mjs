import { activeTime, questionRecovery } from '../sgpa/tempo.mjs';
import { loadCatalog } from '../sgpa/catalogo.mjs';
import { setupPlanner } from './planejamento.mjs';
let renderPlan, limit;
import { selectExercise, somaHistory } from '../sgpa/matematica.mjs';
import { renderMath } from './painel.mjs';
import { workspace } from './conta.mjs';

const el = id => document.getElementById(id);
const manifest = JSON.parse(el('learning-meta').textContent);
const { gameId, gameVersion, disciplineId, contentIds: [contentId] } = manifest;
const bank = Array.from({length:121}, (_, i) => {
  const a = Math.floor(i/11), b = i%11;
  return { id: 'soma:'+a+':'+b, text: a+' + '+b, sum: a+b };
});
let timer, core, session, question, busy = false, elapsed = 0, total = 0, last, action;
const history = () => somaHistory(core.byContent(contentId), gameId);
const recovery=questionRecovery(
  ()=>({core,session,planned:limit,busy,timer,exerciseId:question?.id}),
  message=>{el('status').textContent=message;},()=>tick(true));
function running(closing=false) {
  return session?.state === 'ativa' && !busy && (closing || !document.hidden);
}
function resetClock() { last = action = performance.now(); }
function tick(closing=false) {
  if (!session) return;
  const now = performance.now();
  if (running(closing) && now-action < 60000 && timer) {
    const from=Math.max(last,now-1250);
    const remaining=limit ? Math.max(0,limit-total-elapsed)*1000 : Infinity;
    timer.add(from,Math.min(now,from+remaining));
    elapsed=timer.elapsed();
  }
  last = now;
  if (limit) elapsed = Math.min(elapsed, Math.max(0,limit-total));
  const estimated=timer?.uncertainty(now)==null;
  el('time').textContent = 'Ativo · '+(total+elapsed).toFixed(1)+' s'+
    (estimated ? ' · horário incerto' : ' · horário estimado');
}
function expired() {
  return limit && total+elapsed >= limit-1e-8;
}
setInterval(() => {
  tick();
  recovery.pulse();
  if (running() && expired()) finish();
}, 100);
document.addEventListener('visibilitychange', resetClock);

function controls() {
  for (const button of document.querySelectorAll('main button:not(#retry)'))
    button.disabled = busy || (button.parentElement === el('keys') && !running());
}
async function perform(task) {
  if (busy) return;
  tick();
  busy = true;
  controls();
  el('retry').hidden = true;
  try {
    await task();
    busy = false;
    resetClock();
    controls();
  } catch (error) {
    if (error.message.startsWith('Reserva') || error.message.startsWith('Já existe sessão ativa') ||
        error.message.startsWith('Retomada') || error.message.startsWith('Aguarde')) {
      busy = false;
      controls();
      if (session && !core.ownsSession(session.sessionId) && !core.openSession(gameId)) {
        el('exercise').hidden=false;
        menu('Sessão transferida para outra aba ou dispositivo.');
      } else if (error.message.startsWith('Reserva')) {
        el('status').textContent=error.message;
      } else if (error.message.startsWith('Já existe sessão ativa')) {
        el('status').textContent = error.message + '. Pause no outro dispositivo ou atualize a página.';
      } else if (!core.openSession(gameId)) {
        el('exercise').hidden = false;
        menu('Sessão transferida ou encerrada em outro dispositivo.');
      } else el('status').textContent = error.message;
      return;
    }
    el('status').textContent = 'Operação não confirmada. Tente novamente antes de sair.';
    el('retry').hidden = false;
    el('retry').onclick = () => { busy = false; perform(task); };
  }
}

function menu(message) {
  session = null;
  limit = null;
  renderPlan();
  el('play').hidden = true;
  el('menu').hidden = false;
  const active = core.gameStatus(gameId) === 'ativo';
  renderMath(history(), active ? [manifest] : [], gameId);
  el('activate').hidden = active;
  el('free').hidden = el('guided').hidden = !active;
  el('history').textContent = 'Respostas salvas · '+history().length;
  el('status').textContent = message;
}
function stats() {
  const attempts = history().filter(e => e.sessionId === session.sessionId);
  total = activeTime(attempts);
  el('stats').textContent = 'Acertos · '+attempts.filter(e => e.score === 1).length+' de '+attempts.length;
}
function next() {
  const restored=recovery.restore(core,session);
  timer=restored.timer;
  question = bank.find(q=>q.id===restored.exerciseId) ?? selectExercise(bank, history(), session.sessionId, new Date(), gameId);
  elapsed = timer.elapsed();
  el('eq').textContent = question.text;
  el('answer').textContent = '';
  el('feedback').textContent = '';
}
function show(current) {
  session = current;
  limit = core.planning().blocks.find(b => b.sessionId === current.sessionId)?.duration;
  el('status').textContent = limit ? 'Bloco planejado · '+limit+' s' : 'Treino livre';
  el('end').textContent = limit ? 'Voltar ao plano' : 'Encerrar sessão';
  el('menu').hidden = true;
  el('play').hidden = false;
  el('mode').textContent = current.contentId ? 'Dirigido · Soma' : 'Livre · Soma';
  el('pause').textContent = 'Pausar';
  stats();
  next();
  tick();
}
function start(target) {
  perform(async () => {
    const sessionId = await core.startSession(gameId,target);
    show({sessionId,contentId:target,state:'ativa'});
    el('status').textContent = 'Envio automático pelo último dígito.';
  });
}
el('activate').onclick = () => perform(async () => {
  await core.activate(gameId);
  menu('Soma ativada localmente.');
});
el('free').onclick = () => start(null);
el('guided').onclick = () => start(contentId);
el('pause').onclick = () => perform(async () => {
  const pause = session.state === 'ativa';
  if (pause) await recovery.pause();
  session.state = await (pause ? core.pauseSession : core.resumeSession)(session.sessionId);
  if (!pause) timer=recovery.resume();
  el('pause').textContent = pause ? 'Retomar' : 'Pausar';
  el('exercise').hidden = pause;
  el('status').textContent = pause ? 'Sessão pausada.' : 'Sessão retomada.';
});
function finish() {
  perform(async () => {
  if (limit) await core.finishBlock(session.sessionId,timer.evidence(performance.now()));
  else await core.endSession(session.sessionId);
  el('exercise').hidden = false;
  menu('Sessão encerrada. '+el('stats').textContent+' · '+(total+(limit ? elapsed : 0)).toFixed(2)+' s');
  });
}
el('end').onclick = finish;

function enter(key) {
  if (!running()) return;
  tick();
  if (expired()) return finish();
  action = last;
  const field = el('answer');
  if (key === 'Backspace') {
    field.textContent = field.textContent.slice(0,-1);
    return;
  }
  field.textContent += key;
  if (field.textContent.length < String(question.sum).length) return;
  const correct = Number(field.textContent) === question.sum;
  const attempt = {
    schemaVersion:1, attemptId:crypto.randomUUID(), sessionId:session.sessionId,
    gameId, gameVersion, disciplineId, contentId, exerciseId:question.id,
    result:correct ? 'correct' : 'incorrect', score:Number(correct), maxScore:1,
    ...timer.evidence(performance.now())
  };
  perform(async () => {
    el('status').textContent = 'Gravando…';
    await core.record(attempt);
    elapsed = 0;
    stats();
    el('status').textContent = 'Resposta salva localmente.';
    el('feedback').textContent = correct ? '✓ Correto!' : 'Resposta correta: '+question.sum;
    await new Promise(resolve => setTimeout(resolve,correct ? 180 : 1250));
    next();
  });
}
for (const key of [...'123456789','Backspace','0']) {
  const button = document.createElement('button');
  button.textContent = key === 'Backspace' ? '⌫' : key;
  if (key === 'Backspace') button.setAttribute('aria-label','Apagar dígito');
  button.onclick = () => enter(key);
  el('keys').append(button);
}
document.addEventListener('keydown', e => {
  if (!session || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (/^([0-9]|Backspace)$/.test(e.key)) {
    e.preventDefault();
    enter(e.key);
  }
});
document.addEventListener('visibilitychange', controls);
perform(async () => {
  core = await workspace(() => {
    if (!renderPlan) return;
    const current = core.openSession(gameId);
    if (session && !current && !busy) {
      el('exercise').hidden = false;
      menu('Sessão encerrada ou transferida em outro dispositivo.');
    } else if (session && current?.state==='pausada' && !busy) {
      session.state='pausada';
      el('exercise').hidden=true;
      el('pause').textContent='Retomar';
      controls();
    } else if (session) stats();
    else if (current?.state==='pausada' && !busy) {
      show(current);
      el('exercise').hidden = true;
      el('pause').textContent = 'Retomar';
      el('status').textContent = 'Sessão pausada. Retomada requer conexão.';
      controls();
    } else menu(el('status').textContent);
  },gameId);
  const data = await loadCatalog(core);
  const entry = data.valid.find(r => r.manifest.gameId === gameId);
  if (!entry || JSON.stringify(entry.manifest) !== JSON.stringify(manifest) ||
      core.gameStatus(gameId) === 'incompatível') {
    el('status').textContent = 'Soma indisponível. Confira a biblioteca.';
    return;
  }
  renderPlan = setupPlanner(core,manifest,perform,show);
  const current = core.openSession(gameId);
  if (!current) return menu(core.entities?.().some(r=>r.foreign && r.value.gameId===gameId)
    ? 'Sessão ativa em outro dispositivo. Pause lá antes de transferir.' : 'Laboratório local · SGPA/1');
  if (current.state === 'ativa') current.state = await core.pauseSession(current.sessionId);
  show(current);
  el('exercise').hidden = true;
  el('pause').textContent = 'Retomar';
  el('status').textContent = 'Sessão recuperada. Retome com uma nova questão.';
});
