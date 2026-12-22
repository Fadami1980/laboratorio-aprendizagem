import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createCore} from '../sgpa/nucleo.mjs';
import {buildPlan} from '../sgpa/geral.mjs';
import {planFor} from '../experimental/perfis.mjs';
import {legacyCommands,legacyReplay} from '../sgpa/migracao.mjs';
import {genericProfile} from '../sgpa/generico.mjs';
import * as math from '../sgpa/matematica.mjs';
import * as pt from '../sgpa/portugues.mjs';
import * as logic from '../sgpa/logica.mjs';
import * as dc from '../sgpa/constitucional.mjs';
import * as da from '../sgpa/administrativo.mjs';
import * as info from '../sgpa/informatica.mjs';
import {profile as maps} from '../sgpa/mapas.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../experimental/'+name+'.json',import.meta.url)));
const topics=read('curriculo').contents;
const games=read('catalogo').games.map(row=>row.manifest);
const profiles=[math,pt,logic,dc,da,info,maps];
const now=new Date('2026-12-15T12:00:00Z');
const active=g=>({...g,state:'ativo'});
const sum={contentId:'mat.soma',exerciseId:'soma:1:1'};

function record(core,g,item,correct,count=1) {
  const sessionId=core.startSession(g.gameId);
  for(let k=0;k<count;k++) core.record({
    schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:g.gameId,gameVersion:g.gameVersion,
    disciplineId:g.disciplineId,contentId:item.contentId,exerciseId:item.exerciseId,
    occurredAt:correct?'2026-12-01T12:00:00Z':'2026-12-10T12:00:00Z',
    score:Number(correct),maxScore:1,result:correct?'correct':'incorrect',rubricVersion:1,helpUsed:false
  });
  core.endSession(sessionId);
}

// O substituto usa o mesmo exercício. Para os perfis fechados, simula-se
// um segundo jogo registrado com o adaptador genérico já existente.
function substitute(profile,manifest,item) {
  const gameId='novo.'+manifest.gameId;
  const game={...manifest,gameId};
  if([math,pt,logic].includes(profile)) {
    const scope=profile===pt?{...pt.settings,gameId}:gameId;
    return {game,provider:{recommend:profile.recommend,
      summarizeProgress:rows=>profile.summarizeProgress(rows,now,scope)}};
  }
  game.evaluationProfile='generico.v1';
  const provider=genericProfile({disciplineId:game.disciplineId,gameId,
    labels:{[item.contentId]:'Conteúdo fictício'},
    editions:[{...item,active:true,parts:[{key:'A',options:['A','B']}]}]});
  return {game,provider};
}

for(const profile of profiles) test('C05 · avaliação voluntária e restauração · '+profile.gameId,()=>{
  const core=createCore(),a=games.find(g=>g.gameId===profile.gameId);
  const item=profile===math?sum:profile.bank[0];
  const {game:b,provider}=substitute(profile,a,item);
  const history=()=>core.byContent(item.contentId);
  const summary=()=>profile.summarizeProgress(history(),now);
  const rows=()=>core.manifests().map(g=>({...g,state:core.gameStatus(g.gameId)}));
  const tasks=()=>planFor(core,topics,rows(),null,now).tasks.filter(t=>t.contentId===item.contentId);
  const suggest=()=>provider.recommend(provider.summarizeProgress(history(),now),rows())
    .find(r=>r.contentId===item.contentId);

  core.discover([a],[]);
  core.activate(a.gameId);
  assert.match(tasks()[0].reason,/Não avaliado neste jogo/);
  record(core,a,item,true,profile===math?3:1);
  const original=history(),prior=summary(),review=tasks();
  assert.equal(review.length,1);
  assert.equal(review[0].type,'review');
  core.discover([structuredClone(a)],[]); // CSS sem alteração no manifesto
  assert.equal(core.gameStatus(a.gameId),'ativo');
  const patch={...a,gameVersion:'1.0.1',title:a.title+' · novo visual'};
  core.discover([patch],[]);
  assert.equal(core.gameStatus(a.gameId),'inativo');
  core.activate(a.gameId);
  assert.deepEqual(tasks(),review);
  assert.deepEqual(summary(),prior);

  core.archive(a.gameId);
  assert.equal(core.gameStatus(a.gameId),'arquivado');
  assert.deepEqual(tasks(),[]);
  core.discover([b],[]);
  assert.equal(core.gameStatus(a.gameId),'ausente');
  assert.equal(core.gameStatus(b.gameId),'inativo');
  core.activate(b.gameId);
  assert.deepEqual(tasks(),[]); // sem registro no planejamento do laboratório
  assert.deepEqual(profile.recommend(prior,[active(b)]),[]);
  const fresh=suggest();
  assert.equal(fresh.type,'acquisition');
  assert.equal(fresh.sampleSize,0);
  assert.equal(fresh.confidence,'unknown');
  assert.deepEqual(fresh.gameIds,[b.gameId]);
  assert.deepEqual(history(),original);
  record(core,b,item,false);
  assert.equal(suggest().type,'relearning');
  assert.equal(suggest().sampleSize,1);
  const both=history();
  assert.deepEqual(both.slice(0,-1),original);

  core.discover([patch,b],[]);
  assert.equal(core.gameStatus(a.gameId),'arquivado');
  core.activate(a.gameId);
  assert.deepEqual(summary(),prior);
  assert.deepEqual(tasks(),review);
  const recommendations=[...profile.recommend(summary(),rows()),suggest()];
  for(const order of [recommendations,recommendations.slice().reverse()]) {
    const plan=buildPlan({now,immediate:120,weekly:120,activeIds:[a.gameId,b.gameId],recommendations:order});
    assert.equal(plan.tasks.filter(t=>t.contentId===item.contentId).length,1);
  }
  core.archive(b.gameId);
  assert.deepEqual(tasks(),review);
  assert.deepEqual(history(),both);
  const incompatible={...patch,gameVersion:'2.0.0',evaluationProfile:'outro.v2'};
  core.discover([incompatible],[]);
  core.activate(a.gameId);
  assert.deepEqual(tasks(),[]);
  assert.deepEqual(history(),both);
});

