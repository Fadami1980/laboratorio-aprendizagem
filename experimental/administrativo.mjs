import {practice} from './pratica.mjs';
import * as profile from '../sgpa/administrativo.mjs';

const {axes}=profile;
practice({
  profile,name:'Direito Administrativo',localOnly:true,
  explain:Object.fromEntries(Object.entries(axes).map(([id,axis])=>['da.'+id,'Erros em '+axis.title.toLowerCase()])),
  hint:item=>item.criteria.map(k=>axes[k].hint).join(' '),
  render({el,item,add,locked}) {
    const box=el('choices'),answers={};
    box.replaceChildren();
    el('prompt').textContent='Como se classifica o ato?';
    el('word').textContent=item.statement;
    el('instruction').textContent=item.criteria.length===1?'Escolha uma classe pelo critério indicado.':
      'Escolha uma classe em cada grupo. Cada acerto vale um ponto.';
    for(const key of item.criteria) {
      const group=add(box,'fieldset','');
      group.dataset.axis=key;
      add(group,'legend',axes[key].title);
      for(const option of axes[key].options) {
        const button=add(group,'button',option);
        button.setAttribute('aria-pressed','false');
        button.onclick=()=>{
          if(locked()) return;
          answers[key]=option;
          for(const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b===button));
        };
      }
    }
    return ()=>profile.evaluate(item,answers);
  }
});
