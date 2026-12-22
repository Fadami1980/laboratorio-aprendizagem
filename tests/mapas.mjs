import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as da from '../sgpa/administrativo.mjs';
import * as math from '../sgpa/matematica.mjs';
import * as pt from '../sgpa/portugues.mjs';
import * as rl from '../sgpa/logica.mjs';
import * as dc from '../sgpa/constitucional.mjs';
import {validateAttempt} from '../sgpa/validacao.mjs';
import {planFor} from '../experimental/perfis.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../experimental/'+name+'.json',import.meta.url)));
import * as info from '../sgpa/informatica.mjs';
import {profile,config} from '../sgpa/mapas.mjs';
import {genericProfile} from '../sgpa/generico.mjs';
import {catalog,inventory,search} from '../sgpa/catalogo.mjs';
import {createCore} from '../sgpa/nucleo.mjs';

const games=read('catalogo').games.map(g=>({...g.manifest,state:'ativo'}));
const manifest=games.find(g=>g.gameId===profile.gameId);
const now=Date.UTC(2026,0,1,12),day=86400000;
const {bank,evaluate,summarizeProgress,selectExercise,recommend}=profile;
const keys={
  norte:['Norte','Leste'],oeste:['Oeste','Sul'],sul:['Sul','Norte'],
  bairro:['100 m','200 m'],cidade:['200 m','600 m'],regiao:['500 m','1 500 m'],
  ponte:['Escola','Praça'],vale:['Hospital','Escola'],margem:['Praça','Hospital']
};
const expected=i=>keys[i.exerciseId.split('.').at(-1)];
function row(i,t=0,bad=false,helpUsed=false) {
  const choices=bad?expected(i).slice().reverse():expected(i);
  return {gameId:profile.gameId,disciplineId:profile.disciplineId,schemaVersion:1,gameVersion:'1.0.0',
    attemptId:crypto.randomUUID(),sessionId:crypto.randomUUID(),occurredAt:new Date(now+t).toISOString(),
    helpUsed,...evaluate(i,choices).evidence};
}
test('P01 · gabaritos editoriais, geometria e todas as combinações',()=>{
  assert.equal(bank.length,9);
  const direction=({x,y})=>x===150?(y<90?'Norte':'Sul'):(x<150?'Oeste':'Leste');
  for(const i of bank) {
    const {a,b,ratio,steps,unit,sites}=i.figure;
    const key=expected(i);
    assert.equal(i.source.version,'1.0');
    if(a) {
      for(const p of [a,b]) assert.notEqual(p.x===150,p.y===90);
      assert.deepEqual([direction(a),direction(b)],key);
    } else if(sites) {
      assert.deepEqual(sites.map(s=>({circle:'Praça',cross:'Hospital',square:'Escola'})[s]),key);
    } else {
      assert.equal(ratio/100,unit);
      assert.deepEqual(key.map(k=>parseInt(k.replace(' ',''))),[unit,unit*steps]);
    }
    for(const invalid of [null,[],[key[0]],['?',key[1]],key.concat(key)])
      assert.throws(()=>evaluate(i,invalid));
    for(const x of i.parts[0].options) for(const y of i.parts[1].options) {
      const {evidence:e,feedback}=evaluate(i,[x,y]);
      const score=Number(x===key[0])+Number(y===key[1]);
      assert.equal(e.score,score);
      assert.equal(e.result,['incorrect','partial','correct'][score]);
      for(const k of key) assert.ok(feedback.includes(k));
      validateAttempt({...row(i),...e},manifest);
    }
  }
});

