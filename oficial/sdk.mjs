// Empacotar localmente com esbuild. Nenhum script remoto no pacote.
export {initializeApp} from '@firebase/app';
export {initializeAuth, indexedDBLocalPersistence, browserPopupRedirectResolver,
  GoogleAuthProvider, signInWithPopup, signOut, onIdTokenChanged} from '@firebase/auth';
