import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalog,inventory,search,coverage} from '../sgpa/catalogo.mjs';
import {createCore} from '../sgpa/nucleo.mjs';
import {recommend,summarizeProgress} from '../sgpa/matematica.mjs';
import {buildPlan} from '../sgpa/geral.mjs';

const read = name => JSON.parse(readFileSync(new URL('../experimental/'+name+'.json',import.meta.url)));
const base = read('catalogo').games[0];
const curriculum = read('curriculo');
const game = base.manifest;
const integrated = {...game,gameId:'integrado',contentIds:['mat.soma','mat.subtracao'],title:'Treino'};
function load(core,games) {
  const data = catalog({version:1,games}, curriculum);
  core.discover(data.valid.map(r=>r.manifest),data.errors.map(e=>e.gameId).filter(Boolean));
  return inventory(data,core);
}

test('C01 · descoberta inativa, ativação deliberada e repetição',()=>{
  const core=createCore();
  assert.equal(load(core,[base])[0].state,'inativo');
  assert.throws(()=>core.startSession(game.gameId));
  core.activate(game.gameId);
  assert.equal(load(core,[base])[0].state,'ativo');
});
test('C02 · duplicidades, versão e caminho inválidos ficam em quarentena',()=>{
  const core=createCore();
  const another = {file:'novo.html',manifest:integrated};
  const rows=load(core,[base,another,another,{file:'../a.html',manifest:{...game,gameId:'fora'}},
    {file:'v.html',manifest:{...game,gameId:'velho',protocolVersion:2}}]);
  assert.equal(rows.filter(r=>r.state==='incompatível').length,3);
  assert.equal(rows.filter(r=>r.state==='inativo').length,1);
  assert.throws(()=>catalog({version:1,games:[]},{...curriculum,contents:[...curriculum.contents,...curriculum.contents]}));
  core.activate(game.gameId);
  assert.equal(load(core,[base,base])[0].state,'incompatível');
  assert.throws(()=>core.activate(game.gameId));
});
test('C03 · filtros combinados no mesmo ramo e vários conteúdos',()=>{
  const rows=load(createCore(),[base,{file:'i.html',manifest:integrated}]);
  for (const query of ['ARITMETICA','adicao','operacoes fundamentais','matematica','mentalmente'])
    assert.equal(search(rows,{query}).length,2);
  assert.equal(search(rows,{query:'SUBTRACAO',theme:'Aritmética',state:'inativo'})[0].gameId,'integrado');
  assert.equal(search(rows,{query:'diferenças',content:'Soma'}).length,0);
});
test('C04 · 100 provedores e nova disciplina por dados',()=>{
  const topic={disciplineId:'cartografia',discipline:'Cartografia',theme:'Mapas',subtheme:'Leitura',
    contentId:'cart.escala',content:'Escala',skills:['Interpretar escala']};
  const games=Array.from({length:100},(_,i)=>({file:i+'.html',manifest:{...game,gameId:'cart.'+i,
    contentIds:[topic.contentId],disciplineId:topic.disciplineId}}));
  const core=createCore();
  const data=catalog({version:1,games},{version:1,contents:[topic]});
  core.discover(data.valid.map(r=>r.manifest),[]);
  assert.equal(search(inventory(data,core),{query:'cartografia escala'}).length,100);
});
test('C05 · arquivar, remover, substituir e reativar preserva revisão única',()=>{
  const core=createCore();
  load(core,[base]);
  core.activate(game.gameId);
  const sessionId=core.startSession(game.gameId);
  for (let i=0;i<3;i++) core.record({schemaVersion:1,attemptId:crypto.randomUUID(),sessionId,
    gameId:game.gameId,gameVersion:game.gameVersion,disciplineId:'matematica',contentId:'mat.soma',
    exerciseId:'soma:1:1',occurredAt:'2026-12-10T12:00:00Z',result:'correct',score:1,maxScore:1});
  core.endSession(sessionId);
  core.archive(game.gameId);
  const replacement={file:'i.html',manifest:integrated};
  assert.equal(load(core,[replacement])[0].state,'ausente');
  core.activate(integrated.gameId);
  const now = new Date('2026-12-11T12:00:00Z');
  const summary=()=>summarizeProgress(core.byContent('mat.soma'),now);
  assert.equal(summary().reviews,1);
  assert.equal(load(core,[base,replacement])[0].state,'arquivado');
  core.activate(game.gameId);
  const rows=load(core,[base,replacement]);
  const recommendations=recommend(summary(),rows);
  assert.equal(recommendations[0].gameIds.length,2);
  assert.equal(buildPlan({now,immediate:30,weekly:60,activeIds:rows.map(r=>r.gameId),recommendations}).tasks.length,1);
  assert.equal(core.count(),3);
  assert.equal(summary().reviews,1);
});
test('C06 · lacuna independente do catálogo',()=>{
  const data=catalog({version:1,games:[base]},curriculum);
  const topics=coverage(data.contents,load(createCore(),[base]));
  assert.match(topics.find(t=>t.content==='Hiato').alternative,/teoria/);
});
