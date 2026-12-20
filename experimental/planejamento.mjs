import { planFor } from './perfis.mjs';
import { summarizeProgress } from '../sgpa/matematica.mjs';

const el = id => document.getElementById(id);
const time = seconds => (seconds/60).toLocaleString('pt-BR',{maximumFractionDigits:3})+' min';

export function setupPlanner(core, manifest, perform, launch) {
  function render() {
    const {availability} = core.planning();
    const settings = availability ?? {immediate:15,weekly:420,mode:'general'};
    el('scope').value = settings.mode;
    el('immediate').value = settings.immediate;
    el('weekly').value = settings.weekly;
    const attempts = core.byContent(manifest.contentIds[0]);
    const active = core.gameStatus(manifest.gameId) === 'ativo';
    const now = new Date();
    const summary = summarizeProgress(attempts,now,manifest.gameId);
    const rows=core.manifests().map(g=>({...g,state:core.gameStatus(g.gameId)}));
    const topics=[...new Set(rows.flatMap(g=>g.contentIds))].map(contentId=>({contentId}));
    const plan=planFor(core,topics,rows,manifest.disciplineId,now);
    el('budget').textContent = 'Plano usado hoje · '+time(plan.planned)+
      ' · Saldo semanal · '+time(plan.weeklyLeft)+(plan.weeklyNotice?' · '+plan.weeklyNotice:'');
    el('progress').textContent = plan.history.filter(h=>h.contentId===manifest.contentIds[0]).map(h =>
      'Soma · '+(h.completed ? 'Concluída' : 'Interrompida')+' · '+time(h.done)+' de '+(h.conflictingTargets ? 'metas em conflito · '+h.conflictingTargets.map(time).join(' / ') : time(h.target))
    ).join('\n');
    const task = plan.tasks.find(t=>t.gameId===manifest.gameId);
    const free = settings.mode === 'free';
    const evidence = summary.accumulated.count ? 'Amostra de '+summary.accumulated.count+' respostas.' : 'Ainda sem avaliação.';
    el('task').textContent = !active ? 'Ative a Soma para praticar.' :
      free ? 'Prática livre, sem atribuição a tarefas.' :
      task ? 'Matemática · Soma · '+time(task.duration)+'. '+task.reason+' '+evidence :
      'Nenhuma tarefa viável para o saldo e as recomendações atuais.';
    el('startTask').hidden = !active || (!task && !free);
    el('startTask').textContent = free ? 'Abrir treino livre' : 'Iniciar tarefa';
    return {task, free, active};
  }

  el('planner').oninput = () => {
    el('startTask').hidden = true;
    el('task').textContent = 'Replaneje para aplicar as alterações.';
  };
  el('planner').onsubmit = e => {
    e.preventDefault();
    perform(async () => {
      await core.configurePlan({mode:el('scope').value, immediate:el('immediate').valueAsNumber,
        weekly:el('weekly').valueAsNumber});
      render();
      el('status').textContent = 'Disponibilidade salva localmente.';
    });
  };
  el('startTask').onclick = () => perform(async () => {
    await core.refresh();
    const {task, free, active} = render();
    if (!active || (!task && !free)) return;
    if (!core.openSession(manifest.gameId)) {
      if (free) await core.startSession(manifest.gameId);
      else await core.startBlock(task);
    }
    launch(core.openSession(manifest.gameId));
  });
  return render;
}
