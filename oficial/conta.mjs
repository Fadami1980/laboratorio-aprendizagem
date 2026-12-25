import {login, logout, observe, resume, remote} from '../sgpa/firebase.mjs';
import {connect} from './conexao.mjs';

const box = document.createElement('aside');
box.innerHTML = `<button id="login">Entrar com Google</button>
  <button hidden id="exit">Sair</button> <output id="network" role="status"></output>
  <div hidden id="connected">
    <button id="send">Sincronizar agora</button>
    <div hidden id="collision"><p id="differences"></p>
      <button id="mine">Manter local</button><button id="theirs">Usar remoto</button></div>
    <details><summary>Backup privado</summary><span hidden id="backupActions">
      <button id="downloadBackup">Registrar e baixar</button>
      <input id="sourceBackup" type="file" accept=".json">
      <button id="restoreBackup">Restaurar arquivo registrado</button></span>
      <output id="backupStatus"></output></details>
  </div>`;
document.body.prepend(box);
const el = id => box.querySelector('#'+id);
const state = text => { el('network').textContent=text; };
let core, leaving=false;
function lock() {
  if (leaving) return;
  leaving=true;
  core?.close();
  document.body.replaceChildren();
  location.reload();
}
el('exit').onclick = async () => {
  document.body.replaceChildren();
  core?.close();
  try { await logout(); lock(); }
  catch { document.body.textContent='Saída não confirmada. Feche a página e tente novamente.'; }
};
window.addEventListener('pageshow', event => { if (event.persisted) lock(); });

function backupAction(id, operation) {
  el(id).onclick=async()=>{
    const file=el('sourceBackup').files[0];
    if (id==='restoreBackup' && (!file || !confirm('Restaurar apenas backup de procedência conferida?'))) return;
    el(id).disabled=true;
    try { el('backupStatus').textContent=await operation(file); }
    catch { el('backupStatus').textContent='Operação não concluída. Confira a conta e o arquivo.'; }
    finally { el(id).disabled=false; }
  };
}

export async function workspace(redraw,gameScope=null,localOnly=false) {
  if (localOnly) throw Error('Jogo indisponível');
  el('login').disabled=true;
  let identity;
  try { identity=await resume(); }
  catch {
    el('exit').hidden=false;
    el('login').disabled=false;
    state('Autenticação necessária. Verifique a conexão.');
    identity=await new Promise(resolve=>{
      el('login').onclick=async()=>{
        el('login').disabled=true;
        try { resolve(await login()); }
        catch { state('Acesso não confirmado.'); el('login').disabled=false; }
      };
    });
  }
  el('login').hidden=true;
  el('exit').hidden=false;
  observe(uid=>{ if (uid!==identity.uid) lock(); });
  const api=await connect({identity,token:identity.token,gameScope,redraw,remote:remote(identity),
    box,el,state,backupAction,opened:value=>{core=value;},filename:'sgpa-backup.json'});
  el('connected').hidden=false;
  return api;
}
