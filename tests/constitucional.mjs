import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as dc from '../sgpa/constitucional.mjs';
import * as math from '../sgpa/matematica.mjs';
import * as pt from '../sgpa/portugues.mjs';
import * as rl from '../sgpa/logica.mjs';
import {validateAttempt} from '../sgpa/validacao.mjs';
import {planFor} from '../experimental/perfis.mjs';
const read=name=>JSON.parse(readFileSync(new URL('../experimental/'+name+'.json',import.meta.url)));
const games=read('catalogo').games.map(g=>({...g.manifest,state:'ativo'}));
const manifest=games.find(g=>g.gameId===dc.gameId);
const now=Date.UTC(2026,0,1,12);
const day=86400000;
const {bank,evaluate,summarizeProgress,selectExercise,recommend}=dc;

// Chave manual independente da função de avaliação. Não certifica a redação vigente.
const keys={
  soberania:[true,'1º, I','soberania','soberania'],
  pluralismo:[false,'1º, V','objetivos','fundamento'],
  trabalho:[false,'1º, IV','exclui','livre iniciativa'],
  representacao:[false,'1º, parágrafo único','só exerce','diretamente'],
  dignidade:[true,'1º, III','dignidade','fundamento'],
  uniao:[true,'2º','Legislativo','três Poderes'],
  harmonia:[false,'2º','dispensa','conjuntamente'],
  hierarquia:[false,'2º','subordinado','contradiz'],
  dialogo:[true,'2º','dialogam','sem subordinação'],
  desenvolvimento:[true,'3º, II','desenvolvimento','objetivos'],
  cidadania:[false,'1º, II','cidadania','fundamentos'],
  regioes:[true,'3º, III','regiões','desigualdades sociais e regionais'],
  idade:[true,'3º, IV','idade','idade'],
  sociedade:[true,'3º, I','solidária','solidariedade'],
  asilo:[true,'4º, X','asilo','asilo político'],
  igualdade:[false,'4º, V','superioridade','igualdade'],
  conflito:[true,'4º, VII','negociar','solução pacífica'],
  integracao:[false,'4º, parágrafo único','exclusivamente','política, social e cultural']
};
function attempt(i,t=0,correct=true,helpUsed=false) {
  const [answer]=keys[i.exerciseId.split('.').at(-1)];
  return {schemaVersion:1,attemptId:crypto.randomUUID(),sessionId:crypto.randomUUID(),
    gameId:dc.gameId,gameVersion:'1.0.0',disciplineId:dc.disciplineId,
    occurredAt:new Date(now+t).toISOString(),helpUsed,...evaluate(i,correct?answer:!answer).evidence};
}
test('P01 · chaves, explicações e referências individuais',()=>{
  assert.deepEqual(bank.map(i=>i.exerciseId).sort(),Object.keys(keys).map(k=>'cf88.19881005.'+k).sort());
  for(const i of bank) {
    const [answer,art,prompt,why]=keys[i.exerciseId.split('.').at(-1)];
    assert.ok(i.statement.includes(prompt));
    assert.equal(i.article,art);
    assert.ok(i.source.version.includes('05/10/1988'));
    assert.equal(i.answer,answer);
    for(const correct of [true,false]) {
      const row=attempt(i,0,correct);
      validateAttempt(row,manifest);
      assert.equal(row.result,correct?'correct':'incorrect');
      assert.equal(row.score,Number(correct));
      assert.equal(row.errorTags,undefined);
      const {feedback}=evaluate(i,correct?answer:!answer);
      assert.ok(feedback.includes('art. '+art+' ·')&&feedback.includes(why));
      assert.ok(feedback.includes(answer?'— Certo.':'— Errado.'));
    }
    assert.throws(()=>evaluate(i,null));
  }
});
test('P02/P03 · aquisição, revisão, retenção e reaprendizagem',()=>{
  const state=(events,t)=>summarizeProgress(events,new Date(now+t));
  const item=bank[0], a=attempt(item), miss=attempt(item,day,false), retry=attempt(item,day+1);
  const first=state([a],day-1).topics[0];
  assert.equal(first.acquired,1);
  assert.equal(first.due,0);
  assert.equal(first.retention.count,0);
  assert.equal(recommend(state([a],day),games)[0].type,'review');
  assert.equal(state([a,attempt(item,day/2)],day).topics[0].due,0);
  const failed=state([a,miss],day);
  assert.equal(failed.topics[0].retention.count,1);
  assert.equal(failed.topics[0].retention.correct,0);
  assert.equal(recommend(failed,games)[0].type,'relearning');
  const restored=state([retry,miss,a],day+1).topics[0];
  assert.equal(restored.retry,0);
  assert.equal(restored.accumulated.count,3);
  assert.equal(state([a,attempt(item,day)],day).topics[0].retention.correct,1);
  const assisted=state([attempt(item,0,true,true)],day).topics[0];
  assert.equal(assisted.acquired,0);
  assert.equal(assisted.autonomous.count,0);
  assert.equal(assisted.retry,1);
});
test('P04/P05 · lentidão, independência e preservação de edições anteriores',()=>{
  const a=attempt(bank[0]), old={...a,exerciseId:'cf88.anterior.soberania'};
  const rows=[old,a], snapshot=structuredClone(rows), date=new Date(now);
  const fast=summarizeProgress([{...a,activeSeconds:1}],date);
  const slow=summarizeProgress([{...a,activeSeconds:600}],date);
  assert.equal(slow.activeSeconds,600);
  assert.deepEqual(fast.topics,slow.topics);
  assert.deepEqual(recommend(fast,games),recommend(slow,games));
  assert.deepEqual(summarizeProgress(rows,date),summarizeProgress([a],date));
  for(const profile of [math,pt,rl]) assert.deepEqual(profile.summarizeProgress(rows,date),profile.summarizeProgress([],date));
  assert.deepEqual(snapshot,rows);
});
for(const target of [null,...manifest.contentIds]) test('Variedade e retomada · '+target,()=>{
  const eligible=bank.filter(i=>!target||i.contentId===target),events=[];
  for(let k=0;k<180;k++) {
    const item=selectExercise(summarizeProgress(events,new Date(now+k*1000)),target);
    assert.ok(eligible.includes(item));
    assert.notEqual(item.exerciseId,events.at(-1)?.exerciseId);
    events.push(attempt(item,k*1000,item!==eligible[0]));
  }
  const tail=events.slice(-90);
  assert.equal(new Set(tail.map(e=>e.exerciseId)).size,eligible.length);
  assert.ok(tail.filter(e=>e.result==='incorrect').length>=29);
});
test('Plano local, desativação e conta com indicação jurídica',()=>{
  // Conservar o cenário e orçamento originais de quatro disciplinas.
  const originalGames=games.filter(g=>!['direito_administrativo','informatica','cartografia'].includes(g.disciplineId));
  assert.equal(originalGames.length,4);
  const local={planning:()=>({blocks:[],availability:{mode:'general',weekly:120,immediate:60}}),byContent:()=>[]};
  const plan=(core,rows)=>planFor(core,read('curriculo').contents,rows,null,new Date(now)).tasks;
  const three=plan(local,originalGames.filter(g=>g!==manifest));
  const account={...local,outbox:()=>({})};
  assert.deepEqual(plan(account,originalGames),plan(local,originalGames));
  assert.deepEqual(plan(account,originalGames.map(g=>g===manifest?{...g,state:'arquivado'}:g)),three);
  assert.deepEqual(plan(local,originalGames.map(g=>g===manifest?{...g,state:'inativo'}:g)),three);
  assert.equal(plan(local,originalGames).filter(t=>t.gameId===dc.gameId).length,4);
});
