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
// Preservar o cenário anterior de cinco disciplinas.
const games=read('catalogo').games.filter(g=>!['informatica','cartografia'].includes(g.manifest.disciplineId)).map(g=>({...g.manifest,state:'ativo'}));
const manifest=games.find(g=>g.gameId===da.gameId);
const now=Date.UTC(2026,0,1,12),day=86400000;
const {bank,evaluate,summarizeProgress,selectExercise,recommend}=da;
const options={margem:['Vinculado','Discricionário'],alcance:['Geral','Individual'],
  formacao:['Simples','Complexo','Composto']};
// Oráculo manual separado da rubrica e da ordem dos itens.
const keys={
  unica:{margem:0},escolha:{margem:1},certificado:{margem:0},revogacao:{margem:1},
  aberto:{alcance:0},plural:{alcance:1},visitantes:{alcance:0},bolsa:{alcance:1},
  orgao:{formacao:0},fusao:{formacao:1},controle:{formacao:2},
  conselho:{formacao:0},conjunta:{formacao:1},visto:{formacao:2},
  auxilio:{margem:0,alcance:1},horario:{margem:1,alcance:0},
  licenca:{alcance:1,formacao:1},tarifa:{margem:0,formacao:0}
};
const expected=i=>keys[i.exerciseId.split('.').at(-1)];
function row(i,t=0,bad=false,helpUsed=false) {
  const choices=Object.fromEntries(Object.entries(expected(i)).map(([k,v])=>
    [k,options[k][bad?(v+1)%options[k].length:v]]));
  return {gameId:da.gameId,disciplineId:da.disciplineId,schemaVersion:1,gameVersion:'1.0.0',
    attemptId:crypto.randomUUID(),sessionId:crypto.randomUUID(),occurredAt:new Date(now+t).toISOString(),
    helpUsed,...evaluate(i,choices).evidence};
}
test('P01 · 18 chaves e todas as combinações válidas de resposta',()=>{
  assert.deepEqual(bank.map(i=>i.exerciseId).sort(),Object.keys(keys).map(k=>'da.d1.'+k).sort());
  for(const i of bank) {
    const key=expected(i);
    assert.deepEqual(i.criteria,Object.keys(key));
    assert.equal(i.source.version,'1.0');
    assert.ok(['compreender','aplicar'].includes(i.bloom));
    assert.ok(i.statement&&i.why);
    assert.throws(()=>evaluate(i,{}));
    assert.throws(()=>evaluate(i,{margem:'Geral'}));
    const responses=Object.keys(key).reduce((rows,k)=>rows.flatMap(r=>options[k].map(v=>({...r,[k]:v}))),[{}]);
    for(const response of responses) {
      const {evidence:e,feedback}=evaluate(i,response);
      const wrong=Object.keys(key).filter(k=>response[k]!==options[k][key[k]]);
      assert.equal(e.maxScore,Object.keys(key).length);
      assert.equal(e.score,e.maxScore-wrong.length);
      assert.equal(e.result,!wrong.length?'correct':wrong.length===e.maxScore?'incorrect':'partial');
      assert.deepEqual(e.errorTags,wrong.map(k=>'da.'+k));
      for(const k of Object.keys(key)) assert.ok(feedback.includes(options[k][key[k]]));
      validateAttempt({...row(i),...e},manifest);
    }
  }
});
test('Fonte normativa pontual e distinção entre principal, acessório e fusão',()=>{
  const get=id=>bank.find(i=>i.exerciseId==='da.d1.'+id);
  assert.deepEqual(bank.filter(i=>i.norm),[get('revogacao')]);
  assert.match(get('revogacao').norm,/9.784\/1999, art. 53/);
  assert.match(get('revogacao').statement,/direitos adquiridos/);
  assert.match(get('revogacao').why,/doutrinária/);
  assert.match(get('conselho').why,/um só órgão/);
  assert.match(get('visto').why,/acessório/);
  assert.match(get('fusao').statement,/se fundem/);
  assert.match(get('plural').why,/determinadas/);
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
  const replacement={...old,exerciseId:'da.d2.unica',source:{...old.source,version:'2.0'},
    statement:'Hipótese nova com escolha legal.',key:{margem:'Discricionário'}};
  const catalog=[{...old,active:false},replacement,...bank.slice(1)];
  const current=summarizeProgress(history,date,catalog);
  assert.equal(current.topics[0].accumulated.count,0);
  assert.equal(selectExercise(current,old.contentId).exerciseId,replacement.exerciseId);
  assert.equal(summarizeProgress(history,date).topics[0].accumulated.correct,1);
  assert.deepEqual(history,copy);
  for(const profile of [math,pt,rl,dc])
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
test('P05 · plano de cinco disciplinas, ativação e paridade em conta',()=>{
  const local={planning:()=>({blocks:[],availability:{mode:'general',weekly:120,immediate:90}}),byContent:()=>[]};
  const plan=(core,rows)=>planFor(core,read('curriculo').contents,rows,null,new Date(now)).tasks;
  const four=games.filter(g=>g!==manifest),account={...local,outbox:()=>({})};
  assert.deepEqual(plan(account,games),plan(local,games));
  assert.deepEqual(plan(account,games.map(g=>g===manifest?{...g,state:'arquivado'}:g)),
    plan(account,games.filter(g=>g!==manifest)));
  assert.ok(plan(account,games).some(t=>t.gameId===da.gameId));
  assert.deepEqual(plan(local,games.map(g=>g===manifest?{...g,state:'inativo'}:g)),plan(local,four));
  const tasks=plan(local,games);
  assert.deepEqual(tasks.filter(t=>t.gameId!==da.gameId),plan(local,four));
  assert.equal(tasks.filter(t=>t.gameId===da.gameId).length,4);
  assert.equal(new Set(tasks.map(t=>t.disciplineId)).size,5);
});

test('G01/P05 · 60 minutos mantêm as tarefas anteriores e limitam apenas o excedente',()=>{
  const core={planning:()=>({availability:{mode:'general',weekly:120,immediate:60},blocks:[]}),byContent:()=>[]};
  const plan=rows=>planFor(core,read('curriculo').contents,rows,null,new Date(now)).tasks;
  const previous=plan(games.filter(g=>g!==manifest)),all=plan(games);
  assert.deepEqual(all.filter(t=>t.gameId!==da.gameId),previous);
  assert.equal(new Set(all.map(t=>t.disciplineId)).size,5);
  assert.equal(all.reduce((sum,t)=>sum+t.duration,0),3600);
  const withoutLogic=games.filter(g=>g.gameId!==rl.gameId);
  assert.deepEqual(plan(games.map(g=>g.gameId===rl.gameId?{...g,state:'inativo'}:g)),plan(withoutLogic));
  assert.deepEqual(all.filter(t=>t.gameId!==rl.gameId),plan(withoutLogic).slice(0,all.filter(t=>t.gameId!==rl.gameId).length));
});

test('P01/P03 · parcial não inicia aquisição nem conta como acerto integral',()=>{
  const item=bank.find(i=>i.exerciseId==='da.d1.auxilio');
  const partial={...row(item),...evaluate(item,{margem:'Vinculado',alcance:'Geral'}).evidence};
  const summary=summarizeProgress([partial],new Date(now+day));
  const t=summary.topics.find(topic=>topic.contentId===item.contentId);
  assert.equal(t.retry,1);
  assert.equal(t.acquired,0);
  assert.equal(t.due,0);
  assert.equal(t.application.partial,1);
  assert.equal(t.accumulated.correct,0);
  assert.deepEqual(t.errors,{'da.alcance':1});
  assert.equal(recommend(summary,games).find(r=>r.contentId===t.contentId).type,'relearning');
});
