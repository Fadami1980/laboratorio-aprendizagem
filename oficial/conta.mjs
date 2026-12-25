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
// Descarregar também cronômetros e callbacks do jogo. Nunca reapresentar
// uma página congelada no cache de navegação antes de validar novamente.
const notice='sgpa-bloqueio';
function conceal() {
  document.documentElement.style.display='none';
  document.body.inert=true;
}
function lock(reason) {
  if (leaving) return;
  leaving=true;
  conceal();
  core?.close();
  try { if (reason) sessionStorage.setItem(notice,reason); }
  finally { location.reload(); }
}
el('exit').onclick = async () => {
  leaving=true;
  conceal();
  core?.close();
  try { await logout(); location.reload(); }
  catch {
    sessionStorage.setItem(notice,'Saída não confirmada. Tente sair novamente.');
    location.reload();
  }
};
window.addEventListener('pagehide', conceal);
window.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });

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
  const message=sessionStorage.getItem(notice);
  sessionStorage.removeItem(notice);
  if (message) {
    state(message+' Dados locais preservados.');
    const retry=document.createElement('button');
    retry.textContent='Verificar acesso novamente';
    retry.onclick=()=>location.reload();
    box.append(retry);
    el('exit').hidden=false;
    return new Promise(()=>{});
  }
  try { identity=await resume(); }
  catch (error) {
    el('exit').hidden=false;
    el('login').disabled=false;
    state(error.status===403 ? error.message : 'Conexão indisponível. Acesso não confirmado.');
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
  observe(lock);
  const api=await connect({identity,token:identity.token,gameScope,redraw:()=>{if (!leaving) redraw();},remote:remote(identity),
    box,el,state,backupAction,opened:value=>{core=value; if (leaving) core.close();},filename:'sgpa-backup.json'});
  if (leaving) throw Error('Sessão bloqueada');
  el('connected').hidden=false;
  return api;
}
