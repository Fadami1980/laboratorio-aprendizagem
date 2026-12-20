import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeProgress, selectExercise, recommend} from '../sgpa/matematica.mjs';

const date = n => new Date(Date.UTC(2026,0,1+n,15));
const event = (n=0, result='correct', exerciseId='soma:1:2') => ({
  gameId:'mat.lab.soma', disciplineId:'matematica', contentId:'mat.soma', exerciseId, sessionId:'s',
  result, occurredAt:date(n).toISOString(), activeSeconds:2
});
const initial = [event(),event(),event()];
const games = [{disciplineId:'matematica', contentIds:['mat.soma'], capabilities:['directed'],
  estimatedMinutes:5, gameId:'mat.lab.soma', evaluationProfile:'mat.soma.v2_1'}];

test('Sem evidência, sem tempo e zero de precisão são distintos', () => {
  const empty = summarizeProgress([event(0,'ungraded'), {...event(),contentId:'outro'}]);
  assert.equal(empty.recent.rate,null);
  assert.equal(empty.items.size,0);
  const error = summarizeProgress([{...event(0,'incorrect'),activeSeconds:null}]);
  assert.equal(error.accumulated.rate,0);
  assert.equal(error.activeSeconds,null);
  assert.equal(error.relearn,1);
});

test('Últimas 50, acumulado e tempo sem dupla contagem', () => {
  const s = summarizeProgress([event(0,'incorrect'), ...Array.from({length:50},()=>event())]);
  assert.equal(s.attempts,51);
  assert.equal(s.accumulated.rate,50/51);
  assert.equal(s.recent.rate,1);
  assert.equal(s.activeSeconds,102);
});

test('Aquisição e revisão antecipada não avançam o vencimento', () => {
  assert.equal(summarizeProgress(initial.slice(1),date(0)).acquired,0);
  const first = summarizeProgress(initial,date(0));
  assert.equal(first.acquired,1);
  assert.equal(first.due,0);
  assert.deepEqual(summarizeProgress([...initial,event()],date(0)).items,first.items);
});

test('Revisões devidas e intervalos da v2.1', () => {
  const attempts = [...initial];
  let n = 0;
  for (const days of [1,6,14,24,45,90,90]) {
    n += days;
    assert.equal(summarizeProgress(attempts,date(n-1)).reviews,0);
    assert.equal(summarizeProgress(attempts,date(n)).reviews,1);
    attempts.push(event(n));
  }
});

test('Erro reinicia aquisição e três acertos recuperam o exercício', () => {
  const failed = [...initial,event(1),event(2,'incorrect')];
  const s = summarizeProgress(failed,date(2));
  assert.equal(s.acquired,0);
  assert.equal(s.due,1);
  assert.equal(recommend(s,games)[0].type,'relearning');
  failed.push(event(2),event(2));
  assert.equal(summarizeProgress(failed,date(2)).acquired,0);
  assert.equal(summarizeProgress([...failed,event(2)],date(2)).acquired,1);
});

test('Prioriza devidos, evita recentes e seleciona inéditos', () => {
  const bank = [{id:'soma:1:2'},{id:'soma:1:3'}];
  assert.equal(selectExercise(bank,initial,'nova',date(1)),bank[0]);
  assert.equal(selectExercise(bank,initial,'s',date(1)),bank[1]);
  assert.equal(selectExercise(bank,initial,'nova',date(0)),bank[1]);
});

test('Recomendação justificada só com provedor disponível', () => {
  const s = summarizeProgress(initial,date(1));
  assert.deepEqual(recommend(s,[]),[]);
  const [r] = recommend(s,games);
  assert.equal(r.type,'review');
  assert.ok(r.reason && r.urgency===1 && r.minutesSuggested===5);
  assert.deepEqual(r.gameIds,['mat.lab.soma']);
  assert.equal(recommend(summarizeProgress([]),games)[0].confidence,'unknown');
});