test('C05 · Soma, integrado e operações legadas compartilham somente a Soma aprovada',async()=>{
  const core=createCore(),a=games.find(g=>g.gameId===math.gameId);
  const b={...a,gameId:'integrado',contentIds:['mat.soma','mat.subtracao']};
  const snapshot={version:1,enabled:{},statuses:{},goal:5,days:2,selected:0,plan:null,
    items:{'soma:1:1':{stage:0,hits:2,errors:0,due:'2026-12-01',last:1}},
    events:['soma','operacoes'].map((gameId,i)=>({gameId,id:'soma:1:1',op:'soma',label:'1 + 1',
      ok:true,seconds:1,at:Date.UTC(2026,11,1,12,i),day:'2026-12-01'}))};
  const legacy=(await legacyCommands(JSON.stringify(snapshot))).slice(1).map(([,args])=>args[0]);
  const copy=structuredClone(legacy);
  core.discover([a,b],[]);
  core.activate(a.gameId);
  record(core,a,sum,true);
  const history=()=>[...legacy,...core.byContent(sum.contentId)];
  core.archive(a.gameId);
  core.activate(b.gameId);
  const due=math.summarizeProgress(history(),now,b.gameId);
  assert.equal(due.reviews,1);
  assert.equal(due.attempts,3);
  assert.deepEqual(math.recommend(due,[active(b)])[0].gameIds,['integrado']);
  record(core,b,sum,false);
  const restored=math.summarizeProgress(history(),now);
  assert.equal(restored.relearn,1);
  assert.equal(restored.attempts,4);
  assert.equal(math.summarizeProgress(history(),now,'independente').attempts,0);
  assert.deepEqual(legacy,copy);
});

test('C05 · as quatro operações mantêm as chaves compartilhadas na migração e releitura',async()=>{
  const ops=['soma','subtracao','multiplicacao','divisao'];
  const snapshot={version:1,enabled:{},statuses:{},goal:5,days:2,selected:0,plan:null,items:{},events:[]};
  for(const op of ops) {
    const id=op+':2:1';
    snapshot.items[id]={stage:0,hits:2,errors:0,due:'2026-12-01',last:1};
    for(const gameId of [op,'operacoes']) snapshot.events.push({
      gameId,id,op,label:op+' 2 e 1',ok:true,seconds:2,day:'2026-12-01',
      at:Date.UTC(2026,11,1,12,snapshot.events.length)
    });
  }
  const rows=[],replay=legacyReplay(e=>rows.push(e));
  for(const [method,args] of await legacyCommands(JSON.stringify(snapshot))) replay[method](...args);
  replay.complete();
  assert.deepEqual(rows.map(e=>e.legacy.original),snapshot.events);
  assert.equal(new Set(rows.map(e=>e.attemptId)).size,8);
  for(const op of ops) {
    const pair=rows.filter(e=>e.contentId==='mat.'+op);
    assert.deepEqual(pair.map(e=>e.gameId),[op,'operacoes']);
    assert.ok(pair.every(e=>e.exerciseId===op+':2:1'));
  }
  assert.equal(math.summarizeProgress(rows,now).attempts,2);
  assert.equal(math.summarizeProgress(rows,now,'independente').attempts,0);
});

for(const profile of profiles) test('Conta · avaliador e planejamento · '+profile.gameId,()=>{
  const manifest=games.find(g=>g.gameId===profile.gameId);
  const game=active(manifest);
  const core={outbox:()=>({}),planning:()=>({blocks:[]}),byContent:()=>[]};
  const summary=profile.summarizeProgress([],now);
  const wrong={...game,evaluationProfile:'incompativel.v1'};
  assert.deepEqual(profile.recommend(summary,[wrong]),[]);
  assert.deepEqual(planFor(core,topics,[wrong],null,now).tasks,[]);
  const tasks=planFor(core,topics,[game],null,now).tasks;
  assert.ok(tasks.length);
  assert.equal(new Set(tasks.map(t=>t.contentId)).size,tasks.length);
  assert.ok(tasks.every(t=>t.gameId===game.gameId && game.contentIds.includes(t.contentId)));
  assert.deepEqual(planFor(core,topics,[{...game,state:'arquivado'}],null,now).tasks,[]);
});
