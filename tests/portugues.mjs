import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {bank,evaluate,settings,selectExercise,summarizeProgress,recommend,hiato,ditongo} from '../sgpa/portugues.mjs';
import * as math from '../sgpa/matematica.mjs';
import {createCore} from '../sgpa/nucleo.mjs';
import {planFor} from '../experimental/perfis.mjs';

const read=file=>JSON.parse(readFileSync(new URL('../experimental/'+file+'.json',import.meta.url)));
const rows=read('catalogo').games.map(g=>({...g.manifest,state:'ativo'}));
const topics=read('curriculo').contents;
const date=new Date('2026-12-14T12:00:00Z');
const application=bank[0];
const event=(item,response,extra={})=>({schemaVersion:1,attemptId:crypto.randomUUID(),sessionId:crypto.randomUUID(),
  gameId:'port.fon.divisao_silabica',gameVersion:'1.0.0',disciplineId:'portugues',occurredAt:date.toISOString(),
  ...evaluate(item,response).evidence,...extra});

test('Gabarito, cortes possíveis, IDs e identificação conservadora dos erros',()=>{
  const answers=['sa-í-da','cai-xa','sa-ú-de','noi-te','po-e-ta','pau-sa','ba-ú','lei-te'];
  assert.equal(new Set(bank.map(i=>i.exerciseId)).size,16);
  for (const [i,item] of bank.filter(x=>x.bloom==='aplicar').entries()) {
    assert.equal(item.answer,answers[i]);
    assert.equal(item.cuts.includes(item.focus),item.contentId===hiato);
    for(let mask=0;mask<2**(item.word.length-1);mask++) {
      const cuts=Array.from({length:item.word.length-1},(_,k)=>k+1).filter(k=>mask&(1<<(k-1)));
      const {result,errorTags}=evaluate(item,cuts).evidence;
      const answer=[...item.word].map((l,k)=>(cuts.includes(k)?'-':'')+l).join('');
      assert.equal(result==='correct',answer===answers[i]);
      assert.equal(errorTags.length>0,cuts.includes(item.focus)!==item.cuts.includes(item.focus));
    }
  }
  assert.deepEqual(event(application,[3]).errorTags,['hiato_nao_separado']);
  assert.deepEqual(event(application,[2]).errorTags,[]);
  assert.deepEqual(event(bank[2],[2,3]).errorTags,['ditongo_separado']);
});

test('P01 · direta, binária, parcial, ajuda e sem avaliação no mesmo núcleo',()=>{
  const core=createCore();
  for(const manifest of read('catalogo').games.map(r=>r.manifest)) {
    core.register(manifest);core.activate(manifest.gameId);
    const sessionId=core.startSession(manifest.gameId);
    if(manifest.disciplineId==='matematica') {
      core.record({schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:manifest.gameId,
        gameVersion:manifest.gameVersion,disciplineId:'matematica',contentId:'mat.soma',exerciseId:'soma:1:1',
        occurredAt:date.toISOString(),score:1,maxScore:1,result:'correct'});
    } else if(manifest.disciplineId==='portugues') {
      core.record(event(application,[3],{sessionId,helpUsed:true}));
      core.record(event(bank[1],hiato,{sessionId}));
      core.record(event(application,[],{sessionId,result:'ungraded',score:null,maxScore:null,errorTags:[]}));
    } else if(manifest.disciplineId==='raciocinio_logico') {
      core.record({schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:manifest.gameId,
        gameVersion:manifest.gameVersion,disciplineId:manifest.disciplineId,contentId:'rl.proposicao',
        exerciseId:'rl.par',occurredAt:date.toISOString(),score:1,maxScore:1,result:'correct'});
    } else if(manifest.disciplineId==='direito_constitucional') {
      core.record({schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:manifest.gameId,
        gameVersion:manifest.gameVersion,disciplineId:manifest.disciplineId,contentId:'dc.fundamentos',
        exerciseId:'cf88.19881005.soberania',occurredAt:date.toISOString(),score:1,maxScore:1,result:'correct'});
    } else if(manifest.disciplineId==='direito_administrativo') {
      core.record({schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:manifest.gameId,
        gameVersion:manifest.gameVersion,disciplineId:manifest.disciplineId,contentId:'da.combinacao',
        exerciseId:'da.d1.auxilio',occurredAt:date.toISOString(),score:1,maxScore:2,result:'partial'});
    } else if(manifest.disciplineId==='cartografia') {
      core.record({schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:manifest.gameId,
        gameVersion:manifest.gameVersion,disciplineId:'cartografia',contentId:'cartografia.orientacao',
        exerciseId:'cart.v1.norte',occurredAt:date.toISOString(),score:1,maxScore:2,result:'partial'});
    } else {
      assert.equal(manifest.disciplineId,'informatica');
      core.record({schemaVersion:1,sessionId,attemptId:crypto.randomUUID(),gameId:manifest.gameId,
        gameVersion:manifest.gameVersion,disciplineId:manifest.disciplineId,contentId:'info.pilares',
        exerciseId:'info.s1.base',occurredAt:date.toISOString(),score:1,maxScore:3,result:'partial'});
    }
  }
  const s=summarizeProgress(core.byContent(hiato),date);
  assert.equal(core.byContent('rl.proposicao').length,1);
  assert.equal(core.byContent(hiato).length,3);
  assert.equal(core.byContent('mat.soma').length,1);
  assert.equal(core.byContent('dc.fundamentos').length,1);
  assert.equal(core.byContent('da.combinacao').length,1);
  assert.equal(core.byContent('info.pilares').length,1);
  assert.equal(core.byContent('cartografia.orientacao').length,1);
  assert.equal(core.count(),9);
  assert.equal(s.activeSeconds,null);
  assert.deepEqual(s.topics[0].application,{count:1,partial:1,correct:0});
  assert.equal(s.topics[0].concept.correct,1);
  assert.equal(s.topics[1].accumulated.count,0);
  assert.equal(selectExercise(s,ditongo).contentId,ditongo);
});
test('P02/P05 · versão e intervalo de Português independentes da Soma e da velocidade',()=>{
  const now=new Date(+date+86400000);
  const base=[{gameId:'mat.lab.soma',disciplineId:'matematica',contentId:'mat.soma',exerciseId:'soma:1:2',
    occurredAt:date.toISOString(),result:'correct',activeSeconds:3}];
  const events=[...base,event(application,[2,3],{activeSeconds:100})];
  const before=math.summarizeProgress(base,now);
  const standard=summarizeProgress(events,now);
  const variant=summarizeProgress(events,now,{...settings,profileVersion:'port.teste.v2',reviewDays:2});
  assert.equal(standard.topics[0].due,1);
  assert.equal(variant.topics[0].due,0);
  assert.equal(recommend(standard,rows)[0].type,'review');
  assert.equal(recommend(variant,rows)[0].profileVersion,'port.teste.v2');
  assert.deepEqual(math.summarizeProgress(events,now),before);
  assert.deepEqual(math.recommend(math.summarizeProgress(events,now),rows),math.recommend(before,rows));
  assert.equal(summarizeProgress([event(application,[2,3],{activeSeconds:1})],now).topics[0].due,1);
  assert.equal(summarizeProgress([event(application,[2,3],{helpUsed:true})],date).topics[0].retry,1);
});
test('Geral recebe as duas disciplinas sem ultrapassar o limite',()=>{
  const core=createCore();
  const plan=planFor(core,topics,rows,'portugues',date);
  assert.deepEqual(new Set(plan.tasks.map(t=>t.disciplineId)),new Set(['portugues','matematica']));
  assert.ok(plan.tasks.reduce((s,t)=>s+t.duration,0)<=900);
  assert.equal(planFor(core,topics,rows.filter(g=>g.disciplineId==='matematica'),'matematica',date).tasks.length,1);
});

