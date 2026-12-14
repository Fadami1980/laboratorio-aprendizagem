import { check } from './validacao.mjs';

function samePlan(a,b) {
  return a && b && ['weekly','immediate','mode'].every(key => a[key] === b[key]);
}

// Cada aparelho envia apenas as tentativas ainda sem confirmação.
// Nunca transmite a sequência do diário, sessões ou projeções locais.
export async function reconcile(core, remote) {
  await core.refresh();
  const {pending} = core.outbox();
  for (const event of pending) {
    const confirmed = await remote.put(event);
    check(confirmed.attemptId === event.attemptId,'Confirmação divergente');
    await core.confirmed([confirmed]);
  }
  await core.confirmed(await remote.list());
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
