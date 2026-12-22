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
const games=read('catalogo').games.filter(g=>g.manifest.disciplineId!=='cartografia').map(g=>({...g.manifest,state:'ativo'}));
const manifest=games.find(g=>g.gameId===info.gameId);
const now=Date.UTC(2026,0,1,12),day=86400000;
const {bank,evaluate,summarizeProgress,selectExercise,recommend}=info;
// Chaves por descrição em ordem editorial, independentes da ordem exibida.
const keys={
  base:'sigilo integridade disponibilidade', arquivo:'integridade disponibilidade sigilo',
  servico:'disponibilidade sigilo integridade', entrada:'permissao fatores identidade',
  portal:'identidade permissao fatores', equipe:'fatores identidade permissao',
  propagacao:'virus verme disfarce', mensagens:'manipulacao fraude resgate',
  incidente:'resgate virus verme', isca:'fraude disfarce manipulacao',
  defesas:'copia cifra fatores', perda:'cifra fatores copia', continuidade:'fatores copia cifra'
};
const expected=i=>keys[i.exerciseId.split('.').at(-1)].split(' ');
const answer=([p1,p2,p3])=>({p3,p1,p2});
function row(i,t=0,bad=false,helpUsed=false) {
  const [a,b,c]=expected(i);
  const choices=answer(bad?[b,c,a]:[a,b,c]);
  return {gameId:info.gameId,disciplineId:info.disciplineId,schemaVersion:1,gameVersion:'1.0.0',
    attemptId:crypto.randomUUID(),sessionId:crypto.randomUUID(),occurredAt:new Date(now+t).toISOString(),
    helpUsed,...evaluate(i,choices).evidence};
}
test('P01 · 39 pares e 78 permutações, sem depender da posição',()=>{
  assert.equal(new Set(bank.map(i=>i.exerciseId)).size,13);
  for(const i of bank){
    const [a,b,c]=expected(i);
    assert.equal(i.source.version,'1.0');
    assert.deepEqual(info.shuffled([a,b,c],()=>0),[b,c,a]);
    for(const invalid of [null,{},[a,b,c],answer([a,a,c]),answer([a,b,'?']),{...answer([a,b,c]),extra:a}])
      assert.throws(()=>evaluate(i,invalid));
    for(const order of [[a,b,c],[b,c,a],[c,a,b],[c,b,a],[a,c,b],[b,a,c]]){
      const {evidence:e,feedback}=evaluate(i,answer(order));
      const missed=expected(i).filter((v,k)=>v!==order[k]);
      assert.equal(e.score,3-missed.length);
      assert.equal(e.result,!missed.length?'correct':missed.length===3?'incorrect':'partial');
      assert.deepEqual(e.errorTags,missed.map(k=>'info.'+k));
      for(const k of order) assert.ok(feedback.includes(info.terms[k][0]));
      validateAttempt({...row(i),...e},manifest);
      if(e.result==='partial') assert.equal(summarizeProgress([{...row(i),...e}],new Date(now)).topics.find(t=>t.contentId===i.contentId).retry,1);
    }
  }
});
test('P02/P03 · revisão independente de ajuda e retomada após erro',()=>{
  const i=bank[0],a=row(i),b=row(i,day,true),c=row(i,day+1);
  const summary=(rows,t)=>summarizeProgress(rows,new Date(now+t));
  assert.equal(summary([a],day-1).topics[0].due,0);
  assert.equal(recommend(summary([a],day),games)[0].type,'review');
  assert.equal(summary([a,row(i,day/2)],day).topics[0].due,0);
  assert.equal(summary([a,row(i,day)],day).topics[0].retention.correct,1);
  assert.equal(summary([a,row(i,day,false,true)],day).topics[0].retention.count,0);
  assert.equal(summary([row(i,0,false,true)],day).topics[0].acquired,0);
  assert.equal(recommend(summary([a,b],day),games)[0].type,'relearning');
  const after=summary([c,b,a],day+1).topics[0];
  assert.equal(after.retry,0);
  assert.equal(after.retention.count,1);
  assert.equal(after.retention.correct,0);
  assert.equal(after.accumulated.count,3);
});
test('P04/P05 · tempo descritivo e atualização simulada sem recorreção',()=>{
  const old=bank[0],a=row(old),date=new Date(now),history=[a],copy=structuredClone(history);
  const fast=summarizeProgress([{...a,activeSeconds:1}],date);
  const slow=summarizeProgress([{...a,activeSeconds:600}],date);
  assert.equal(slow.activeSeconds,600);
  assert.deepEqual(fast.topics,slow.topics);
  assert.deepEqual(recommend(fast,games),recommend(slow,games));
  const replacement={...old,exerciseId:'info.s2.base',source:{...old.source,version:'2.0'},
    statement:'Descrição nova.'};
  const catalog=[{...old,active:false},replacement,...bank.slice(1)];
  const current=summarizeProgress(history,date,catalog);
  assert.equal(current.topics[0].accumulated.count,0);
  assert.equal(selectExercise(current,old.contentId).exerciseId,replacement.exerciseId);
  assert.equal(summarizeProgress(history,date).topics[0].accumulated.correct,1);
  assert.deepEqual(history,copy);
  for(const profile of [math,pt,rl,dc,da])
    assert.deepEqual(profile.summarizeProgress(history,date),profile.summarizeProgress([],date));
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
test('P05 · plano de seis disciplinas, ativação e paridade em conta',()=>{
  const local={planning:()=>({blocks:[],availability:{mode:'general',weekly:120,immediate:120}}),byContent:()=>[]};
  const plan=(core,rows)=>planFor(core,read('curriculo').contents,rows,null,new Date(now)).tasks;
  const five=games.filter(g=>g!==manifest),account={...local,outbox:()=>({})};
  assert.deepEqual(plan(account,games),plan(local,games));
  assert.deepEqual(plan(account,games.map(g=>g===manifest?{...g,state:'arquivado'}:g)),
    plan(account,games.filter(g=>g!==manifest)));
  assert.ok(plan(account,games).some(t=>t.gameId===info.gameId));
  assert.deepEqual(plan(local,games.map(g=>g===manifest?{...g,state:'inativo'}:g)),plan(local,five));
  const tasks=plan(local,games);
  assert.deepEqual(tasks.filter(t=>t.gameId!==info.gameId),plan(local,five));
  assert.equal(tasks.filter(t=>t.gameId===info.gameId).length,4);
  assert.equal(new Set(tasks.map(t=>t.disciplineId)).size,6);
});

test('G01/P05 · 60 minutos mantêm as tarefas anteriores e limitam apenas o excedente',()=>{
  const core={planning:()=>({availability:{mode:'general',weekly:120,immediate:60},blocks:[]}),byContent:()=>[]};
  const plan=rows=>planFor(core,read('curriculo').contents,rows,null,new Date(now)).tasks;
  const previous=plan(games.filter(g=>g!==manifest)),all=plan(games);
  assert.deepEqual(all.filter(t=>t.gameId!==info.gameId),previous);
  assert.equal(new Set(all.map(t=>t.disciplineId)).size,5);
  assert.equal(all.reduce((sum,t)=>sum+t.duration,0),3600);
  const withoutLogic=games.filter(g=>g.gameId!==rl.gameId);
  assert.deepEqual(plan(games.map(g=>g.gameId===rl.gameId?{...g,state:'inativo'}:g)),plan(withoutLogic));
  assert.deepEqual(all.filter(t=>t.gameId!==rl.gameId),plan(withoutLogic).slice(0,all.filter(t=>t.gameId!==rl.gameId).length));
});
