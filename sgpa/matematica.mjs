import { activeTime } from './tempo.mjs';
// Perfil experimental da Soma v2.1. Entradas em ordem de registro.
const calendar = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Sao_Paulo'});
const day = value => Date.parse(calendar.format(new Date(value))) / 86400000;
export const profileVersion = 'mat.soma.v2_1';
export const gameId = 'mat.lab.soma';
// Grupo aprovado para a Soma e os provedores de operações da v2.1.
// O mesmo conteúdo ou exercício, sozinho, não autoriza compartilhar.
const shared = new Set([gameId, 'soma', 'operacoes', 'integrado']);
function compatible(scope, provider) {
  return scope === provider || (shared.has(scope) && shared.has(provider));
}
export function somaHistory(history, scope = gameId) {
  return history.filter(e => e.disciplineId === 'matematica' && e.contentId === 'mat.soma' &&
    compatible(scope, e.gameId));
}

function precision(sample) {
  const correct = sample.filter(e => e.result === 'correct').length;
  return {correct, count:sample.length, rate:sample.length ? correct/sample.length : null};
}

export function summarizeProgress(history, now = new Date(), scope = gameId) {
  const today = day(now);
  const attempts = somaHistory(history, scope);
  const events = attempts.filter(e => ['correct','incorrect'].includes(e.result));
  const items = new Map();
  for (const e of events) {
    const date = e.legacy?.original?.day ? Date.parse(e.legacy.original.day)/86400000 : day(e.occurredAt);
    const s = items.get(e.exerciseId) ?? {stage:0, hits:0, errors:0, due:date};
    if (e.result === 'incorrect') {
      s.errors++;
      s.stage = s.hits = 0;
      s.due = date;
    } else if (e.result === 'correct') {
      if (!s.stage && ++s.hits >= 3) {
        s.stage = 1;
        s.due = date+1;
      } else if (s.stage && s.due <= date) {
        s.due = date + [1,1,6,14,24,45,90][Math.min(++s.stage,6)];
      }
    }
    items.set(e.exerciseId,s);
  }

  const states = [...items.values()];
  const due = states.filter(s => s.due <= today);
  const timed = attempts.filter(e => Number.isFinite(e.activeSeconds));
  return {
    gameId:scope, profileVersion, today, items, attempts: attempts.length,
    accumulated: precision(events), recent: precision(events.slice(-50)),
    acquired: states.filter(s => s.stage >= 1).length,
    due: due.length, reviews: due.filter(s => s.stage >= 1).length,
    relearn: due.filter(s => !s.stage && s.errors > 0).length,
    timed: timed.length,
    activeSeconds: timed.length ? activeTime(timed) : null
  };
}

export function selectExercise(bank, history, sessionId, now = new Date(), scope = gameId) {
  const {items, today} = summarizeProgress(history, now, scope);
  const recent = somaHistory(history, scope).filter(e => e.sessionId === sessionId).slice(-3);
  const fresh = bank.filter(q => !recent.some(e => e.exerciseId === q.id));
  const eligible = fresh.length ? fresh : bank;
  const due = eligible.filter(q => items.get(q.id)?.due <= today);
  const unseen = eligible.filter(q => !items.has(q.id));
  const pool = due.length ? due : unseen.length ? unseen : eligible;
  return pool.map(q => ({q,score:(items.get(q.id)?.errors || 0)*2 + Math.random()*8}))
    .sort((a,b) => b.score-a.score)[0]?.q;
}

// Urgência local provisória pela fração de itens praticados devidos.
// Sem comparação entre disciplinas. Duração sugerida pelo provedor ativo.
export function recommend(summary, providers) {
  const {reviews, relearn, due, items, accumulated} = summary;
  const games = providers.filter(g => compatible(summary.gameId, g.gameId) &&
    (g.state == null || g.state === 'ativo') && g.disciplineId === 'matematica' &&
    g.evaluationProfile === profileVersion &&
    g.contentIds.includes('mat.soma') && g.capabilities.includes('directed'));
  if (!games.length) return [];
  const minutes = Math.min(...games.map(g => g.estimatedMinutes));
  const type = reviews ? 'review' : relearn ? 'relearning' : 'acquisition';
  let reason;
  if (!accumulated.count) reason = 'Comece com uma prática curta para obter as primeiras evidências.';
  else if (reviews) reason = 'Revise os exercícios já adquiridos com revisão devida ('+reviews+').';
  else if (relearn) reason = 'Retome os exercícios em aquisição com erros anteriores ('+relearn+').';
  else if (due) reason = 'Continue a aquisição dos exercícios iniciados ('+due+').';
  else if (items.size < 121) reason = 'Explore exercícios ainda não avaliados.';
  else return [];
  return [{
    disciplineId:'matematica', contentId:'mat.soma', profileVersion, type, reason,
    urgency: items.size ? due/items.size : 0,
    confidence: accumulated.count ? 'low' : 'unknown',
    sampleSize: accumulated.count, minutesMin:1, minutesSuggested:minutes,
    minutesMax:minutes, gameIds:games.map(g => g.gameId)
  }];
}
