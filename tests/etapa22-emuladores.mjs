// Exclusivamente demo-sgpa, Authentication e Firestore locais.
import assert from 'node:assert/strict';
import {signIn,emulator} from '../sgpa/emulador.mjs';

const id = () => crypto.randomUUID();
const identity = await signIn('lab'+id().replaceAll('-',''),id(),true);
const a=emulator(identity), b=emulator(identity);
const start = service => {
  const sessionId=id();
  const value={gameId:'lab',contentId:null,blockId:null,state:'ativa',sessionId,claim:sessionId,residual:0};
  return service.writeEntity({key:'sessions/'+sessionId,value});
};
const race=await Promise.allSettled([start(a),start(b)]);
assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
const active=race.find(r=>r.status==='fulfilled').value;
const key='sessions/'+active.value.sessionId;
assert.equal((await b.entities()).get(key).value.state,'ativa');
await a.writeEntity({key,revision:active.revision,value:{...active.value,state:'pausada'}});
assert.equal((await b.entities()).get(key).value.state,'pausada');
const next=await start(b);
assert.equal([...(await a.entities()).values()].filter(r=>r.value.state==='ativa').length,1);

const push = occurredAt => a.put({schemaVersion:1,attemptId:id(),sessionId:next.value.sessionId,claim:next.value.claim,
  gameId:'lab',gameVersion:'1.0.0',disciplineId:'teste',exerciseId:'item',contentId:'teste.item',
  result:'correct',score:1,maxScore:1,occurredAt});
const saved=[];
const save=async rows=>saved.push(...rows);
await push('2026-12-14T15:00:00.000Z');
await assert.rejects(b.pull(async()=>{throw Error('interrupção')}),/interrupção/);
await b.pull(save);
await b.pull(save);
assert.equal(saved.length,1);
await push('2026-12-14T14:00:00.000Z');
await b.pull(save);
assert.equal(saved.length,2);
for(let i=0;i<100;i++) await push('2026-12-14T16:00:00.000Z');
await b.pull(save);
assert.equal(new Set(saved.map(e=>e.attemptId)).size,102);
assert.equal(saved.length,102);
console.log('Disputa com IDs diferentes, liberação, interrupção, inserção tardia e paginação OK');