test('C01/C04 · descoberta e reutilização por disciplina fictícia fora do núcleo',()=>{
  const data=catalog(read('catalogo'),read('curriculo')),core=createCore();
  core.discover(data.valid.map(g=>g.manifest),[]);
  assert.equal(search(inventory(data,core),{query:'Cartografia'})[0].state,'inativo');
  assert.equal(profile.kind,'genérico');
  const other={...config,disciplineId:'ficticia',gameId:'teste.outro'};
  const generic=genericProfile(other);
  const game={...manifest,disciplineId:other.disciplineId,gameId:other.gameId};
  core.discover([game],[]);
  core.activate(game.gameId);
  const sessionId=core.startSession(game.gameId);
  core.record({...row(bank[0]),gameId:game.gameId,disciplineId:game.disciplineId,sessionId});
  const rows=core.byContent(bank[0].contentId);
  assert.equal(generic.summarizeProgress(rows).topics[0].accumulated.correct,1);
  assert.equal(summarizeProgress(rows).topics[0].accumulated.count,0);
});
test('P02/P03 · recuperação, revisão e dica',()=>{
  const item=bank[0],a=row(item),b=row(item,day,true);
  const summary=(events,t)=>summarizeProgress(events,new Date(now+t));
  assert.equal(summary([a],day-1).topics[0].due,0);
  assert.equal(recommend(summary([a],day),games)[0].type,'review');
  assert.equal(summary([row(item,0,false,true)],day).topics[0].retry,1);
  assert.equal(recommend(summary([a,b],day),games)[0].type,'relearning');
  assert.equal(summary([row(item,day+1),b,a],day+1).topics[0].retry,0);
});
test('P04/P05 · tempo, histórico e troca de edição',()=>{
  const old=bank[0],event=row(old),history=[event],copy=structuredClone(history),date=new Date(now);
  const fast=summarizeProgress([{...event,activeSeconds:1}],date);
  const slow=summarizeProgress([{...event,activeSeconds:600}],date);
  assert.deepEqual(fast.topics,slow.topics);
  assert.deepEqual(recommend(fast,games),recommend(slow,games));
  const replacement={...old,exerciseId:'cart.v2.norte',source:{...old.source,version:'2.0'}};
  const updated=genericProfile({...config,editions:[{...old,active:false},replacement,...bank.slice(1)]});
  const current=updated.summarizeProgress(history,date);
  assert.equal(current.topics[0].accumulated.count,0);
  assert.equal(updated.selectExercise(current,old.contentId),replacement);
  assert.equal(summarizeProgress(history,date).topics[0].accumulated.correct,1);
  for(const other of [math,pt,rl,dc,da,info])
    assert.deepEqual(other.summarizeProgress(history,date),other.summarizeProgress([],date));
  assert.deepEqual(history,copy);
});
for(const target of [null,...manifest.contentIds]) test('Variedade após esgotamento · '+target,()=>{
  const eligible=bank.filter(i=>!target||i.contentId===target),events=[];
  for(let k=0;k<240;k++) {
    const item=selectExercise(summarizeProgress(events,new Date(now+k*1000)),target);
    assert.ok(eligible.includes(item));
    assert.notEqual(item.exerciseId,events.at(-1)?.exerciseId);
    events.push(row(item,k*1000,item===eligible[0]));
  }
  const tail=events.slice(-120);
  assert.equal(new Set(tail.map(e=>e.exerciseId)).size,eligible.length);
  assert.ok(tail.filter(e=>e.result==='incorrect').length>=39);
});
test('P05 · plano de sete disciplinas, ativação e paridade em conta',()=>{
  const local={planning:()=>({blocks:[],availability:{mode:'general',weekly:120,immediate:120}}),byContent:()=>[]};
  const plan=(core,rows)=>planFor(core,read('curriculo').contents,rows,null,new Date(now)).tasks;
  const six=games.filter(g=>g!==manifest),account={...local,outbox:()=>({})};
  assert.deepEqual(plan(account,games),plan(local,games));
  assert.deepEqual(plan(account,games.map(g=>g===manifest?{...g,state:'arquivado'}:g)),
    plan(account,games.filter(g=>g!==manifest)));
  assert.ok(plan(account,games).some(t=>t.gameId===profile.gameId));
  assert.deepEqual(plan(local,games.map(g=>g===manifest?{...g,state:'inativo'}:g)),plan(local,six));
  const tasks=plan(local,games);
  assert.deepEqual(tasks.filter(t=>t.gameId!==profile.gameId),plan(local,six));
  assert.equal(tasks.filter(t=>t.gameId===profile.gameId).length,3);
  assert.equal(new Set(tasks.map(t=>t.disciplineId)).size,7);
});
