import {initializeApp, initializeAuth, indexedDBLocalPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signOut, onIdTokenChanged} from './sdk.mjs';
import {firestore} from './firestore.mjs';
import {config, owner, authorizedEmail} from './config.mjs';

const project = config.projectId;
if (!authorizedEmail || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    config.authDomain !== project+'.firebaseapp.com' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(owner)) throw Error('Configuração inválida');
const app = initializeApp(config, 'sgpa-oficial-'+project);
const auth = initializeAuth(app, {persistence:indexedDBLocalPersistence});
const documents = 'projects/'+project+'/databases/(default)/documents';
const endpoint = 'https://firestore.googleapis.com/v1/'+documents;
// Apenas uma confirmação de leitura. Nunca persistir o token nesta chave.
// Offline, uma revogação remota só é detectável na reconexão ou na expiração.
const key = 'sgpa-acesso/'+project+'/'+owner;
const probe = endpoint+'/users/'+owner+'/attempts?pageSize=1';
let expires=0, timer, locked=false, listener;
// Vincular a permissão offline à sessão e à validade do token confirmado.
const previouslyAllowed = claims => JSON.stringify([claims.auth_time,claims.exp]);
function deny(message='Acesso não autorizado. Autentique-se novamente.') {
  clearTimeout(timer);
  expires=0;
  try { localStorage.removeItem(key); } catch { /* Bloquear mesmo sem armazenamento. */ }
  if (listener && !locked) {
    locked=true;
    listener(message);
  }
  return Object.assign(Error(message), {status:403});
}
const unavailable = error => error.code==='auth/network-request-failed' ||
  error.name==='TimeoutError' || error instanceof TypeError || error.status>=500;

async function bearer(force=false) {
  const user = auth.currentUser;
  if (locked || !user || user.uid !== owner) throw deny();
  let result;
  try { result=await user.getIdTokenResult(force); }
  catch (error) {
    if (!force && unavailable(error) && (!expires || Date.now()<expires)) throw error;
    throw deny('Sessão não renovada. Entre novamente.');
  }
  const c = result.claims;
  if (locked || user !== auth.currentUser || c.sub !== owner || c.aud !== project ||
      c.email_verified !== true || c.email !== authorizedEmail || user.email !== authorizedEmail ||
      !Number.isFinite(c.auth_time) || !Number.isFinite(c.exp) ||
      c.firebase?.sign_in_provider !== 'google.com') throw deny();
  if (c.exp*1000<=Date.now()) throw deny('Sessão expirada.');
  return result;
}

function checkExpiry() {
  if (!expires || locked) return;
  if (Date.now()>=expires) { deny('Sessão expirada. Entre novamente.'); return; }
  clearTimeout(timer);
  timer=setTimeout(checkExpiry,expires-Date.now());
}

export async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  await signInWithPopup(auth, provider, browserPopupRedirectResolver);
  try { return await resume(); }
  catch (error) { await logout(); throw error; }
}
export function logout() {
  localStorage.removeItem(key);
  return signOut(auth);
}
export function observe(block) {
  listener=block;
  window.addEventListener('storage', e=>{
    if (e.key===key && !e.newValue) deny();
  });
  document.addEventListener('visibilitychange',()=>{
    if (!document.hidden) {
      checkExpiry();
      if (!locked && navigator.onLine) void resume().catch(()=>{});
    }
  });
  onIdTokenChanged(auth, user=>{
    if (user?.uid!==owner) deny();
    else void bearer().catch(()=>{});
  });
}

// Uma escrita recusada pode ser apenas uma disputa de sessão. Confirmar
// a autorização em uma leitura independente antes de bloquear a interface.
async function authorize() {
  let {claims} = await bearer();
  try {
    claims=await request(probe,owner);
    if (locked || auth.currentUser?.uid!==owner) throw deny();
    localStorage.setItem(key,previouslyAllowed(claims));
  } catch (error) {
    if (locked || !unavailable(error) || localStorage.getItem(key)!==previouslyAllowed(claims)) throw error;
  }
  expires=claims.exp*1000;
  checkExpiry();
}
export async function resume(expected=owner) {
  await auth.authStateReady();
  if (expected !== owner) throw deny();
  await authorize();
  return {uid:owner, token:owner};
}

async function request(url, expected, method='GET', body) {
  if (expected !== owner || !url.startsWith(endpoint)) throw deny();
  for (const force of [false,true]) {
    const {token,claims} = await bearer(force);
    const response = await fetch(url, {method, body:JSON.stringify(body),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (response.status === 401 && !force) continue;
    if (response.status===401) throw deny('Sessão recusada após renovação.');
    if (response.status===403) {
      if (url===probe || method==='GET' || url.endsWith(':runQuery') ||
          url.endsWith(':runAggregationQuery')) throw deny();
      await authorize();
    }
    if (!response.ok) throw Object.assign(Error('Falha no Firestore'),{status:response.status});
    if (locked || auth.currentUser?.uid !== owner) throw deny();
    if (url===probe) return claims;
    if (expires && claims.exp*1000>expires) {
      localStorage.setItem(key,previouslyAllowed(claims));
      expires=claims.exp*1000;
      checkExpiry();
    }
    return response.json();
  }
}
export function remote(identity) {
  if (identity.uid !== owner || identity.token !== owner) throw deny();
  return firestore(identity,documents,endpoint,request);
}
