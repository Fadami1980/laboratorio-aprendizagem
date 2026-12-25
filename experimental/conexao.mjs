import { openExperimentalCore } from '../sgpa/persistencia.mjs';
import { reconcile } from '../sgpa/replicacao.mjs';

export async function connect({identity, token, gameScope, redraw, remote,
  box, el, state, backupAction, opened, filename}) {
  const core = await openExperimentalCore({account:identity.uid,token,gameScope,onChange(){
    if (!initialized) return;
    if (!running && navigator.onLine && ["pendente","sincronizado"].includes(el("network").textContent)) {
      const {pending,dirty}=core.outbox();
      state(pending.length || dirty || core.entities().some(r=>r.dirty) ? "pendente" : "sincronizado");
    }
    redraw();
  }});
  opened(core);
  el('backupActions').hidden=false;
  backupAction('downloadBackup',async()=>{
    const text=await core.exportBackup();
    if (!box.isConnected) return '';
    const link=document.createElement('a');
    link.download=filename;
    link.href=URL.createObjectURL(new Blob([text],{type:'application/json'}));
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
    return 'Registro confirmado. Guarde o arquivo em local seguro.';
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
