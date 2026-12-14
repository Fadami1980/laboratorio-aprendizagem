import { check, validateManifest, validateAttempt } from './validacao.mjs';
import { createAttempts } from './tentativas.mjs';
import { createSessions } from './sessoes.mjs';

function build(sessions, bindHistory) {
  const games = new Map();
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
