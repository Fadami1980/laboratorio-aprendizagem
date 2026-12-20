import test from 'node:test';
import assert from 'node:assert/strict';
import {buildPlan} from '../sgpa/geral.mjs';
import {planFor} from '../experimental/perfis.mjs';

const monday=Date.parse('2026-12-14T03:00:00Z');
const date=s=>new Date(monday+s*1000);
const block={sessionId:'p',date:'2026-12-13',target:60};
const event=(id,start,end,error)=>({sessionId:'p',attemptId:id,activeSeconds:end-start,
  occurredAt:date(end).toISOString(),spansV1:[monday/10+start*100,monday/10+end*100],clockErrorMs:error});
const plan=(attempts,now=200,blocks=[])=>buildPlan({now:date(now),immediate:10,weekly:60,
  recommendations:[],activeIds:[],attempts,blocks});

test('Plano de domingo não data execução incerta nem altera o saldo',()=>{
  const a=event('x',100,130,null);
  for(const now of [-1,200]){
    const p=plan([a,a],now,[block]);
    assert.deepEqual([p.total,p.used,p.unassigned,p.weeklyLeft],[30,0,30,3600]);
  }
  const core={planning:()=>({blocks:[block]}),byContent:()=>[a]};
  assert.match(planFor(core,[{contentId:'x'}],[],null,date(200)).weeklyNotice,/Saldo provisório.*30 s/);
});

test('Referência confirmada prevalece independentemente dos IDs e da ordem',()=>{
  for(const [x,y] of [['a','z'],['z','a']]){
    const a=event(x,100,130,null),b=event(y,100,130,1);
    for(const rows of [[a,b],[b,a,b]]){
      const p=plan(rows);
      assert.deepEqual([p.total,p.used,p.unassigned],[30,30,0]);
    }
  }
});

test('Sobreposição parcial só confirma o trecho coberto',()=>{
  const a=event('a',50,150,null),b=event('b',80,100,2);
  const p=plan([a,b]);
  assert.deepEqual([p.total,p.used,p.unassigned],[100,20,80]);
});

test('Referências antigas incompatíveis na virada deixam só o conflito sem semana',()=>{
  const a={attemptId:'a',activeSeconds:20,occurredAt:date(-5).toISOString()};
  const b={attemptId:'b',activeSeconds:20,occurredAt:date(5).toISOString()};
  for(const events of [[a,b],[b,a]]){
    const sun=plan(events,-1),mon=plan(events);
    assert.deepEqual([sun.used,mon.used,mon.unassigned,mon.total],[10,10,10,30]);
  }
});

test('Execução confirmada prevalece sobre plano de outro dia ou semana',()=>{
  for(const start of [100,86500]){
    const a=event('a',start,start+30,1);
    assert.equal(plan([a],-1,[block]).used,0);
    assert.equal(plan([a],start+60,[block]).used,30);
    if(start>86400) assert.equal(plan([a],200,[{...block,date:'2026-12-14'}]).used,0);
  }
});

test('Resíduo sem data de execução mantém o progresso e a duração',()=>{
  const p=plan([],-1,[{...block,residual:45}]);
  assert.deepEqual([p.total,p.planned,p.used,p.unassigned],[45,45,0,45]);
});

test('Menor margem evita incerteza artificial na fronteira semanal',()=>{
  const precise=event('z',1,10,2),broad=event('a',1,10,2000);
  assert.equal(plan([broad]).estimated,true);
  for(const rows of [[precise,broad],[broad,precise]]) {
    const p=plan(rows);
    assert.deepEqual([p.used,p.estimated,p.unassigned],[9,false,0]);
  }
});
