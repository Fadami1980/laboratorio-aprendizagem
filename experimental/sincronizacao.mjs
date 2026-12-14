import { connect } from '../sgpa/sincronizacao.mjs';

const el = id=>document.getElementById(id);
const manifest = {gameId:'lab.teste',gameVersion:'1.0.0',disciplineId:'laboratorio',contentIds:['lab.item']};
let account;
async function run(operation) {
  const current = account;
  for (const b of document.querySelectorAll('button')) b.disabled = true;
  try {
    await operation();
    const rows = await account.rows();
    const state = rows.some(r=>r.state==='erro') ? 'erro' :
      rows.some(r=>r.state==='pendente') ? 'pendente' : rows.length ? 'sincronizado' : 'local';
    el('state').textContent = state+' · '+rows.length+' registros';
  } catch {
    if (account === current) el('state').textContent = 'erro · operação não confirmada';
  } finally {
    for (const b of document.querySelectorAll('button')) b.disabled = false;
  }
}
el('login').onsubmit = e=>{
  e.preventDefault();
  run(async()=>{
    account = await connect(el('alias').value,el('pass').value,e.submitter===el('create'));
    el('login').reset();
    el('login').hidden = true;
    el('actions').hidden = false;
  });
};
el('logout').onclick = ()=>{
  account.logout();
  account = null;
  el('actions').hidden = true;
  el('login').hidden = false;
  el('state').textContent = 'local';
};
el('record').onclick = ()=>run(()=>account.record({
  schemaVersion:1,attemptId:crypto.randomUUID(),sessionId:crypto.randomUUID(),
  gameId:manifest.gameId,gameVersion:manifest.gameVersion,disciplineId:manifest.disciplineId,
  contentId:manifest.contentIds[0],exerciseId:'lab.exercicio',occurredAt:new Date().toISOString(),
  result:'correct',score:1,maxScore:1,activeSeconds:2
},manifest));
el('sync').onclick = ()=>run(()=>account.sync());
