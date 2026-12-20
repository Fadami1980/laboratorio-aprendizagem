import { summarizeProgress, recommend } from '../sgpa/matematica.mjs';

function accuracy({count, correct, rate}) {
  return count ? Math.round(rate*100)+'% · '+correct+'/'+count : 'Não avaliado neste jogo';
}

export function renderMath(events, providers, gameId) {
  const s = summarizeProgress(events, new Date(), gameId);
  const [suggestion] = recommend(s, providers);
  const metrics = document.getElementById('metrics');
  metrics.replaceChildren();
  const uncertain=events.some(e=>e.activeSeconds!=null && e.clockErrorMs==null);
  const seconds = s.activeSeconds?.toLocaleString('pt-BR', {maximumFractionDigits:2});
  for (const [label,value] of [
    ['Precisão recente · até 50', accuracy(s.recent)],
    ['Precisão acumulada', accuracy(s.accumulated)],
    ['Aquisição inicial', s.acquired+' de 121'],
    ['Revisões devidas', s.reviews],
    ['Em aquisição com prática devida', s.due-s.reviews],
    ['Tempo ativo acumulado', seconds == null ? 'Sem medida' : seconds+' s'+(uncertain ? ' · horário incerto' : ' · horário estimado')]
  ]) {
    const title = document.createElement('dt');
    title.textContent = label;
    const data = document.createElement('dd');
    data.textContent = value;
    metrics.append(title,data);
  }
  document.getElementById('reason').textContent = suggestion
    ? suggestion.reason+' Sugestão de '+suggestion.minutesSuggested+' min.'
    : providers.length ? 'Nenhuma revisão devida.' : 'Ative a Soma para receber uma sugestão.';
}
