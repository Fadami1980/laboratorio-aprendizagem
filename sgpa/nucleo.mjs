import { check, validateManifest, validateAttempt } from './validacao.mjs';
import { createAttempts } from './tentativas.mjs';
import { createSessions } from './sessoes.mjs';

function build(sessions, bindHistory) {
  const games = new Map();
  const blocks = new Map();
  let availability = null;
  const attempts = createAttempts();
  bindHistory?.(event => attempts.record(event, () => {}));

  function game(id) {
    check(games.has(id), 'Jogo não registrado');
    return games.get(id);
  }

  const api = {
    gameStatus: id => !games.has(id) ? "ausente" : game(id).active ? "ativo" : "inativo",
    register(manifest) {
      validateManifest(manifest);
      check(!games.has(manifest.gameId), 'ID de jogo duplicado');
      games.set(manifest.gameId, { manifest: structuredClone(manifest), active: false });
      return 'inativo';
    },
    record(event) {
      validateAttempt(event, game(event?.gameId).manifest);
      // Um reenvio confirmado continua válido mesmo após encerrar a sessão.
      return attempts.record(event, () => sessions?.checkActive(event));
    },
    count: attempts.count,
    byContent: attempts.byContent
  };
  if (!sessions) return api;

  return {
    ...api,
    activate(gameId) {
      game(gameId).active = true;
    },
    startSession(gameId, contentId = null, sessionId) {
      const provider = game(gameId);
      check(provider.active, 'Jogo inativo');
      check(contentId === null || provider.manifest.contentIds.includes(contentId),
        'Conteúdo indisponível');
      return sessions.startSession(gameId, contentId, sessionId);
    },
    planning: () => structuredClone({availability, blocks:[...blocks.values()]}),
    configurePlan(value) {
      check([value.immediate, value.weekly].every(n => Number.isFinite(n) && n >= 0) &&
        ['general','discipline','free'].includes(value.mode), 'Plano inválido');
      availability = structuredClone(value);
    },
    startBlock(task, sessionId) {
      const provider = game(task.gameId);
      check(provider.active && provider.manifest.disciplineId === task.disciplineId &&
        provider.manifest.contentIds.includes(task.contentId) &&
        provider.manifest.capabilities.includes('directed'), 'Provedor indisponível');
      check(Number.isFinite(task.target) && task.target >= task.duration && task.duration > 0 &&
        Number.isFinite(task.duration) && typeof task.date === 'string' &&
        new Date(task.date).toISOString().slice(0,10) === task.date, 'Bloco inválido');
      sessions.startSession(task.gameId,task.contentId,sessionId);
      blocks.set(sessionId, {...structuredClone(task),sessionId,residual:0});
      return sessionId;
    },
    finishBlock(id, residual) {
      check(blocks.has(id) && Number.isFinite(residual) && residual >= 0 &&
        residual <= blocks.get(id).duration, 'Tempo inválido');
      sessions.endSession(id);
      blocks.get(id).residual = residual;
    },
    openSession: sessions.openSession,
    pauseSession: sessions.pauseSession,
    resumeSession: sessions.resumeSession,
    endSession: sessions.endSession
  };
}

export const createCore = () => build(createSessions());
// Compatibilidade com os eventos simulados da prova original, sem ciclo de sessão.
export const createLab = () => build(null);

export const createReplayCore = bind => build(createSessions(), bind);
