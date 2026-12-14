import { check, validateManifest } from './validacao.mjs';

const normalize = s => s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
const validId = s => typeof s === 'string' && /^[a-z0-9][a-z0-9._:-]*$/.test(s);
const fields = ['discipline','theme','subtheme','content'];
const safeFile = file => typeof file === 'string' &&
  /^(?:[\p{L}\d_-][\p{L}\d_. -]*\/)*[\p{L}\d_-][\p{L}\d_. -]*\.html$/u.test(file);

export function catalog(index, curriculum) {
  check(index?.version === 1 && Array.isArray(index.games) &&
    curriculum?.version === 1 && Array.isArray(curriculum.contents),'Catálogo ou currículo incompatível');
  const contents = new Map();
  for (const c of curriculum.contents) {
    check(validId(c?.contentId) && validId(c.disciplineId) && !contents.has(c.contentId) &&
      Array.isArray(c.skills) && c.skills.length &&
      [...fields.map(k=>c[k]),...c.skills].every(v=>typeof v === 'string' && v.trim()),
      'Conteúdo curricular inválido ou duplicado');
    contents.set(c.contentId,c);
  }
  const ids = new Map();
  for (const row of index.games) {
    const id = row?.manifest?.gameId;
    ids.set(id,(ids.get(id) ?? 0)+1);
  }
  const valid = [], errors = [];
  for (const row of index.games) {
    const m = row?.manifest;
    try {
      check(safeFile(row?.file),'Caminho inválido');
      check(!row.error,'Bloco learning-meta inválido');
      validateManifest(m);
      check(ids.get(m.gameId) === 1,'ID duplicado');
      check(!Object.hasOwn(m,'file'),'Arquivo definido pelo manifesto');
      check(m.contentIds.every(id=>contents.get(id)?.disciplineId === m.disciplineId),
        'Cobertura curricular desconhecida');
      valid.push({file:row.file,manifest:m});
    } catch (error) {
      errors.push({file:row?.file, gameId:validId(m?.gameId) ? m.gameId : null,
        message:error.message});
    }
  }
  return {valid,errors,contents};
}

export async function loadCatalog(core) {
  const read = async name => {
    const response = await fetch(new URL('../experimental/'+name+'.json',import.meta.url),{cache:'no-store'});
    check(response.ok,'Leitura indisponível');
    return response.json();
  };
  const data = catalog(...await Promise.all(['catalogo','curriculo'].map(read)));
  const manifests = data.valid.map(row=>row.manifest);
  const invalid = [...new Set(data.errors.map(e=>e.gameId).filter(Boolean))];
  await core.discover(manifests,invalid);
  return data;
}

export function inventory(data,core) {
  const files = new Map(data.valid.map(r=>[r.manifest.gameId,r.file]));
  const rows = core.manifests().map(m=>({...m,file:files.get(m.gameId),
    state:core.gameStatus(m.gameId), topics:m.contentIds.map(id=>data.contents.get(id)).filter(Boolean)}));
  for (const error of data.errors) {
    if (!error.gameId || !rows.some(r=>r.gameId===error.gameId)) rows.push({gameId:error.gameId,title:error.file || 'Arquivo inválido',
      state:'incompatível',topics:[],keywords:[],contentIds:[]});
  }
  return rows;
}

export function search(rows, filters = {}) {
  const words = normalize(filters.query ?? '').split(/\s+/);
  return rows.filter(r=>{
    if (filters.state && r.state !== filters.state) return false;
    const topics = r.topics.filter(c=>fields.every(k=>!filters[k] || c[k] === filters[k]));
    if (!topics.length && fields.some(k=>filters[k])) return false;
    const text = normalize([r.title,...r.keywords,...topics.flatMap(c=>
      [...fields.map(k=>c[k]),...c.skills])].join(' '));
    return words.every(word=>text.includes(word));
  });
}

export function coverage(contents, rows) {
  return [...contents.values()].map(c=>{
    const providers = rows.filter(r=>r.contentIds.includes(c.contentId) && r.disciplineId===c.disciplineId);
    const active = providers.filter(r=>r.state==='ativo');
    const alternative = active.length ? null : providers.some(r=>['inativo','arquivado'].includes(r.state))
      ? 'Ative um jogo compatível ou estude a teoria.'
      : 'Sem jogo disponível. Estude a teoria, resolva questões ou crie uma atividade.';
    return {...c,providers,active,alternative};
  });
}
