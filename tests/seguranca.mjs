// Executar só contra os emuladores demo-sgpa em 127.0.0.1.
import assert from 'node:assert/strict';
import { signIn, emulator } from '../sgpa/emulador.mjs';

const uid = ()=>crypto.randomUUID();
const signup = ()=>signIn('lab'+uid().replaceAll('-',''),uid(),true);
const owner = await signup(), other = await signup();
const event = {schemaVersion:1,attemptId:uid(),sessionId:uid(),gameId:'lab',
  gameVersion:'1.0.0',disciplineId:'teste',exerciseId:'item',contentId:'teste.item',
  result:'correct',score:1,maxScore:1,occurredAt:new Date().toISOString()};
const service = emulator(owner);
await assert.rejects(service.put(event),{status:403});
const seed={gameId:event.gameId,sessionId:event.sessionId,claim:uid(),state:'ativa',
  residual:0,contentId:null,blockId:null};
const seedKey='sessions/'+seed.sessionId;
const lease=await service.writeEntity({key:seedKey,value:seed});
event.claim=seed.claim;
await assert.rejects(service.put({...event,claim:uid()}),{status:403});
assert.deepEqual(await service.put(event),event);
assert.deepEqual(await service.list(),[event]);
const url = 'http://127.0.0.1:8080/v1/projects/demo-sgpa/databases/(default)/documents/users/'+owner.uid+'/attempts/';
async function raw(id,token,method,fields) {
  const headers = {'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer '+token;
  return fetch(url+id,{method,headers,body:fields ? JSON.stringify({fields}) : undefined});
}
const fields = (await (await raw(event.attemptId,owner.token,'GET')).json()).fields;
async function denied(id,token,method,body) {
  const response = await raw(id,token,method,body);
  assert.equal(response.status,403);
  assert.equal((await response.json()).error.status,'PERMISSION_DENIED');
}
for (const token of [null,other.token]) {
  await denied(event.attemptId,token,'GET');
  const id=uid();
  await denied(id,token,'PATCH',{...fields,attemptId:{stringValue:id}});
}
console.log('S01 S02 OK');
for (const invalid of [{score:{integerValue:'5'}},{uid:{stringValue:owner.uid}},
  {attemptId:{stringValue:uid()}},{schemaVersion:{integerValue:'2'}},{gameId:{stringValue:''}}]) {
  const id=uid();
  await denied(id,owner.token,'PATCH',{...fields,attemptId:{stringValue:id},...invalid});
}
await denied(event.attemptId,owner.token,'PATCH',{...fields,exerciseId:{stringValue:'outro'}});
await denied(event.attemptId,owner.token,'DELETE');
assert.deepEqual(await service.list(),[event]);
console.log('S03 imutabilidade OK');

await service.writeEntity({key:seedKey,revision:lease.revision,value:{...seed,state:'encerrada'}});
await assert.rejects(service.put({...event,attemptId:uid()}),{status:403});
assert.deepEqual(await service.put(event),event);
const sid=uid(), key='sessions/'+sid;
const session={sessionId:sid,claim:sid,gameId:'lab',contentId:null,blockId:null,state:'ativa',residual:0};
const pref={gameId:'lab',gameVersion:'1.0.0',state:'ativo'};
const write=(value,revision=null)=>service.writeEntity({key,value,revision});
const forbidden=p=>assert.rejects(p,{status:403});
const active=await write(session);
const game=await service.writeEntity({key:'preferences/lab',value:pref});
for (const token of [null,other.token]) {
  for (const [path,doc] of [[key,active],['preferences/lab',game]]) {
    const id='../'+path;
    await denied(id,token,'GET');
    const data=await (await raw(id,owner.token,'GET')).json();
    await denied(id,token,'PATCH',data.fields);
    await denied(id,owner.token,'DELETE');
  }
}
await forbidden(service.writeEntity({key:'preferences/lab',revision:game.revision,value:{...pref,state:'auto'}}));
for(const delta of [{gameId:'outro'},{claim:uid()},{residual:-1},{taskId:'fake'}])
  await forbidden(write({...session,...delta},active.revision));
const paused=await write({...session,state:'pausada'},active.revision);
const race=await Promise.allSettled([1,2].map(()=>write({...session,claim:uid()},paused.revision)));
assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
const winner=race.find(r=>r.status==='fulfilled').value;
const end=await write({...winner.value,state:'encerrada'},winner.revision);
await forbidden(write(winner.value,end.revision));
console.log('Sessão exclusiva, encerramento, preferência e isolamento OK');

// Registro de backup. A regra vincula a emissão à conta e ao horário do servidor.
const bid=uid(), digest='a'.repeat(64), path='../backups/'+bid;
await service.registerBackup(bid,digest);
await service.verifyBackup(bid,digest);
await assert.rejects(service.verifyBackup(bid,'b'.repeat(64)),/divergente/);
const original=(await (await raw(path,owner.token,'GET')).json()).fields;
await denied(path,null,'GET');
await denied(path,other.token,'GET');
await denied(path,owner.token,'DELETE');
await denied(path,owner.token,'PATCH',{...original,sha256:{stringValue:'b'.repeat(64)}});
for (const token of [other.token,owner.token]) {
  const fake=uid();
  await denied('../backups/'+fake,token,'PATCH',{...original,backupId:{stringValue:fake},
    uid:{stringValue:other.uid},registeredAt:{timestampValue:'2020-01-01T00:00:00Z'}});
}
await service.verifyBackup(bid,digest);
console.log('S01–S03 · registro de backup protegido contra leitura cruzada, falsificação e alteração');