test('Saldo semanal compartilhado sem atribuir tempo de Português à Soma',()=>{
  const events=[event(application,[2,3],{activeSeconds:30})];
  const core={planning:()=>({availability:{mode:'general',weekly:1,immediate:5},blocks:[]}),
    byContent:id=>events.filter(e=>e.contentId===id)};
  const plan=planFor(core,topics,rows,'matematica',date);
  assert.equal(plan.weeklyLeft,30);
  assert.equal(plan.tasks.length,0);
  assert.equal(math.summarizeProgress(events,date).activeSeconds,null);
});

for(const content of [hiato,ditongo,null]) test('Etapa 29 · variedade e recuperação após erros · '+content,()=>{
  const history=[], words=[], ids=[];
  const eligible=bank.filter(i=>!content||i.contentId===content);
  for(let n=0;n<120;n++){
    const item=selectExercise(summarizeProgress(history),content);
    assert.ok(eligible.includes(item));
    assert.notEqual(item.exerciseId,ids.at(-1));
    words.push(item.word);
    ids.push(item.exerciseId);
    const wrong=item.bloom==='aplicar'?[]:item.contentId===hiato?ditongo:hiato;
    history.push(event(item,wrong,{occurredAt:new Date(+date+n*1000).toISOString()}));
  }
  assert.ok(new Set(words.slice(0,12)).size>=4);
  assert.equal(ids[2],ids[0]);
  assert.equal(new Set(ids.slice(-32)).size,eligible.length);
});
for (const content of [null,hiato,ditongo]) test("Etapa 31 · erros concentrados · "+content,()=>{
 const history=[], words=[], target=content===ditongo?'caixa':'saída';
 for(let n=0;n<400;n++){
   const item=selectExercise(summarizeProgress(history,new Date(+date+n*1000)),content);
   const bad=item.word===target;
   const response=item.bloom==='aplicar'?(bad?[]:item.cuts):(bad?(item.contentId===hiato?ditongo:hiato):item.contentId);
   words.push(item.word);
   history.push(event(item,response,{occurredAt:new Date(+date+n*1000).toISOString()}));
 }
 const tail=words.slice(-200);
 const eligible=bank.filter(i=>!content||i.contentId===content);
 assert.deepEqual(new Set(tail),new Set(eligible.map(i=>i.word)));
 assert.ok(tail.filter(word=>word===target).length>=66);
 for(let n=200;n<400;n+=20) assert.ok(new Set(words.slice(n,n+20)).size>=4);
});
