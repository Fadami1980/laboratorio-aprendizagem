import { validSpans } from './tempo.mjs';
 const requiredText=(v)=>typeof v==='string'&&v.trim().length>0;
 const id=v=>requiredText(v)&&/^[a-z0-9][a-z0-9._:-]*$/.test(v);
 const version=v=>typeof v==='string'&&/^\d+\.\d+\.\d+$/.test(v);
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 const arrayOf=(v,p)=>Array.isArray(v)&&Array.from(v).every(p);
 const finite=v=>typeof v==='number'&&Number.isFinite(v);
 const utc=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v.replace(/(?<!\.\d{3})Z$/,'.000Z');
 const check=(condition,message)=>{if(!condition)throw Error(message)};
 function validateManifest(m){
  check(m&&m.protocolVersion===1,'Versão de protocolo incompatível');
  check(id(m.gameId)&&version(m.gameVersion)&&requiredText(m.title)&&id(m.disciplineId),'Identidade de jogo inválida');
  check(arrayOf(m.contentIds,id)&&m.contentIds.length>0&&new Set(m.contentIds).size===m.contentIds.length,'Cobertura inválida');
  check(arrayOf(m.keywords,requiredText)&&id(m.mechanic)&&id(m.evaluationProfile)&&arrayOf(m.capabilities,id),'Metadados inválidos');
  check(finite(m.estimatedMinutes)&&m.estimatedMinutes>0,'Duração estimada inválida');
  check(!Object.hasOwn(m,'path')&&!Object.hasOwn(m,'url'),'Caminho não pode ser fornecido pelo manifesto');
 }
 function validateAttempt(a,m){
  check(a&&a.schemaVersion===1&&uuid(a.attemptId)&&uuid(a.sessionId),'Identidade/versão de tentativa inválida');
  check(a.gameId===m.gameId&&a.gameVersion===m.gameVersion&&a.disciplineId===m.disciplineId&&m.contentIds.includes(a.contentId)&&id(a.exerciseId),'Tentativa incompatível com manifesto');
  check(utc(a.occurredAt),'Instante UTC inválido');
  check(['correct','incorrect','partial','ungraded','abandoned'].includes(a.result),'Resultado inválido');
  const graded=['correct','incorrect','partial'].includes(a.result);
  if(graded){
   check(finite(a.score)&&finite(a.maxScore)&&a.maxScore>0&&a.score>=0&&a.score<=a.maxScore,'Pontuação fora dos limites');
   // Hipótese para esta prova: correto = máximo; incorreto = zero; parcial = entre ambos.
   check(a.result==='correct'?a.score===a.maxScore:a.result==='incorrect'?a.score===0:a.score>0&&a.score<a.maxScore,'Resultado e pontuação inconsistentes');
  }else check(a.score==null&&a.maxScore==null,'Evento sem avaliação não recebe pontuação nesta prova');
  check(a.activeSeconds==null||(finite(a.activeSeconds)&&a.activeSeconds>=0),'Tempo inválido');
  if ('claim' in a) check(uuid(a.claim),'Posse inválida');
  if ('spansV1' in a || 'clockErrorMs' in a) check(validSpans(a),'Intervalos inválidos');
  check(a.helpUsed==null||typeof a.helpUsed==='boolean','Ajuda inválida');
  check(a.skillId==null||id(a.skillId),'Habilidade inválida');
  check(a.bloom==null||['recordar','compreender','aplicar','analisar','avaliar','criar'].includes(a.bloom),'Bloom inválido');
  check(a.errorTags==null||arrayOf(a.errorTags,id),'Etiquetas inválidas');
  check(a.rubricVersion==null||(Number.isInteger(a.rubricVersion)&&a.rubricVersion>0),'Rubrica inválida');
  check(!Object.hasOwn(a,'uid'),'UID não é fornecido pelo jogo');
 }
export { validateManifest, validateAttempt, uuid, check };
