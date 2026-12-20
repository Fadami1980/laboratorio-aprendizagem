import {profile as maps} from '../sgpa/mapas.mjs';
import * as computing from '../sgpa/informatica.mjs';
import * as administrative from '../sgpa/administrativo.mjs';
import * as constitutional from '../sgpa/constitucional.mjs';
import * as logic from '../sgpa/logica.mjs';
import * as math from '../sgpa/matematica.mjs';
import * as portuguese from '../sgpa/portugues.mjs';
import {buildPlan} from '../sgpa/geral.mjs';

export function planFor(core,topics,rows,disciplineId,now=new Date()) {
  const active=rows.filter(r=>r.state==='ativo');
  const {blocks,availability}=core.planning();
  const settings=availability ?? {mode:'general',immediate:15,weekly:420};
  const attempts=topics.flatMap(c=>core.byContent(c.contentId));
  // Registro exclusivo do laboratório anônimo. Perfis de conta expõem a fila.
  const profiles=[math,portuguese,logic];
  if (!('outbox' in core)) profiles.push(constitutional,administrative,computing,maps);
  const recommendations=profiles.flatMap(profile=>
    profile.recommend(profile.summarizeProgress(attempts,now),active))
    .map(r=>({...r,gameIds:r.gameIds.filter(id=>active.some(g=>
      g.gameId===id && g.evaluationProfile===r.profileVersion)),
      reason:r.sampleSize?r.reason:'Não avaliado neste jogo. '+r.reason}));
  const plan=buildPlan({...settings,now,disciplineId,recommendations,attempts,blocks,
    activeIds:active.map(r=>r.gameId)});
  const notes=[];
  if(plan.unassigned) notes.push(plan.unassigned.toLocaleString('pt-BR')+' s no histórico sem semana determinada');
  if(plan.estimated) notes.push('atribuição semanal estimada');
  if(notes.length) plan.weeklyNotice='Saldo provisório · '+notes.join(' · ')+'.';
  return plan;
}
