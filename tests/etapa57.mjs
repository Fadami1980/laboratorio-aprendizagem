import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan} from '../sgpa/geral.mjs';

// Segunda-feira, meia-noite em São Paulo. Deslocamentos em segundos.
const midnight=Date.parse('2026-12-14T03:00:00Z');
const block={sessionId:'a',date:'2026-12-13',target:60};
function event(id,from,to,clockErrorMs=1) {
  return {attemptId:id,sessionId:id,occurredAt:new Date(midnight+to*1000).toISOString(),
    activeSeconds:to-from,spansV1:[midnight/10+from*100,midnight/10+to*100],clockErrorMs};
}
function plan(attempts,offset,blocks=[]) {
  return buildPlan({now:new Date(midnight+offset*1000),weekly:60,immediate:30,
    activeIds:[],recommendations:[],attempts,blocks});
}

test('Virada semanal divide a união, inclusive após reenvio e inversão',()=>{
  const a=event('a',-10,20), b=event('b',-5,25);
  const copy=structuredClone([a,b]);
  for (const events of [[a,b,a],[b,a,b]]) {
    const sun=plan(events,-1),mon=plan(events,100);
    assert.deepEqual([sun.used,mon.used,sun.total,mon.total],[10,25,35,35]);
  }
  assert.deepEqual([a,b],copy);
});

test('Virada diária dentro da semana e margem de erro na fronteira',()=>{
  const e=event('a',86390,86410);
  assert.equal(plan([e],86399).used,10);
  assert.equal(plan([e],86500).used,20);
  const edge=event('b',-4,0,100);
  assert.equal(plan([edge],1).estimated,true);
  assert.equal(plan([edge],1).used,0);
  assert.equal(plan([edge],-1).used,4);
});

test('Referência confiável prevalece sobre a data do bloco',()=>{
  const a=event('a',100,115);
  assert.equal(plan([a],-1,[block]).used,0);
  const mon=plan([a],200,[block]);
  assert.deepEqual([mon.used,mon.estimated],[15,false]);
});

test('Projeção sem data confiável mantém plano e treino sem semana',()=>{
  const a=event('a',100,115,null);
  const sun=plan([a],-1,[block]);
  assert.deepEqual([sun.used,sun.unassigned,sun.planned],[0,15,15]);
  assert.equal(plan([a],200,[block]).used,0);
  for (const now of [-1,200]) {
    const p=plan([a,a],now);
    assert.deepEqual([p.used,p.total,p.unassigned],[0,15,15]);
  }
});

test('Resíduo de interrupção e tentativa simultânea contam só a união',()=>{
  const interrupted={...block,residual:30,residualV1:JSON.stringify(event('a',-15,15))};
  const b=event('b',0,30);
  const sun=plan([b],-1,[interrupted]),mon=plan([b],50,[interrupted]);
  assert.deepEqual([sun.used,mon.used,mon.total],[15,30,45]);
});

test('Datas legadas e registros anteriores aos segmentos permanecem legíveis',()=>{
  const legacy={activeSeconds:4,legacy:{original:{day:'2026-12-13'}}};
  const old={attemptId:'x',activeSeconds:8,occurredAt:'2026-12-14T04:00:00Z'};
  assert.equal(plan([legacy,old],-1).used,4);
  const mon=plan([legacy,old],4000);
  assert.deepEqual([mon.used,mon.total,mon.estimated],[8,12,true]);
});
