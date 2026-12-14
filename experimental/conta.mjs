import { openExperimentalCore } from '../sgpa/persistencia.mjs';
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
  <div id="collision" hidden>
    <p id="differences"></p>
    <button id="mine">Manter local</button> <button id="theirs">Usar remoto</button>
  </div>`;
document.body.prepend(box);
const el = id=>box.querySelector('#'+id);
const state = text=>{el('network').textContent=text;};
const channel = new BroadcastChannel(key);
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

export async function workspace(redraw) {
  const token = sessionStorage.getItem(key);
  if (!token) return openExperimentalCore();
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
  core = await openExperimentalCore({account:identity.uid});
  const remote = emulator(identity);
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
    } catch {
      state(navigator.onLine ? 'erro · tente reenviar' : 'pendente · sem conexão');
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
      const result = await method(...args);
      state('pendente');
      void send();
      return result;
    };
  }
  const api = {...core};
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
    if (!row || row.foreign || row.dirty || row.value.state!=='ativa')
      throw Error('Retomada não confirmada');
    return 'ativa';
  };
  return api;
}
