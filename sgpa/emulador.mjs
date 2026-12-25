// Somente Emulator Suite. Não aceita projeto, host ou redirecionamento externos.
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
const documents = 'projects/demo-sgpa/databases/(default)/documents';
const endpoint = 'http://127.0.0.1:8080/v1/'+documents;
import {firestore} from './firestore.mjs';

async function request(url, token, method = 'GET', body) {
  const headers = {'Content-Type':'application/json'};
  if (token) headers.Authorization = 'Bearer '+token;
  const response = await fetch(url,{method,headers,body:JSON.stringify(body),
    redirect:'error',cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(10000)});
  const data = await response.json();
  if (!response.ok) throw Object.assign(Error(data.error?.status ?? 'Falha no emulador'),
    {status:response.status});
  return data;
}

export async function signIn(alias, password, create = false) {
  if (!/^[a-z0-9]+$/.test(alias)) throw Error('Use apenas um apelido fictício');
  const endpoint = create ? 'signUp' : 'signInWithPassword';
  const data = await request(auth+endpoint+'?key=demo-sgpa',null,'POST',
    {email:alias+'@example.invalid',password,returnSecureToken:true});
  return {uid:data.localId,token:data.idToken};
}

export function emulator(identity) {
  return firestore(identity, documents, endpoint, request);
}

export async function resume(token) {
  const data = await request(auth+'lookup?key=demo-sgpa',null,'POST',{idToken:token});
  if (!data.users?.[0]?.localId) throw Error('Entre novamente');
  return {uid:data.users[0].localId,token};
}
