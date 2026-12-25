// Node 24. Vincula sem executar os módulos de interface.
import {SourceTextModule} from 'node:vm';
import {readFileSync} from 'node:fs';
import {strict as assert} from 'node:assert';


const {files, entries} = JSON.parse(readFileSync(0, 'utf8'));
const index = JSON.parse(files['experimental/catalogo.json']);
const modules = new Map();
function resolve(specifier, parent) {
  assert(/^[.\w/-]+\.mjs$/.test(specifier));
  const id = new URL(specifier, parent.identifier).href;
  const path = new URL(id).pathname.slice(1);
  assert(Object.hasOwn(files, path), 'Dependência ausente: '+path);
  if (!modules.has(id)) modules.set(id, new SourceTextModule(files[path], {identifier:id}));
  return modules.get(id);
}
for (const [page, entry] of Object.entries(entries)) {
  const root = resolve(entry, {identifier:'https://local.invalid/'+page});
  if (root.status === 'unlinked') await root.link(resolve);
}
for (const path of Object.keys(files).filter(p => p.endsWith('.mjs'))) {
  assert(modules.has('https://local.invalid/'+path), 'Módulo sem uso: '+path);
}

// Avaliar apenas o validador e suas dependências na cópia conferida.
const validator = modules.get('https://local.invalid/sgpa/catalogo.mjs');
await validator.evaluate();
const {catalog} = validator.namespace;
const {errors, valid} = catalog(index, JSON.parse(files['experimental/curriculo.json']));
assert.deepEqual(errors, []);
assert(valid.length && valid.every(row => row.manifest.gameId !== 'mat.lab.soma'));

// E70.30-02. Conferir o perfil realmente importado pela entrada de cada jogo.
for (const {file,manifest} of valid) {
  const entry = entries['experimental/'+file];
  const ui = modules.get(new URL(entry,'https://local.invalid/experimental/').href);
  const profiles = ui.dependencySpecifiers.filter(path=>path.startsWith('../sgpa/'));
  assert.equal(profiles.length, 1, file);
  const module = modules.get(new URL(profiles[0],ui.identifier).href);
  await module.evaluate();
  const profile = module.namespace.profile ?? module.namespace;
  assert.equal(profile.gameId,manifest.gameId,file);
  assert.equal(profile.settings?.profileVersion ?? profile.profileVersion,manifest.evaluationProfile,file);
  for (const fn of ['evaluate','recommend','summarizeProgress','selectExercise'])
    assert.equal(typeof profile[fn],'function',file+' '+fn);
}

// E70.30-01. Imports de namespace podem vincular mesmo com um módulo vazio.
// Executar o planejamento real sem ativar a Soma nem usar históricos.
const planner = modules.get('https://local.invalid/experimental/perfis.mjs');
await planner.evaluate();
const empty = {planning:()=>({blocks:[]}), byContent:()=>[]};
const topics = JSON.parse(files['experimental/curriculo.json']).contents;
const now = new Date('2026-01-05T12:00:00Z');
for (const {manifest} of valid) {
  const plan = planner.namespace.planFor(empty,topics,[{...manifest,state:'ativo'}],
    manifest.disciplineId,now);
  assert(plan.tasks.some(task=>task.gameId===manifest.gameId),manifest.gameId);
}
