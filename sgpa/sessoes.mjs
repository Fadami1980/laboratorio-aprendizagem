import { check, uuid } from './validacao.mjs';

export function createSessions() {
  const sessions = new Map();

  function transition(id, allowed, next) {
    const session = sessions.get(id);
    check(session && allowed.includes(session.state), 'Transição de sessão inválida');
    session.state = next;
    return next;
  }

  return {
    restore({sessionId,gameId,contentId,state},foreign,discardUnconfirmed) {
      check(uuid(sessionId) && ['ativa','pausada','encerrada'].includes(state),'Sessão inválida');
      const old=sessions.get(sessionId);
      check(discardUnconfirmed || !old || old.state !== 'encerrada' || state === 'encerrada','Sessão encerrada');
      sessions.set(sessionId,{gameId,contentId,state,foreign});
    },
    openSession(gameId) {
      const entry = [...sessions].reverse().find(([, s]) => s.gameId === gameId && !s.foreign && s.state !== "encerrada");
      return entry ? { sessionId: entry[0], ...entry[1] } : null;
    },
    startSession(gameId, contentId, sessionId = crypto.randomUUID()) {
      check(uuid(sessionId) && !sessions.has(sessionId), 'ID de sessão inválido ou repetido');
      sessions.set(sessionId, { gameId, contentId, state: 'ativa' });
      return sessionId;
    },
    pauseSession: id => transition(id, ['ativa'], 'pausada'),
    resumeSession: id => transition(id, ['pausada'], 'ativa'),
    endSession: id => transition(id, ['ativa', 'pausada'], 'encerrada'),
    checkActive(event) {
      const session = sessions.get(event.sessionId);
      check(!session?.foreign && session?.state === 'ativa', 'Sessão ausente ou inativa');
      check(session.gameId === event.gameId, 'Jogo diferente da sessão');
      check(session.contentId == null || session.contentId === event.contentId,
        'Conteúdo diferente da sessão');
    }
  };
}
