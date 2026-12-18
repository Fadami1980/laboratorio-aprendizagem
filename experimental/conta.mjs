import { openExperimentalCore, inspectBackup } from '../sgpa/persistencia.mjs';
import { emulator, signIn, resume } from '../sgpa/emulador.mjs';
import { reconcile } from '../sgpa/replicacao.mjs';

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
  core = await openExperimentalCore({account:identity.uid,token,gameScope,onChange(){
    if (!initialized) return;
    if (!running && navigator.onLine && ["pendente","sincronizado"].includes(el("network").textContent)) {
      const {pending,dirty}=core.outbox();
      state(pending.length || dirty || core.entities().some(r=>r.dirty) ? "pendente" : "sincronizado");
    }
    redraw();
  }});
  const remote = emulator(identity);
  el('backupActions').hidden=false;
  backupAction('downloadBackup',async()=>{
    const text=await core.exportBackup();
    if (!box.isConnected) return '';
    const link=document.createElement('a');
    link.download='sgpa-experimental.json';
    link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return 'Registro confirmado no emulador. Guarde o arquivo em local seguro.';
  });
  backupAction('restoreBackup',async file=>{
    const count=await core.importBackup(await file.text());
    if (count) location.reload();
    return count ? 'Histórico restaurado.' : 'Histórico já presente.';
  });
  let running=false, again=false, initialized=false;
  const describe = value=>value ? value.immediate+' min hoje, '+value.weekly+' min/semana, '+value.mode : 'sem plano';
  async function send() {
    if (running) { again=true; return; }
    if (!navigator.onLine) { state('pendente · sem conexão'); return; }
    running=true;
    state('pendente · sincronizando');
    el('collision').hidden=true;
    try {
      const conflict = await reconcile(core,remote);
      if (conflict) {
        const session = conflict.key?.startsWith('sessions/');
        el('mine').hidden = Boolean(session);
        state(session ? 'erro · sessão alterada em outro dispositivo' : 'erro · conflito de configurações');
        el('collision').hidden=false;
        const describeEntity = v => v.gameId+' · '+v.state;
        el('differences').textContent=conflict.key ?
          'Local: '+describeEntity(conflict.local.value)+'. Remoto: '+describeEntity(conflict.current.value)+
          (session ? '. Confirme o estado remoto para evitar uso simultâneo.' : '') :
          'Local: '+describe(conflict.local.value)+'. Remoto: '+describe(conflict.current.value);
        const resolve = async keep => {
          el('collision').hidden=true;
          try {
            if (conflict.key) await core.entityRevision(conflict.key,conflict.local.generation,
              conflict.current,keep?'keep':'resolve');
            else await core.planRevision(conflict.local.generation,conflict.current,keep);
          }
          catch { state('erro · configuração mudou'); }
          await send();
        };
        el('mine').onclick=()=>resolve(true);
        el('theirs').onclick=()=>resolve(false);
      } else {
        const {pending,dirty} = core.outbox();
        state(pending.length || dirty || core.entities().some(r=>r.dirty) || again ? 'pendente' : 'sincronizado');
      }
    } catch (error) {
      state(navigator.onLine ? ([403,409,412].includes(error.status) ?
        'erro · conflito de reserva ou permissão. Pendências preservadas.' : 'erro · tente reenviar') : 'pendente · sem conexão');
    } finally {
      running=false;
      if (initialized) redraw();
      if (again) { again=false; void send(); }
    }
  }
  el('send').onclick=send;
  window.addEventListener('online',send);
  window.addEventListener('offline',()=>state('pendente · sem conexão'));
  await send();
  initialized=true;
  function save(method) {
    return async (...args)=>{
      let result;
      try { result = await method(...args); }
      catch (error) {
        if (error.message.startsWith('Já existe sessão ativa')) void send();
        if (error.message.startsWith('Reserva pendente')) {
          state('erro · reserva pendente. Sincronize antes de jogar.');
        }
        throw error;
      }
      state('pendente');
      void send();
      return result;
    };
  }
  const api = {...core, clock:remote.clock};
  for (const name of ['record','configurePlan','activate','archive','startSession','startBlock',
    'pauseSession','endSession','finishBlock']) api[name]=save(core[name]);
  api.resumeSession = async id => {
    if (!navigator.onLine) throw Error('Retomada requer conexão');
    // A reserva é durável, mas a sessão só fica ativa após confirmação da revisão.
    if (running) throw Error('Aguarde a sincronização');
    await send();
    const current = () => core.entities().find(r=>r.key==='sessions/'+id);
    if (current()?.value.state==='pausada') {
      await core.claimSession(id);
      await send();
    }
    const row=current();
    if (!core.ownsSession(id) || !row || row.foreign || row.dirty || row.value.state!=='ativa')
      throw Error('Retomada não confirmada');
    return 'ativa';
  };
  return api;
}
