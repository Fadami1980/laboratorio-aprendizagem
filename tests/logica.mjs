import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as logic from '../sgpa/logica.mjs';
import * as math from '../sgpa/matematica.mjs';
import * as language from '../sgpa/portugues.mjs';
import {planFor} from '../experimental/perfis.mjs';
import {validateAttempt} from '../sgpa/validacao.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../experimental/'+name+'.json',import.meta.url)));
const games=read('catalogo').games.map(({manifest})=>({...manifest,state:'ativo'}));
const manifest=games.find(g=>g.gameId===logic.gameId);
const base=Date.UTC(2026,0,10,12);
const {bank,evaluate,summarizeProgress,selectExercise,recommend}=logic;
// Oráculo manual independente. Não consulta resposta, fórmula ou operação do jogo.
const keys={
  par:[true],ordem:[false],pergunta:[false],aberta:[false],
  primo:[true],dobro:[false],zero:[true],quadrado:[false],
  neg:[false,'¬P'],ambas:[false,'P∧Q'],alguma:[true,'P∨Q'],se:[false,'P→Q'],
  equiv:[true,'P↔Q'],antecedente:[true,'P→Q'],nenhuma:[false,'P∨Q'],diferentes:[false,'P↔Q']
};
function event(item,n=0,bad=false) {
  const [answer,form]=keys[item.exerciseId.slice(3)];
  return {gameId:logic.gameId,gameVersion:'1.0.0',disciplineId:logic.disciplineId,
    sessionId:crypto.randomUUID(),attemptId:crypto.randomUUID(),schemaVersion:1,
    occurredAt:new Date(base+n*1000).toISOString(),helpUsed:false,
    ...evaluate(item,{answer:bad?!answer:answer,form}).evidence};
}
test('P01 · 16 chaves independentes, parcial e estrutura',()=>{
  assert.deepEqual(bank.map(i=>i.exerciseId),Object.keys(keys).map(k=>'rl.'+k));
  for(const item of bank) {
    const good=event(item), wrong=event(item,1,true);
    validateAttempt(good,manifest);validateAttempt(wrong,manifest);
    assert.equal(good.result,'correct');
    const [answer,form]=keys[item.exerciseId.slice(3)];
    assert.equal(wrong.result,form?'partial':'incorrect');
    assert.equal(wrong.score,form?1:0);
    assert.throws(()=>evaluate(item,{}));
    if(form) {
      const miss=evaluate(item,{form:form==='¬P'?'P∧Q':'¬P',answer});
      assert.equal(miss.evidence.score,0);
      assert.deepEqual(miss.evidence.errorTags,['estrutura']);
    }
  }
});
test('Tabela clássica nas linhas VV, VF, FV, FF e sintaxe restrita',()=>{
  const table={'¬P':'FFVV','P∧Q':'VFFF','P∨Q':'VVVF','P→Q':'VFVV','P↔Q':'VFFV'};
  for(const [form,column] of Object.entries(table))
    for(let i=0;i<4;i++) assert.equal(logic.value(form,i<2,i%2===0),column[i]==='V');
  for(const form of ['',null,'P','P→','P¬Q','P∧P','Q→P','P→Q→P','P=Q','!P','P∨Q '])
    assert.throws(()=>logic.value(form,true,false));
});
test('P02/P03 · revisão, erro, autonomia, duração e recuperação',()=>{
  const a=event(bank[0]), b=event(bank[0],1,true);
  const state=(events,hours)=>summarizeProgress(events,new Date(base+hours*3600000));
  assert.equal(state([a],23).topics[0].due,0);
  assert.equal(state([a],24).topics[0].due,1);
  assert.equal(state([a,{...event(bank[0],3600)}],24).topics[0].due,0);
  assert.equal(state([a,b],2).topics[0].retry,1);
  assert.equal(state([a,b,event(bank[0],2)],2).topics[0].retry,0);
  assert.equal(state([{...a,helpUsed:true}],2).topics[0].autonomous.count,0);
  assert.equal(state([],1).activeSeconds,null);
  assert.equal(recommend(state([a,b],2),games)[0].type,'relearning');
  assert.equal(recommend(state([a],24),games)[0].type,'review');
  assert.deepEqual(state([{...a,activeSeconds:1}],2).topics,state([{...a,activeSeconds:600}],2).topics);
});
for(const target of [null,...manifest.contentIds]) test('Variedade e erro persistente · '+target,()=>{
  const eligible=bank.filter(i=>!target||i.contentId===target);
  const rows=[];
  for(let n=0;n<200;n++) {
    const item=selectExercise(summarizeProgress(rows,new Date(base+n*1000)),target);
    assert.ok(eligible.includes(item));
    assert.notEqual(item.exerciseId,rows.at(-1)?.exerciseId);
    rows.push(event(item,n,item===eligible[0]));
  }
  const tail=rows.slice(-80);
  assert.equal(new Set(tail.map(e=>e.exerciseId)).size,eligible.length);
  assert.ok(tail.filter(e=>e.exerciseId===eligible[0].exerciseId).length>=25);
});
test('P05 · quatro perfis independentes no plano e ativação deliberada',()=>{
  // Conservar o cenário e orçamento originais de quatro disciplinas.
  const originalGames=games.filter(g=>!['direito_administrativo','informatica','cartografia'].includes(g.disciplineId));
  assert.equal(originalGames.length,4);
  const history=[event(bank[0])], date=new Date(base);
  for(const profile of [math,language])
    assert.deepEqual(profile.summarizeProgress(history,date),profile.summarizeProgress([],date));
  assert.deepEqual(summarizeProgress([{...history[0],disciplineId:'portugues'}],date),summarizeProgress([],date));
  const core={planning:()=>({availability:{mode:'general',weekly:120,immediate:60},blocks:[]}),
    byContent:id=>history.filter(e=>e.contentId===id)};
  const plan=rows=>planFor(core,read('curriculo').contents,rows,null,date).tasks;
  const before=plan(originalGames.filter(g=>g!==manifest));
  assert.deepEqual(plan(originalGames.map(g=>g===manifest?{...g,state:'inativo'}:g)),before);
  assert.deepEqual(new Set(plan(originalGames).map(t=>t.disciplineId)),new Set(['matematica','portugues','raciocinio_logico','direito_constitucional']));
  assert.deepEqual(plan(originalGames).filter(t=>t.disciplineId!==logic.disciplineId),before);
});
