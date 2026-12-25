import {initializeApp, initializeAuth, indexedDBLocalPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signOut, onIdTokenChanged} from './sdk.mjs';
import {firestore} from './firestore.mjs';
import {config, owner} from './config.mjs';

const project = config.projectId;
if (!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project) ||
    config.authDomain !== project+'.firebaseapp.com' ||
    !/^[A-Za-z0-9_-]{1,128}$/.test(owner)) throw Error('Configuração inválida');
const app = initializeApp(config, 'sgpa-oficial-'+project);
const auth = initializeAuth(app, {persistence:indexedDBLocalPersistence});
const documents = 'projects/'+project+'/databases/(default)/documents';
const endpoint = 'https://firestore.googleapis.com/v1/'+documents;
const denied = () => Object.assign(Error('Identidade não autorizada'), {status:403});

async function bearer(force=false) {
  const user = auth.currentUser;
  if (!user || user.uid !== owner) throw denied();
  const result = await user.getIdTokenResult(force);
  const c = result.claims;
  if (user !== auth.currentUser || c.sub !== owner || c.aud !== project ||
      c.email_verified !== true || !c.email || c.email !== user.email ||
      c.firebase?.sign_in_provider !== 'google.com') throw denied();
  return result.token;
}

export async function login() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({prompt:'select_account'});
  await signInWithPopup(auth, provider, browserPopupRedirectResolver);
  try { return await resume(); }
  catch (error) { await logout(); throw error; }
}
export const logout = () => signOut(auth);
export const observe = fn => onIdTokenChanged(auth, user => fn(user?.uid));
export async function resume(expected=owner) {
  await auth.authStateReady();
  if (expected !== owner) throw denied();
  await bearer();
  // Referência local de identidade, nunca uma credencial persistida pelo SGPA.
  return {uid:owner, token:owner};
}

async function request(url, expected, method='GET', body) {
  if (expected !== owner || !url.startsWith(endpoint)) throw denied();
  for (const force of [false,true]) {
    const token = await bearer(force);
    const response = await fetch(url, {method, body:JSON.stringify(body),
      headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
      credentials:'omit',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000)});
    if (response.status === 401 && !force) continue;
    if (!response.ok) throw Object.assign(Error('Falha no Firestore'),{status:response.status});
    if (auth.currentUser?.uid !== owner) throw denied();
    return response.json();
  }
}
export function remote(identity) {
  if (identity.uid !== owner || identity.token !== owner) throw denied();
  return firestore(identity,documents,endpoint,request);
}
