import { openExperimentalCore, inspectBackup } from '../sgpa/persistencia.mjs';
import { emulator, signIn, resume } from '../sgpa/emulador.mjs';
import { connect } from './conexao.mjs';

const key = 'demo-sgpa-tab';
const box = document.createElement('aside');
box.style.cssText = 'max-width:450px;margin:12px auto;padding:12px;background:white;border-radius:12px';
box.innerHTML = `
  <div><b id="identity">Laboratório</b> · <output id="network" role="status">local</output></div>
  <details id="access"><summary>Entrar no emulador</summary>
    <form id="credentials" autocomplete="off">
      <small>Somente contas fictícias. Dados locais anônimos ficam separados.</small>
      <label>Apelido fictício<input id="alias" pattern="[a-z0-9]+" required></label>
      <label>Senha fictícia<input id="password" type="password" minlength="6" autocomplete="new-password" required></label>
      <button>Entrar</button> <button id="signup">Criar conta de teste</button>
    </form>
  </details>
  <div id="connected" hidden>
    <button id="send">Sincronizar agora</button> <button id="exit">Sair</button>
    <small>Respostas, sessões, tarefas, preferências e plano no emulador. Pause antes de trocar de dispositivo.</small>
  </div>
  <details>
    <summary>Backup experimental</summary>
    <small>Use apenas arquivos fictícios. A inspeção local não ativa sessões nem envia pendências.</small>
    <input type="file" id="sourceBackup" accept=".json" aria-label="Backup fictício" style="max-width:100%">
    <button id="inspectBackup">Inspecionar localmente</button>
    <span id="backupActions" hidden>
      <button id="downloadBackup">Registrar e baixar</button>
      <button id="restoreBackup">Restaurar arquivo registrado</button>
    </span>
    <output id="backupStatus" role="status"></output>
  </details>
  <div id="collision" hidden>
    <p id="differences"></p>
    <button id="mine">Manter local</button> <button id="theirs">Usar remoto</button>
  </div>`;
document.body.prepend(box);
const el = id=>box.querySelector('#'+id);
const state = text=>{el('network').textContent=text;};
const channel = new BroadcastChannel(key);
function backupAction(id,operation) {
  el(id).onclick=async()=>{
    const status=el('backupStatus');
    status.textContent='Verificando…';
    el(id).disabled=true;
    try {
      const file=el('sourceBackup').files[0];
      if (!file && id!=='downloadBackup') throw Error('Selecione um arquivo.');
      status.textContent=await operation(file);
    } catch (error) {
      status.textContent='Operação não concluída. '+error.message;
    } finally { el(id).disabled=false; }
  };
}
backupAction('inspectBackup',async file=>{
  const view=await inspectBackup(await file.text());
  return 'Inspeção isolada, sem comprovação de autoria. Tentativas: '+view.count+
    '. Pendências preservadas no arquivo: '+view.pending+'.';
});
let core, identity;
function leave() {
  sessionStorage.removeItem(key);
  core?.close();
  document.body.replaceChildren();
  location.reload();
}
el('exit').onclick = () => {
  if (identity) channel.postMessage(identity.uid);
  leave();
};
channel.onmessage = e => {
  if (e.data && identity?.uid === e.data) leave();
};
window.addEventListener('pageshow',e=>{if (e.persisted) location.reload();});
el('credentials').onsubmit = async e => {
  e.preventDefault();
  try {
    const user = await signIn(el('alias').value,el('password').value,e.submitter===el('signup'));
    sessionStorage.setItem(key,user.token);
    location.reload();
  } catch { state('erro · verifique a conta fictícia e o emulador'); }
};

export async function workspace(redraw,gameScope=null,localOnly=false) {
  const token = sessionStorage.getItem(key);
  if (localOnly) {
    el('access').hidden=true;
    if (token) throw Error('Jogo apenas local. Saia da conta na biblioteca para praticar.');
  }
  if (!token) return openExperimentalCore({gameScope,onChange:redraw});
  el('access').hidden=true;
  el('connected').hidden=false;
  el('send').onclick=()=>location.reload();
  try {
    identity = await resume(token);
  } catch {
    state('erro · autenticação indisponível. Reconecte ou saia.');
    window.addEventListener('online',()=>location.reload(),{once:true});
    throw Error('Conta não verificada');
  }
  el('identity').textContent='Emulador · '+identity.uid.slice(0,6);
  return connect({identity,token,gameScope,redraw,remote:emulator(identity),
    box,el,state,backupAction,opened:value=>{core=value;},filename:'sgpa-experimental.json'});
}
