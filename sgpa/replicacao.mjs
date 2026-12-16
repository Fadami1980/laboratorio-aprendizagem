import { sameEntity } from './entidades.mjs';
import { check } from './validacao.mjs';

function samePlan(a,b) {
  return a && b && ['weekly','immediate','mode'].every(key => a[key] === b[key]);
}

// Cada aparelho envia apenas as tentativas ainda sem confirmação.
// O diário e as projeções de progresso permanecem locais.
export async function reconcile(core, remote) {
  await core.refresh();
  const snapshot = core.entities();
  const {pending} = core.outbox();
  const blocked=new Set();
  let failure;
  for (const event of pending) {
    let confirmed;
    try { confirmed=await remote.put(event); }
    catch (error) {
      if (![403,409,412].includes(error.status)) throw error;
      // Não liberar nem transferir a sessão se faltam confirmações.
      // Outras sessões ainda podem escoar suas próprias filas.
      blocked.add('sessions/'+event.sessionId);
      failure=error;
      continue;
    }
    check(confirmed.attemptId === event.attemptId,'Confirmação divergente');
    await core.confirmed([confirmed]);
  }
  await remote.pull(events => core.confirmed(events));
  const conflict = await syncEntities(core,remote,snapshot,blocked);
  if (failure) throw failure;
  if (conflict) return conflict;
  const local = core.outbox();
  let current = await remote.settings();
  if (local.dirty && !samePlan(local.value,current.value)) {
    if (local.revision === current.revision) {
      try {
        current = await remote.configure(local.value,local.revision);
      } catch (error) {
        if (![400,409,412].includes(error.status)) throw error;
        current = await remote.settings();
        if (current.revision === local.revision) throw error;
      }
    }
    if (!samePlan(local.value,current.value)) return {local,current};
  }
  await core.planRevision(local.generation,current,false);
  return null;
}

async function syncEntities(core, remote, snapshot, blocked) {
  const docs=await remote.entities();
  for (const key of blocked) docs.delete(key);
  for (const row of snapshot) {
    if (blocked.has(row.key)) continue;
    const {key,generation,dirty,revision,value}=row;
    let current=docs.get(key);
    docs.delete(key);
    if (!dirty) {
      if (current && current.revision!==revision)
        await core.entityRevision(key,generation,current,'pull');
      continue;
    }
    if (!sameEntity(current?.value,value) && (current?.revision ?? null)===revision) {
      try {
        current=await remote.writeEntity(row);
      } catch (error) {
        if (![400,403,409,412].includes(error.status)) throw error;
        current=(await remote.entities()).get(key);
        if (!current || current.revision===revision) throw error;
      }
    }
    if (!current) throw Error('Revisão remota indisponível');
    if (!sameEntity(current.value,value)) return {key,local:row,current};
    await core.entityRevision(key,generation,current,'ack');
  }
  for (const [key,current] of docs)
    await core.entityRevision(key,0,current,'pull');
  return null;
}
