import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan} from '../sgpa/geral.mjs';
import {recommend,summarizeProgress} from '../sgpa/matematica.mjs';

const now = '2026-12-14T15:00:00Z';
const a = {disciplineId:'a',contentId:'c',type:'review',reason:'Revisar',minutesMin:2,
  minutesSuggested:8,minutesMax:10,gameIds:['x'],urgency:0.6};
const b = {...a,disciplineId:'b',gameIds:['y'],urgency:0.8};
const plan = options => buildPlan({now, immediate:30,weekly:60,activeIds:['x','y'],
  recommendations:[a,b],...options});
const block = {...a,sessionId:'s',date:'2026-12-14',target:480};
const event = {attemptId:'id',sessionId:'s',activeSeconds:120,occurredAt:now};

for (const immediate of [5,15,30,60,120]) {
  test('G01 · '+immediate+' minutos sem repetição artificial', () => {
    const {tasks} = plan({immediate,weekly:150,recommendations:[a,b,b]});
    assert.equal(tasks.reduce((n,t)=>n+t.duration,0),Math.min(16,immediate)*60);
    assert.equal(tasks[0].disciplineId,'b');
    assert.ok(tasks.every(t=>t.reason && t.duration>=120 && t.duration<=480));
  });
}
test('G01 · sem tarefas ou sem saldo',()=>{
  for (const c of [{weekly:0},{immediate:1},{recommendations:[]},{activeIds:[]}])
    assert.deepEqual(plan(c).tasks,[]);
});
test('G01 · semana local e teto semanal',()=>{
  const old = {...event,attemptId:'old',occurredAt:'2026-12-14T01:00:00Z'};
  const r = plan({weekly:5,attempts:[old,event,event]});
  assert.equal(r.used,120);
  assert.equal(r.tasks[0].duration,180);
});
test('G02 · disciplina única, histórico livre sem crédito de tarefa',()=>{
  const attempts = [{...event,sessionId:'livre'}];
  const r = plan({mode:'discipline',disciplineId:'a',attempts,blocks:[block]});
  assert.deepEqual(r.tasks.map(t=>t.disciplineId),['a']);
  assert.equal(r.planned,0);
  assert.equal(r.used,120);
  assert.deepEqual(plan({mode:'free',attempts}).tasks,[]);
});
test('G03 · interrupção, mudança de tempo e jogo indisponível',()=>{
  const data = {attempts:[event,event],blocks:[{...block,residual:30}],activeIds:['x']};
  assert.equal(plan(data).tasks[0].duration,330);
  assert.equal(plan({...data,immediate:5}).tasks[0].duration,150);
  assert.equal(plan({...data,immediate:2}).tasks.length,0);
  assert.equal(plan({...data,activeIds:['y']}).history[0].done,150);
  assert.equal(plan({...data,activeIds:['y']}).tasks[0].gameId,'y');
});
test('G03 · conclusão preservada mesmo após troca de recomendação',()=>{
  const blocks = [block,{...block,sessionId:'s2',residual:360}];
  const r = plan({attempts:[event],blocks,recommendations:[{...a,type:'acquisition'}]});
  assert.equal(r.tasks.length,0);
  assert.equal(r.history[0].completed,true);
  assert.equal(r.planned,480);
});
test('G02 · evidência ausente difere de resposta errada',()=>{
  const provider = {disciplineId:'matematica',contentIds:['mat.soma'],capabilities:['directed'],
    estimatedMinutes:5,gameId:'mat.lab.soma',evaluationProfile:'mat.soma.v2_1'};
  const task = events => plan({activeIds:[provider.gameId],recommendations:recommend(summarizeProgress(events,now),[provider])}).tasks[0];
  assert.equal(task([]).sampleSize,0);
  const error = task([{...event,gameId:provider.gameId,disciplineId:'matematica',contentId:'mat.soma',exerciseId:'soma:1:2',result:'incorrect'}]);
  assert.equal(error.sampleSize,1);
  assert.equal(error.type,'relearning');
});

test('Metas concorrentes preservam conclusão e suspendem nova alocação',()=>{
  const blocks=[block,{...block,sessionId:'z',target:120}];
  const calculate=rows=>plan({blocks:rows,attempts:[event,event]});
  const result=calculate(blocks);
  assert.deepEqual(result,calculate([...blocks].reverse()));
  assert.equal(result.planned,120);
  assert.equal(result.history.length,1);
  assert.equal(result.history[0].completed,true);
  assert.deepEqual(result.history[0].conflictingTargets,[120,480]);
  assert.ok(!result.tasks.some(t=>t.disciplineId==='a'));
});
