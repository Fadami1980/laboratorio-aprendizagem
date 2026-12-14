// Somente Emulator Suite. Não aceita projeto, host ou redirecionamento externos.
const auth = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:';
const documents = 'projects/demo-sgpa/databases/(default)/documents';
const endpoint = 'http://127.0.0.1:8080/v1/'+documents;
const root = endpoint+'/users/';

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

function encode(v, key) {
  if (v == null) return {nullValue:null};
  if (key === 'occurredAt') return {timestampValue:v};
  if (Array.isArray(v)) return {arrayValue:{values:v.map(x=>encode(x))}};
  if (typeof v === 'boolean') return {booleanValue:v};
  if (typeof v === 'string') return {stringValue:v};
  if (!Number.isFinite(v)) throw Error('Campo não suportado');
  return Number.isSafeInteger(v) ? {integerValue:String(v)} : {doubleValue:v};
}
const documentBody = data => ({fields:Object.fromEntries(Object.entries(data)
  .map(([key,value])=>[key,encode(value,key)]))});
function decode(v) {
  if ('timestampValue' in v) return new Date(v.timestampValue).toISOString();
  if ('integerValue' in v) return Number(v.integerValue);
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(decode);
  return Object.values(v)[0];
}
const unpack = doc => Object.fromEntries(Object.entries(doc.fields).map(([k,v])=>[k,decode(v)]));

export function emulator({uid,token}) {
  if (!/^[a-zA-Z0-9_-]+$/.test(uid)) throw Error('Conta inválida');
  const base = root+uid+'/';
  return {
    async put(event) {
      const url = base+'attempts/'+encodeURIComponent(event.attemptId);
      try {
        return unpack(await request(url+'?currentDocument.exists=false',token,'PATCH',documentBody(event)));
      } catch (error) {
        if (![400,403,409].includes(error.status)) throw error;
        // Uma confirmação perdida só é recuperada se a evidência for idêntica.
        try { return unpack(await request(url,token)); }
        catch { throw error; }
      }
    },
    async list() {
      const events = [];
      let page = '';
      do {
        const data = await request(base+'attempts?pageSize=100&pageToken='+encodeURIComponent(page),token);
        events.push(...(data.documents ?? []).map(unpack));
        page = data.nextPageToken;
      } while (page);
      return events;
    },
    async entities() {
      const docs=new Map();
      for (const collection of ['preferences','sessions']) {
        let page='';
        do {
          const data=await request(base+collection+'?pageSize=100&pageToken='+encodeURIComponent(page),token);
          for (const doc of data.documents ?? []) {
            const key=collection+'/'+doc.name.split('/').at(-1);
            docs.set(key,{value:unpack(doc),revision:doc.updateTime});
          }
          page=data.nextPageToken;
        } while (page);
      }
      return docs;
    },
    async writeEntity({key,value,revision}) {
      if (!/^(sessions|preferences)\/[a-z0-9._:-]+$/.test(key)) throw Error('Caminho inválido');
      const update={name:documents+'/users/'+uid+'/'+key,...documentBody(value)};
      const currentDocument=revision ? {updateTime:revision} : {exists:false};
      const result=await request(endpoint+':commit',token,'POST',{writes:[{update,currentDocument}]});
      return {value:unpack(update),revision:result.writeResults[0].updateTime};
    },
    async settings() {
      try {
        const doc = await request(base+'settings/plan',token);
        return {value:unpack(doc),revision:doc.updateTime};
      } catch (error) {
        if (error.status === 404) return {value:null,revision:null};
        throw error;
      }
    },
    async configure(value,revision) {
      const update = {name:documents+'/users/'+uid+'/settings/plan', ...documentBody(value)};
      const currentDocument = revision ? {updateTime:revision} : {exists:false};
      const data = await request(endpoint+':commit',token,'POST',{writes:[{update,currentDocument}]});
      return {value:unpack(update),revision:data.writeResults[0].updateTime};
    }
  };
}

export async function resume(token) {
  const data = await request(auth+'lookup?key=demo-sgpa',null,'POST',{idToken:token});
  if (!data.users?.[0]?.localId) throw Error('Entre novamente');
  return {uid:data.users[0].localId,token};
}
