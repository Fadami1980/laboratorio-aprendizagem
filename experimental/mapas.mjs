import {practice} from './pratica.mjs';
import {profile} from '../sgpa/mapas.mjs';

function draw(box,{a,b,steps,unit,ratio,sites}) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  box.replaceChildren(svg);
  function shape(tag,attrs,text='') {
    const node=document.createElementNS(svg.namespaceURI,tag);
    for(const [name,value] of Object.entries(attrs)) node.setAttribute(name,value);
    node.textContent=text;
    svg.append(node);
  }
  const label=(x,y,text)=>shape('text',{x,y,'text-anchor':'middle'},text);
  const line=(x1,y1,x2,y2,stroke='#295865',width=2)=>shape('line',{x1,y1,x2,y2,stroke,'stroke-width':width});
  svg.setAttribute('viewBox','0 0 300 180');
  svg.setAttribute('role','img');
  if(steps) {
    svg.setAttribute('aria-label','Escala 1 para '+ratio+'. AB ocupa '+steps+' intervalos de '+unit+' metros.');
    label(150,26,'Mapa original · 1 : '+ratio);
    const end=45+steps*70;
    line(45,73,end,73,'#b54a1e',5);
    for(const [x,name] of [[45,'A'],[end,'B']]) {
      label(x,59,name);
      line(x,73,x,121);
    }
    for(let i=0;i<3;i++) shape('rect',{x:45+70*i,y:121,width:70,height:10,
      fill:i===1?'white':'#153e4e',stroke:'#153e4e'});
    for(let i=0;i<=3;i++) label(45+70*i,154,i*unit+' m');
    return;
  }
  label(24,23,'N');
  shape('path',{d:'M24 30 L16 51 L24 47 L32 51 Z',fill:'#b54a1e'});
  if(a) {
    svg.setAttribute('aria-label','Norte para cima. A '+a.description+' de O e B '+b.description+' de O.');
    line(50,90,250,90);
    line(150,30,150,150);
    for(const [point,name] of [[a,'A'],[b,'B'],[{x:150,y:90},'O']]) {
      shape('circle',{cx:point.x,cy:point.y,r:17,fill:'white',stroke:'#295865'});
      label(point.x,point.y+6,name);
    }
    return;
  }
  const icons={square:['M-9 -9H9V9H-9Z','#9d481e','quadrado','Escola'],
    circle:['M-10 0a10 10 0 1 0 20 0a10 10 0 1 0 -20 0','#207454','círculo','Praça'],
    cross:['M-4 -11H4V-4H11V4H4V11H-4V4H-11V-4H-4Z','#623d82','cruz','Hospital']};
  function mark(id,x,y) {
    const [d,fill]=icons[id];
    shape('path',{d,fill,transform:'translate('+x+' '+y+')'});
  }
  svg.setAttribute('aria-label','Norte para cima. '+icons[sites[0]][2]+' à esquerda do rio e '+
    icons[sites[1]][2]+' à direita. Quadrado escola, círculo praça, cruz hospital.');
  label(150,22,'Rio');
  shape('path',{d:'M150 30 C108 68 191 80 150 120',stroke:'#2075aa','stroke-width':9,fill:'none'});
  sites.forEach((id,i)=>mark(id,78+i*144,70));
  Object.keys(icons).forEach((id,i)=>{
    mark(id,50+100*i,140);
    label(50+100*i,171,icons[id][3]);
  });
}

practice({profile,name:'Cartografia',localOnly:true,explain:{},hint:item=>item.hint,
  render({el,item,add,locked}) {
    el('prompt').textContent=profile.labels[item.contentId];
    el('word').textContent=item.figure.steps?'Compare o trecho com a barra. A tela não está em tamanho real.':
      item.figure.a?'Identifique as direções a partir de O.':'Leia a legenda e localize os símbolos.';
    draw(el('map'),item.figure);
    el('instruction').textContent='Escolha uma resposta por item.';
    const box=el('choices'),answers=[];
    box.replaceChildren();
    item.parts.forEach(({prompt,options},k)=>{
      const group=add(box,'fieldset','');
      add(group,'legend',prompt);
      for(const option of options) {
        const button=add(group,'button',option);
        button.setAttribute('aria-pressed','false');
        button.onclick=()=>{
          if(locked()) return;
          answers[k]=option;
          for(const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b===button));
        };
      }
    });
    return ()=>profile.evaluate(item,answers);
  }
});
