import * as SGPA from './nucleo.mjs';
export function runTests(){
 const lab=SGPA.createLab(), results=[];
 const assert=(x)=>{if(!x)throw Error('Resultado diferente do esperado')};
 function rejected(fn){let error=false;try{fn()}catch(e){error=true}assert(error)}
 function test(name,fn){try{fn();results.push({name,ok:true})}catch(e){results.push({name,ok:false,detail:e.message})}}
 const mat={protocolVersion:1,gameId:'mat.teste.soma',gameVersion:'1.0.0',title:'Soma — fictício',disciplineId:'matematica',contentIds:['mat.teste.adicao'],keywords:['soma'],mechanic:'resposta_direta',evaluationProfile:'mat.teste.v1',capabilities:['timing'],estimatedMinutes:5};
 const port={...mat,gameId:'port.teste.segmentacao',title:'Segmentação — fictício',disciplineId:'portugues',contentIds:['port.teste.hiato'],keywords:['silabas'],mechanic:'segmentacao',evaluationProfile:'port.teste.v1',capabilities:['partial_score','error_tags']};
 const uid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
 const event=(m,n,extra={})=>({schemaVersion:1,attemptId:uid(n),sessionId:uid(100),gameId:m.gameId,gameVersion:m.gameVersion,exerciseId:m.contentIds[0]+'.001',disciplineId:m.disciplineId,contentId:m.contentIds[0],result:'correct',score:1,maxScore:1,occurredAt:'2026-12-14T12:00:00Z',...extra});
 test('Listas com posições vazias são recusadas sem gravar dados',()=>{
  const isolated=SGPA.createLab();
  rejected(()=>isolated.register({...mat,contentIds:Array(1)}));
  isolated.register(mat);
  rejected(()=>isolated.record(event(mat,1,{errorTags:Array(1)})));
  assert(isolated.count()===0);
 });
 test('Manifesto válido: novo jogo inicia inativo',()=>assert(lab.register(mat)==='inativo'));
 test('Manifesto inválido e versão incompatível são recusados',()=>{rejected(()=>lab.register({...mat,gameId:'mat.invalido',contentIds:[]}));rejected(()=>lab.register({...mat,gameId:'mat.v2',protocolVersion:2}))});
 test('ID de jogo duplicado é recusado',()=>rejected(()=>lab.register(mat)));
 test('Resposta binária correta e incorreta',()=>{assert(lab.record(event(mat,1))==='registrado-em-memoria');lab.record(event(mat,2,{result:'incorrect',score:0}));assert(lab.count()===2)});
 test('Pontuação parcial em Português',()=>{lab.register(port);lab.record(event(port,3,{result:'partial',score:2,maxScore:3,errorTags:['teste_regra']}));assert(lab.byContent(port.contentIds[0])[0].score===2)});
 test('Tempo e ajuda desconhecidos permanecem desconhecidos',()=>{lab.record(event(mat,4,{activeSeconds:null}));const a=lab.byContent(mat.contentIds[0]).find(a=>a.attemptId===uid(4));assert(a.activeSeconds===null&&!Object.hasOwn(a,'helpUsed'))});
 test('Evento sem avaliação não recebe pontuação artificial',()=>{lab.record(event(port,5,{result:'ungraded',score:null,maxScore:null}));assert(lab.byContent(port.contentIds[0]).find(a=>a.attemptId===uid(5)).score===null)});
 test('Reenvio da mesma tentativa não duplica registro',()=>{const n=lab.count();assert(lab.record(event(mat,1))==='reenvio'&&lab.count()===n)});
 test('Mesmo ID com conteúdo diferente é recusado',()=>{const n=lab.count();rejected(()=>lab.record(event(mat,1,{result:'incorrect',score:0})));assert(lab.count()===n)});
 test('Pontuação impossível e conteúdo incompatível são recusados',()=>{const n=lab.count();rejected(()=>lab.record(event(mat,6,{score:2})));rejected(()=>lab.record(event(mat,6,{contentId:'outro.conteudo'})));assert(lab.count()===n)});
 test('Jogo substituto mantém identidade curricular e evidências',()=>{const sub={...mat,gameId:'mat.teste.substituto'};const n=lab.byContent(mat.contentIds[0]).length;lab.register(sub);lab.record(event(sub,7));assert(lab.byContent(mat.contentIds[0]).length===n+1)});
 test('Nova disciplina sem lista fixa de disciplinas',()=>{const cart={...mat,gameId:'cart.teste.escala',disciplineId:'cartografia',contentIds:['cart.teste.escala']};lab.register(cart);lab.record(event(cart,8));assert(lab.byContent(cart.contentIds[0]).length===1)});
 function setup() {
  const core = SGPA.createCore();
  core.register(mat);
  core.activate(mat.gameId);
  const session = core.startSession(mat.gameId);
  const attempt = event(mat, 10, {sessionId: session});
  return {core, session, attempt};
 }
 test('Ativação explícita e sessão obrigatória', () => {
  const core = SGPA.createCore();
  core.register(mat);
  rejected(() => core.startSession(mat.gameId));
  core.activate(mat.gameId);
  rejected(() => core.record(event(mat, 1)));
  assert(core.count() === 0);
 });
 test('Pausa, retomada, encerramento e reenvio confirmado', () => {
  const {core, session, attempt} = setup();
  core.pauseSession(session);
  rejected(() => core.record(attempt));
  core.resumeSession(session);
  core.record(attempt);
  core.endSession(session);
  rejected(() => core.resumeSession(session));
  rejected(() => core.record({...attempt, attemptId: uid(11)}));
  assert(core.record(attempt) === 'reenvio' && core.count() === 1);
 });
 test('Sessão não aceita outro jogo nem reutilização de ID', () => {
  const {core, session} = setup();
  core.register(port);
  core.activate(port.gameId);
  rejected(() => core.record(event(port, 12, {sessionId: session})));
  rejected(() => core.startSession(port.gameId, null, session));
  assert(core.count() === 0);
 });
 test('Sessão dirigida respeita conteúdo e mecânica nova', () => {
  const core = SGPA.createCore();
  const game = {...mat, disciplineId:'nova', mechanic:'ordem', contentIds:['a','b']};
  core.register(game);
  core.activate(game.gameId);
  rejected(() => core.startSession(game.gameId, 'c'));
  const sessionId = core.startSession(game.gameId, 'b');
  rejected(() => core.record(event(game, 13, {sessionId})));
  core.record(event(game, 13, {sessionId, contentId:'b'}));
  assert(core.byContent('b').length === 1);
 });
 test('Instâncias e cópias de evidências independentes', () => {
  const {core, attempt} = setup();
  core.record(attempt);
  attempt.score = 0;
  core.byContent(attempt.contentId)[0].score = 0;
  assert(core.byContent(attempt.contentId)[0].score === 1 && setup().core.count() === 0);
 });
 test('Sessões simultâneas preservam respostas distintas ao mesmo exercício', () => {
  const {core, session, attempt} = setup();
  const other = core.startSession(mat.gameId);
  core.record(attempt);
  core.pauseSession(session);
  core.endSession(session);
  core.record({...attempt, attemptId: uid(15), sessionId: other});
  assert(core.count() === 2);
 });
 return results;
}
