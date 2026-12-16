import { residualEvent } from './tempo.mjs';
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
    manifests: () => [...games.values()].map(g => structuredClone(g.manifest)),
    gameStatus(id) {
      const g = games.get(id);
      return g?.unavailable ?? (!g ? 'ausente' : g.archived ? 'arquivado' : g.active ? 'ativo' : 'inativo');
    },
    discover(manifests, invalid) {
      const found = new Map();
      for (const m of manifests) {
        validateManifest(m);
        check(!found.has(m.gameId), 'ID duplicado');
        found.set(m.gameId,m);
      }
      const before = JSON.stringify([...games]);
      for (const [id, g] of games) {
        const next = found.get(id);
        const changed = next && JSON.stringify(next) !== JSON.stringify(g.manifest);
        const conflict = changed && (next.disciplineId !== g.manifest.disciplineId ||
          next.gameVersion === g.manifest.gameVersion || sessions?.openSession(id));
        g.unavailable = invalid.includes(id) || conflict ? 'incompatível' : !next ? 'ausente' : null;
        if (g.unavailable || changed) g.active = false;
        if (changed && !conflict) g.manifest = structuredClone(next);
      }
      for (const [id,m] of found) {
        if (!games.has(id)) games.set(id,{manifest:structuredClone(m),active:false,unavailable:null});
      }
      return before === JSON.stringify([...games]) ? 'inalterado' : 'atualizado';
    },
    archive(id) {
      const g = game(id);
      check(!g.unavailable && !sessions?.openSession(id),'Encerre a sessão antes de arquivar');
      g.active = false;
      g.archived = true;
    },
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
    applyPreference({gameId,gameVersion,state}) {
      check(['ativo','arquivado'].includes(state),'Preferência inválida');
      const g=games.get(gameId);
      if (!g || g.unavailable || g.manifest.gameVersion!==gameVersion) return;
      g.active=state==='ativo';
      g.archived=!g.active;
    },
    applySession(value,foreign,discardUnconfirmed) {
      sessions.restore(value,foreign,discardUnconfirmed);
      if (value.blockId) {
        check(value.blockId===value.sessionId && value.duration>0 &&
          value.target>=value.duration && value.residual>=0 &&
          value.residual<=value.duration,'Bloco remoto inválido');
        residualEvent(value);
        blocks.set(value.sessionId,structuredClone(value));
      }
    },
    activate(gameId) {
      const g = game(gameId);
      check(!g.unavailable, 'Jogo indisponível');
      g.archived = false;
      g.active = true;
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
      blocks.set(sessionId, {...structuredClone(task),sessionId,residual:0,blockId:sessionId,
        taskId:[task.date,task.disciplineId,task.contentId].join('/')});
      return sessionId;
    },
    finishBlock(id, timing) {
      const residual=timing?.activeSeconds ?? timing;
      check(blocks.has(id) && Number.isFinite(residual) && residual >= 0 &&
        residual <= blocks.get(id).duration, 'Tempo inválido');
      sessions.endSession(id);
      const block=blocks.get(id);
      block.residual=residual;
      if (typeof timing==='object') {
        block.residualV1=JSON.stringify(timing);
        residualEvent(block);
      }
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
