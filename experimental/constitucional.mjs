import {practice} from './pratica.mjs';
import * as profile from '../sgpa/constitucional.mjs';

const hints={
  'dc.fundamentos':'Distinga as bases da República das metas que ela pretende alcançar.',
  'dc.poderes':'Compare a ideia de harmonia com a de subordinação.',
  'dc.objetivos':'Procure a finalidade que a República deve perseguir.',
  'dc.internacional':'Observe o que orienta a atuação brasileira perante outros povos e Estados.'
};
practice({
  profile,name:'Direito Constitucional',localOnly:true,explain:{},
  hint:item=>hints[item.contentId],
  render({el,item,add,locked}) {
    const box=el('choices');
    box.replaceChildren();
    el('prompt').textContent='Certo ou errado?';
    el('word').textContent=item.statement;
    el('instruction').textContent='Julgue a afirmação segundo a CF/88. Depois, selecione Conferir.';
    let answer;
    for(const option of [true,false]) {
      const button=add(box,'button',option?'Certo':'Errado');
      button.setAttribute('aria-pressed','false');
      button.onclick=()=>{
        if(locked()) return;
        answer=option;
        for(const b of box.children) b.setAttribute('aria-pressed',String(b===button));
      };
    }
    return ()=>profile.evaluate(item,answer);
  }
});
