import {genericProfile} from './generico.mjs';

const labels={'cartografia.orientacao':'Orientação e pontos cardeais',
  'cartografia.escala':'Escalas cartográficas','cartografia.legenda':'Legendas e leitura espacial'};
const source={title:'Esquemas didáticos originais do laboratório',version:'1.0',reference:'docs/mapas-experimental.md'};
const part=(prompt,options,key,why)=>({prompt,options,key,why});
function exercise(id,topic,bloom,figure,parts,hint) {
  return {exerciseId:'cart.v1.'+id,contentId:'cartografia.'+topic,source,active:true,bloom,figure,parts,hint};
}
const directions=['Norte','Sul','Leste','Oeste'];
function compass(id,a,b,first,second) {
  return exercise(id,'orientacao','aplicar',{a,b},[
    part('De O para A',directions,first,'A fica '+a.description+' de O.'),
    part('De O para B',directions,second,'B fica '+b.description+' de O.')],
    'Com o norte para cima, o leste fica à direita. Parta sempre de O.');
}
const up={x:150,y:30,description:'acima'},down={x:150,y:150,description:'abaixo'},
  left={x:50,y:90,description:'à esquerda'},right={x:250,y:90,description:'à direita'};
function scale(id,ratio,unit,steps,total) {
  const options=['100 m','200 m','300 m','400 m','500 m','600 m','1 000 m','1 500 m'];
  return exercise(id,'escala','aplicar',{ratio,unit,steps},[
    part('Quanto representa 1 cm no mapa original?',options,unit+' m',
      'Na escala 1 para '+ratio+', 1 cm corresponde a '+ratio+' cm reais. Divida por 100 para obter metros.'),
    part('Qual a distância real de A a B pela barra gráfica?',options,total,
      'O trecho cobre '+steps+' intervalos de '+unit+' m.')],
    'Compare o trecho à barra. Use a medida do mapa original, sem medir a tela.');
}
const symbols=['Escola','Praça','Hospital'];
function legend(id,sites,west,east) {
  return exercise(id,'legenda','compreender',{sites},[
    part('Qual local fica a oeste do rio?',symbols,west,'O símbolo à esquerda do rio indica '+west.toLowerCase()+'.'),
    part('Qual local fica a leste do rio?',symbols,east,'O símbolo à direita do rio indica '+east.toLowerCase()+'.')],
    'Compare as formas com a legenda. A seta indica o norte.');
}
export const config={disciplineId:'cartografia',gameId:'cart.lab.elementos',labels,editions:[
  compass('norte',up,right,'Norte','Leste'),
  compass('oeste',left,down,'Oeste','Sul'),
  compass('sul',down,up,'Sul','Norte'),
  scale('bairro',10000,100,2,'200 m'),
  scale('cidade',20000,200,3,'600 m'),
  scale('regiao',50000,500,3,'1 500 m'),
  legend('ponte',['square','circle'],'Escola','Praça'),
  legend('vale',['cross','square'],'Hospital','Escola'),
  legend('margem',['circle','cross'],'Praça','Hospital')
]};
export const profile=genericProfile(config);
