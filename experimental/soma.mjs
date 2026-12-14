import { openExperimentalCore } from '../sgpa/persistencia.mjs';

const el = id => document.getElementById(id);
const manifest = JSON.parse(el('learning-meta').textContent);
const { gameId, gameVersion, disciplineId, contentIds: [contentId] } = manifest;
const bank = Array.from({length:121}, (_, i) => {
  const a = Math.floor(i/11), b = i%11;
  return { id: 'soma:'+a+':'+b, text: a+' + '+b, sum: a+b };
});
let core, session, question, busy = false, elapsed = 0, total = 0, last, action;
const history = () => core.byContent(contentId);
const day = date => Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;

// Projeção transitória das regras de seleção e revisão da Soma v2.1.
function select(events) {
  const items = new Map();
  for (const e of events) {
    const date = day(new Date(e.occurredAt));
    const s = items.get(e.exerciseId) ?? {stage:0, hits:0, errors:0, due:date};
    if (e.result === 'incorrect') {
      s.errors++;
      s.stage = s.hits = 0;
      s.due = date;
    } else if (e.result === 'correct') {
      if (!s.stage && ++s.hits >= 3) {
        s.stage = 1;
        s.due = date+1;
      } else if (s.stage && s.due <= date) {
        s.due = date + [1,1,6,14,24,45,90][Math.min(++s.stage,6)];
      }
    }
    items.set(e.exerciseId,s);
  }
  const recent = events.filter(e => e.sessionId === session.sessionId).slice(-3);
  const eligible = bank.filter(q => !recent.some(e => e.exerciseId === q.id));
  const due = eligible.filter(q => items.get(q.id)?.due <= day(new Date()));
  const unseen = eligible.filter(q => !items.has(q.id));
  const pool = due.length ? due : unseen.length ? unseen : eligible;
  return pool.map(q => ({q,score:(items.get(q.id)?.errors || 0)*2 + Math.random()*8}))
    .sort((a,b) => b.score-a.score)[0].q;
}

function running() {
  return session?.state === 'ativa' && !busy && !document.hidden;
}
function resetClock() { last = action = performance.now(); }
function tick() {
  if (!session) return;
  const now = performance.now();
  if (running() && now-action < 60000) elapsed += Math.min(1.25,(now-last)/1000);
  last = now;
  el('time').textContent = 'Ativo · '+(total+elapsed).toFixed(1)+' s';
}
setInterval(tick, 100);
document.addEventListener('visibilitychange', resetClock);

function controls() {
  for (const button of document.querySelectorAll('button:not(#retry)'))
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
  } catch {
    el('status').textContent = 'Operação não confirmada. Tente novamente antes de sair.';
    el('retry').hidden = false;
    el('retry').onclick = () => { busy = false; perform(task); };
  }
}

function menu(message) {
  session = null;
  el('play').hidden = true;
  el('menu').hidden = false;
  const active = core.gameStatus(gameId) === 'ativo';
  el('activate').hidden = active;
  el('free').hidden = el('guided').hidden = !active;
  el('history').textContent = 'Respostas salvas · '+history().length;
  el('status').textContent = message;
}
function stats() {
  const attempts = history().filter(e => e.sessionId === session.sessionId);
  total = attempts.reduce((n,e) => n+e.activeSeconds,0);
  el('stats').textContent = 'Acertos · '+attempts.filter(e => e.score === 1).length+' de '+attempts.length;
}
function next() {
  question = select(history());
  elapsed = 0;
  el('eq').textContent = question.text;
  el('answer').textContent = '';
  el('feedback').textContent = '';
}
function show(current) {
  session = current;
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
  session.state = await (pause ? core.pauseSession : core.resumeSession)(session.sessionId);
  el('pause').textContent = pause ? 'Retomar' : 'Pausar';
  el('exercise').hidden = pause;
  el('status').textContent = pause ? 'Sessão pausada.' : 'Sessão retomada.';
});
el('end').onclick = () => perform(async () => {
  await core.endSession(session.sessionId);
  el('exercise').hidden = false;
  menu('Sessão encerrada. '+el('stats').textContent+' · '+total.toFixed(2)+' s');
});

function enter(key) {
  if (!running()) return;
  tick();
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
    activeSeconds:Math.round(elapsed*100)/100, occurredAt:new Date().toISOString()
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
  core = await openExperimentalCore();
  if (core.gameStatus(gameId) === 'ausente') await core.register(manifest);
  const current = core.openSession(gameId);
  if (!current) return menu('Laboratório local · SGPA/1');
  if (current.state === 'ativa') current.state = await core.pauseSession(current.sessionId);
  show(current);
  el('exercise').hidden = true;
  el('pause').textContent = 'Retomar';
  el('status').textContent = 'Sessão recuperada. Retome com uma nova questão.';
});
