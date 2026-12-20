import {profile as maps} from '../sgpa/mapas.mjs';
import {gameId as localComputing} from '../sgpa/informatica.mjs';
import {gameId as localActs} from '../sgpa/administrativo.mjs';
import { loadCatalog, inventory, coverage, search } from '../sgpa/catalogo.mjs';
import { workspace } from './conta.mjs';
import {planFor} from './perfis.mjs';

const el = id => document.getElementById(id);
const labels = {discipline:'Disciplina',theme:'Tema',subtheme:'Subtema',content:'Conteúdo',state:'Situação'};
function add(parent,tag,text) {
  const node = document.createElement(tag);
  node.textContent = text ?? '';
  parent.append(node);
  return node;
}
function link(parent,row,text) {
  add(parent,'a',text).href = row.file;
}

function planner(core,topics,rows) {
  const panel = el('suggestion');
  panel.replaceChildren();
  const active = rows.filter(r=>r.state==='ativo');
  const {availability}=core.planning();
  const discipline=topics.find(t=>t.discipline===el('discipline').value)?.disciplineId ?? active[0]?.disciplineId;
  const {tasks,weeklyNotice}=planFor(core,topics,rows,discipline);
  if(weeklyNotice) add(panel,'p',weeklyNotice);
  for (const task of tasks) {
    const row = active.find(r=>r.gameId===task.gameId);
    const c = topics.find(c=>c.contentId===task.contentId);
    add(panel,'p',c.discipline+' · '+c.content+' · '+Math.ceil(task.duration)+' s. '+task.reason);
    const linkTask=add(panel,'a','Abrir '+row.title);
    linkTask.href=row.file+'?conteudo='+encodeURIComponent(task.contentId);
  }
  if (!tasks.length) add(panel,'p',availability?.mode==='free' ? 'Treino livre selecionado.' : 'Sem tarefa viável no plano atual.');
  const gaps = topics.filter(c=>c.alternative);
  add(panel,'p',gaps.length+' conteúdos sem jogo ativo. Consulte as alternativas no currículo.');
  if (gaps.length) add(panel,'p',gaps[0].content+' · '+gaps[0].alternative);
  add(panel,'small','Recomendações experimentais de Matemática, Português e Raciocínio Lógico. No modo disciplina, escolha a disciplina no filtro.').style.color='inherit';
}

async function init() {
  let ready = false;
  const core = await workspace(() => { if (ready) draw(); });
  const data = await loadCatalog(core);
  const filters = {query:el('query')};
  for (const [key,label] of Object.entries(labels)) {
    const select = add(add(el('filters'),'label',label),'select');
    filters[key] = select;
    select.id = key;
    select.add(new Option('Todos',''));
    const options = key==='state' ? ['ativo','inativo','arquivado','ausente','incompatível'] :
      [...new Set([...data.contents.values()].map(c=>c[key]))].sort((a,b)=>a.localeCompare(b,'pt'));
    for (const option of options) select.add(new Option(option,option));
  }
  const selected=new URLSearchParams(location.search).get('disciplina');
  const topic=[...data.contents.values()].find(c=>c.disciplineId===selected);
  if (topic) filters.discipline.value=topic.discipline;
  function draw() {
    const rows = inventory(data,core).filter(r=>!('outbox' in core)||(r.gameId!==localActs&&r.gameId!==localComputing&&r.gameId!==maps.gameId));
    const topics = coverage(data.contents,rows);
    const f = Object.fromEntries(Object.entries(filters).map(([key,input])=>[key,input.value]));
    const hits = search(rows,f);
    el('count').textContent = hits.length ? 'Jogos encontrados · '+hits.length : 'Nenhum jogo encontrado';
    el('games').replaceChildren();
    for (const r of hits) {
      const card = add(el('games'),'article');
      card.dataset.game=r.gameId;
      add(card,'strong',r.state);
      add(card,'h3',r.title);
      add(card,'small',[r.disciplineId, r.gameVersion].filter(Boolean).join(' · '));
      add(card,'p',r.topics.map(c=>c.content).join(' · '));
      if (!r.file || r.state==='incompatível') continue;
      if (r.state==='ativo') link(card,r,'Abrir jogo');
      function action(label,method) {
        const button = add(card,'button',label);
        if (method==='archive') button.className='secondary';
        button.onclick = async () => {
          button.disabled = true;
          try {
            await core[method](r.gameId);
            draw();
          } catch {
            el('notice').textContent='Alteração não confirmada. Encerre sessões abertas e recarregue.';
            button.disabled=false;
          }
        };
      }
      if (r.state!=='ativo') action(r.state==='arquivado'?'Reativar':'Ativar','activate');
      if (r.state!=='arquivado') action('Arquivar','archive');
    }
    const root = el('tree');
    root.replaceChildren();
    const branches = new Map();
    for (const c of topics) {
      const entry = {topics:[c],title:'',keywords:c.providers.flatMap(r=>[r.title,...r.keywords])};
      if (!search([entry],{...f,state:''}).length) continue;
      let parent = root;
      const path = [];
      for (const name of [c.discipline,c.theme,c.subtheme]) {
        path.push(name);
        const key = JSON.stringify(path);
        if (!branches.has(key)) {
          const branch = add(parent,'details');
          add(branch,'summary',name);
          branch.open = true;
          branches.set(key,branch);
        }
        parent = branches.get(key);
      }
      add(parent,'h3',c.content);
      add(parent,'p',c.skills.join(' · '));
      if (c.alternative) add(parent,'p',c.alternative);
      for (const row of c.active) {
        link(add(parent,'p'),row,row.title);
        if (!row.capabilities.includes('directed')) add(parent,'small','Sem filtro de conteúdo.');
      }
    }
    if (!branches.size) root.textContent='Nenhum conteúdo encontrado.';
    planner(core,topics,rows);
    el('notice').textContent=data.errors.map(e=>e.file+' — '+e.message).join(' · ');
  }
  el('search').oninput=draw;
  el('search').onsubmit=e=>e.preventDefault();
  el('search').onreset=()=>queueMicrotask(draw);
  window.addEventListener('pageshow',e=>{if(e.persisted) location.reload();});
  ready = true;
  draw();
}
init().catch(()=>{el('notice').textContent='Catálogo indisponível. Confira os arquivos e recarregue. Histórico preservado.';});
