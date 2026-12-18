import assert from "node:assert/strict";
import {emulator,signIn} from '../sgpa/emulador.mjs';
const id=()=>crypto.randomUUID();
const auth=await signIn('lab'+id().replaceAll('-',''),id(),true);
const a=emulator(auth), b=emulator(auth);
const sid=id(),key='sessions/'+sid;
let active=await a.writeEntity({key,value:{gameId:'lab',contentId:null,blockId:null,state:'ativa',sessionId:sid,claim:sid,residual:0}});
for(let i=0;i<25;i++){
 const paused=await a.writeEntity({key,revision:active.revision,value:{...active.value,state:'pausada'}});
 await Promise.all([a.entities(),b.entities()]);
 const race=await Promise.allSettled([a,b].map(e=>e.writeEntity({key,revision:paused.revision,value:{...paused.value,state:'ativa',claim:id()}})));
 assert.equal(race.filter(r=>r.status==="fulfilled").length,1);
 const loser=race.findIndex(x=>x.status==='rejected');
 active=race[1-loser].value;
 const seen=(await [a,b][loser].entities()).get(key);
 console.log("Disputa",i+1,race[loser].reason.status,paused.revision,active.revision,seen.revision);
 assert.notEqual(active.revision,paused.revision);
 assert.equal(seen.revision,active.revision);
 assert.deepEqual(seen.value,active.value);
}

// Isolar uma leitura incremental desatualizada depois da rejeição.
// O lote e o conflito são reais no emulador. Somente a releitura é retida.
const {reconcile}=await import('../sgpa/replicacao.mjs');
const paused=await a.writeEntity({key,revision:active.revision,value:{...active.value,state:'pausada'}});
const winner=await a.writeEntity({key,revision:paused.revision,value:{...paused.value,state:'ativa',claim:id()}});
const pending={key,revision:paused.revision,generation:1,dirty:true,
  value:{...paused.value,state:'ativa',claim:id()}};
const core={refresh:async()=>{},entities:()=>[pending],outbox:()=>({pending:[]})};
let reads=0;
const delayed={...b,entities:async()=>++reads<=2?new Map([[key,paused]]):b.entities()};
await assert.rejects(reconcile(core,delayed),error=>[403,409,412].includes(error.status));
assert.equal(reads,2);
const conflict=await reconcile(core,delayed);
assert.equal(conflict.current.revision,winner.revision);
assert.equal(conflict.local.revision,paused.revision);
assert.equal(conflict.local.dirty,true);
console.log('Leitura antiga simulada: conflito explícito no reenvio, pendência preservada.');
