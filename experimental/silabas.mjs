import {practice} from './pratica.mjs';
import * as profile from '../sgpa/portugues.mjs';

const {labels,evaluate}=profile;
const explain={hiato_nao_separado:'Hiato unido',ditongo_separado:'Ditongo separado',
  classificacao_incorreta:'Classificação incorreta'};

practice({profile,explain,name:'Português',
  assess:(rows,gameId)=>profile.summarizeProgress(rows,new Date(),{...profile.settings,gameId}),
  hint:()=>'No hiato, as vogais ficam em sílabas distintas. No ditongo, a vogal e a semivogal permanecem juntas.',
  render({el,item,add,locked,status}) {
    const cuts=new Set();
    let choice=null;
    function preview() {
      el('word').textContent=[...item.word].map((letter,i)=>(cuts.has(i)?'·':'')+letter).join('');
    }
    const box=el('choices');
    box.replaceChildren();
    const apply=item.bloom==='aplicar';
    el('prompt').textContent=apply?'Onde ficam as divisões silábicas?':'Como se classifica o encontro “'+item.pair+'”?';
    el('instruction').textContent=apply?'Marque os cortes por posição. Toque novamente para desfazer.':'Observe a divisão indicada e escolha a regra.';
    if (apply) preview();
    else el('word').textContent=item.answer;
    const options=apply?[...item.word].slice(1).map((_,i)=>i+1):Object.keys(labels);
    for (const key of options) {
      const button=add(box,'button',apply?item.word[key-1]+'|'+item.word[key]:labels[key]);
      button.setAttribute('aria-pressed','false');
      if(apply) button.setAttribute('aria-label','Corte após a letra '+key+' ('+item.word[key-1]+')');
      button.onclick=()=>{
        if (locked()) return;
        if (apply) {
          if(cuts.has(key)) cuts.delete(key); else cuts.add(key);
          preview();
        } else {
          choice=key;
          for(const other of box.children) other.setAttribute('aria-pressed','false');
        }
        button.setAttribute('aria-pressed',String(!apply||cuts.has(key)));
      };
    }
    return ()=>{
      if(item.bloom==='aplicar'&&!cuts.size) {status('Marque pelo menos um corte.');return;}
      return evaluate(item,item.bloom==='aplicar'?[...cuts]:choice);
    };
  }
});
