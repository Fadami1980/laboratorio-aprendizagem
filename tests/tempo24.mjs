import test from 'node:test';
import assert from 'node:assert/strict';
import {activeClock,activeTime,validSpans} from '../sgpa/tempo.mjs';
import {buildPlan} from '../sgpa/geral.mjs';

const origin=Date.parse('2026-12-14T12:00:00Z');
function sample(id,ranges,skew=0,online=true) {
  const clock=activeClock(online ? {origin,rtt:10,at:0} : null,origin+skew);
  for(const [a,b] of ranges) clock.add(a,b);
  return {attemptId:id,sessionId:id,...clock.evidence(ranges.at(-1)[1])};
}

test('M02 · pausa de 15 s, outra tarefa durante a pausa, sem alterar evidências',()=>{
  const a=sample('a',[[0,15000],[30000,45000]]);
  const b=sample('b',[[15000,30000]]);
  const copy=structuredClone(a);
  assert.equal(a.activeSeconds,30);
  assert.equal(activeTime([b,a,a]),45);
  assert.equal(buildPlan({now:new Date(origin),weekly:10,immediate:5,recommendations:[],
    activeIds:[],attempts:[a,b]}).used,45);
  assert.deepEqual(a,copy);
});

test('D06 · sobreposição parcial, relógios defasados, ordem de chegada e duplicata',()=>{
  const a=sample('a',[[0,30000]],3600000);
  const b=sample('b',[[15000,45000]],-3600000);
  assert.equal(activeTime([a,b]),45);
  assert.equal(activeTime([b,a,b]),45);
  assert.equal(activeTime([a,{...a,attemptId:'c'}]),30);
  assert.equal(a.clockErrorMs,6);
  assert.equal(sample('d',[[0,1000]],0,false).clockErrorMs,null);
  assert.equal(sample('e',[[60000,62000]]).clockErrorMs,null);
});

test('Segmentos corrompidos ou inconsistentes são recusados',()=>{
  const a=sample('a',[[0,30000]]);
  assert.ok(validSpans(a));
  for (const spansV1 of [[0],[10,0],[1,2001,1001,2001],[],[1,1.5]])
    assert.equal(validSpans({...a,spansV1}),false);
});

test('G03 · a questão interrompida não duplica segundos de outro bloco',()=>{
  const residual=sample('b',[[15000,45000]]);
  const plan=buildPlan({now:new Date(origin),weekly:10,immediate:5,recommendations:[],
    activeIds:[],attempts:[sample('a',[[0,30000]])],blocks:[{sessionId:'b',disciplineId:'m',
      contentId:'c',date:'2026-12-14',target:60,residual:30,residualV1:JSON.stringify(residual)}]});
  assert.equal(plan.used,45);
  assert.equal(plan.planned,15);
});

for (const shift of [-50000, -2000, 50000]) test('M02/G03 · recuperação com desvio de '+shift+' ms',()=>{
  const saved=sample('original',[[0,4200]]);
  const copy=structuredClone(saved);
  const reference=origin+4200+shift;
  const clock=activeClock({origin:reference,rtt:10,at:0},reference,saved);
  clock.add(0,3000);
  assert.equal(clock.elapsed(),7.2);
  clock.add(0,3000);
  clock.add(18000,19000);
  const event={attemptId:'novo',...clock.evidence(19000)};
  assert.equal(event.activeSeconds,8.2);
  assert.deepEqual(saved,copy);
  assert.deepEqual(event.spansV1.slice(0,2),saved.spansV1);
  assert.equal(event.spansV1[4]-event.spansV1[3],1500);
  assert.ok(validSpans(event));
  assert.equal(event.clockErrorMs,shift<0?null:6);
  assert.equal(activeTime([event,event]),8.2);
  const again=activeClock(null,origin-90000,event);
  again.add(0,3000);
  assert.equal(again.elapsed(),11.2);
  assert.ok(validSpans(again.evidence(3000)));
});

for(const shift of [-60000,-3200,60000]) for(const draft of [false,true]) {
  test('Etapa 35 · projeção '+shift+' ms · rascunho '+draft,()=>{
    const previous=sample('a',[[0,4200]]);
    const original=structuredClone(previous);
    const reference=origin+4200+shift;
    const clock=activeClock({origin:reference,at:0,rtt:10},reference,
      draft?previous:null,0,origin+4200);
    clock.add(0,1000);
    clock.add(16000,18000);
    const current={attemptId:'b',...clock.evidence(18000)};
    assert.ok(validSpans(current));
    assert.equal(current.clockErrorMs,shift<0?null:6);
    assert.equal(current.activeSeconds,draft?7.2:3);
    const rows=draft?[current]:[previous,current];
    // 4,2 + 1 + 2. A cópia simultânea de outro aparelho não acrescenta tempo.
    assert.equal(activeTime([...rows,{...current,attemptId:'c'}]),7.2);
    assert.deepEqual(previous,original);
  });
}
