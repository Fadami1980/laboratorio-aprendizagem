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
  const parent = base.slice(0,-1);
  let clock;
  async function query(structuredQuery) {
    const start=performance.now();
    const rows=await request(parent+':runQuery',token,'POST',{structuredQuery});
    const end=performance.now(), server=Date.parse(rows[0]?.readTime);
    if (Number.isFinite(server) && (!clock || end-start < clock.rtt || end-clock.at>60000))
      clock={origin:server-(start+end)/2,rtt:end-start,at:end};
    return rows;
  }
  async function verifyBackup(id,sha256) {
    const doc=await request(base+'backups/'+id,token);
    const record=unpack(doc);
    if (record.uid!==uid || record.backupId!==id || record.version!==1 ||
        record.sha256!==sha256 || !doc.fields.registeredAt?.timestampValue)
      throw Error('Registro de backup divergente');
  }
  const seen = new Set();
  const cache = new Map(), since = new Map();
  async function changes(collection) {
    const from = [{collectionId:collection}];
    const timestampValue = since.get(collection);
    const order = fieldPath => ({field:{fieldPath},direction:'ASCENDING'});
    const spec = {from,limit:100,orderBy:[order('__name__')]};
    if (timestampValue) {
      spec.where={fieldFilter:{field:{fieldPath:'updatedAt'},op:'GREATER_THAN_OR_EQUAL',
        value:{timestampValue}}};
      spec.orderBy.unshift(order('updatedAt'));
    }
    let firstRead;
    for (;;) {
      const rows = await query(spec);
      firstRead ??= rows[0]?.readTime;
      const docs = rows.filter(r=>r.document).map(r=>r.document);
      for (const doc of docs) {
        const key = collection+'/'+doc.name.split('/').at(-1);
        const value = unpack(doc);
        delete value.updatedAt;
        cache.set(key,{value,revision:doc.updateTime});
      }
      if (docs.length < spec.limit) break;
      const last=docs.at(-1), values=[{referenceValue:last.name}];
      if (timestampValue) values.unshift(last.fields.updatedAt);
      spec.startAt={values,before:false};
    }
    // Só avançar depois da última página. Incluir o milissegundo limítrofe.
    if (firstRead) since.set(collection,new Date(firstRead).toISOString());
  }
  return {
    clock:()=>clock && {...clock},
    verifyBackup,
    async registerBackup(id,sha256) {
      const update={name:documents+'/users/'+uid+'/backups/'+id,
        ...documentBody({uid,backupId:id,version:1,sha256})};
      const writes=[{update,currentDocument:{exists:false},updateTransforms:[
        {fieldPath:'registeredAt',setToServerValue:'REQUEST_TIME'}
      ]}];
      await request(endpoint+':commit',token,'POST',{writes});
      await verifyBackup(id,sha256);
    },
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
    // A coleção é imutável e não permite exclusão. Só contar IDs cuja
    // persistência local já terminou. Uma inserção tardia força reconciliação.
    async pull(save) {
      const from = [{collectionId:'attempts'}];
      const response = await request(parent+':runAggregationQuery',token,'POST',{
        structuredAggregationQuery:{structuredQuery:{from},aggregations:[{alias:'total',count:{}}]}
      });
      const total = Number(response.find(r=>r.result)?.result.aggregateFields.total.integerValue);
      if (!Number.isSafeInteger(total)) throw Error('Contagem indisponível');
      if (seen.size === total) return;
      const persist = async batch => {
        const fresh = batch.filter(e=>!seen.has(e.attemptId));
        if (fresh.length) await save(fresh);
        for (const e of fresh) seen.add(e.attemptId);
      };
      if (seen.size && total > seen.size && total-seen.size <= 100) {
        const rows = await query({from,limit:total-seen.size,
          orderBy:[{field:{fieldPath:'occurredAt'},direction:'DESCENDING'}]});
        await persist(rows.filter(r=>r.document).map(r=>unpack(r.document)));
        if (seen.size === total) return;
      }
      if (total < seen.size) seen.clear();
      let page = '';
      do {
        const data = await request(base+'attempts?pageSize=100&pageToken='+encodeURIComponent(page),token);
        await persist((data.documents ?? []).map(unpack));
        page = data.nextPageToken;
      } while (page);
      if (seen.size < total) throw Error('Sincronização incompleta');
    },
    async entities() {
      for (const collection of ['preferences','sessions']) await changes(collection);
      return new Map(cache);
    },
    async writeEntity({key,value,revision}) {
      if (!/^(sessions|preferences)\/[a-z0-9._:-]+$/.test(key)) throw Error('Caminho inválido');
      const update={name:documents+'/users/'+uid+'/'+key,...documentBody(value)};
      const currentDocument=revision ? {updateTime:revision} : {exists:false};
      const writes=[{update,currentDocument,updateTransforms:[
        {fieldPath:'updatedAt',setToServerValue:'REQUEST_TIME'}
      ]}];
      if (key.startsWith('sessions/')) {
        const path='locks/'+value.gameId;
        let lock;
        try { lock=await request(base+encodeURI(path),token); }
        catch (error) { if (error.status!==404) throw error; }
        const holder=lock?.fields.sessionId.stringValue;
        const active=value.state==='ativa';
        if (active && holder && holder!==value.sessionId)
          throw Object.assign(Error('Jogo em uso em outro dispositivo'),{status:409});
        if (active || holder===value.sessionId) {
          writes.push({
            update:{name:documents+'/users/'+uid+'/'+path,
              ...documentBody({sessionId:active ? value.sessionId : null})},
            currentDocument:lock ? {updateTime:lock.updateTime} : {exists:false}
          });
        }
      }
      const result=await request(endpoint+':commit',token,'POST',{writes});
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
