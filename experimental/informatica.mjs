import {practice} from './pratica.mjs';
import * as profile from '../sgpa/informatica.mjs';

const {terms,shuffled}=profile;
const hints={
  'info.pilares':'Compare leitura indevida, alteração indevida e interrupção do acesso.',
  'info.acesso':'Separe a verificação da identidade da decisão sobre permissões. Observe os tipos de fator.',
  'info.ameacas':'Identifique se a descrição destaca propagação, disfarce, manipulação ou cobrança de resgate.',
  'info.protecao':'Distinga recuperar dados, ocultar o conteúdo e verificar a identidade com fatores diferentes.'
};
practice({
  profile,name:'Informática',localOnly:true,
  explain:Object.fromEntries(Object.entries(terms).map(([id,[name]])=>['info.'+id,'Par incorreto · '+name])),
  hint:item=>hints[item.contentId],
  render({el,item,add}) {
    const box=el('choices'),fields=new Map();
    box.replaceChildren();
    el('prompt').textContent=profile.labels[item.contentId];
    el('word').textContent=item.statement;
    el('instruction').textContent='Use cada conceito uma vez. Cada par correto vale um ponto.';
    const options=shuffled(item.pairs.map(p=>p.term));
    for(const {id,clue} of shuffled(item.pairs)) {
      const group=add(box,'fieldset','');
      const label=add(group,'label',clue);
      const select=add(label,'select','');
      select.id='pair-'+id;
      select.add(new Option('Selecione um conceito',''));
      for(const term of options) select.add(new Option(terms[term][0],term));
      fields.set(id,select);
    }
    return ()=>{
      const answers=Object.fromEntries([...fields].map(([id,field])=>[id,field.value]));
      return profile.evaluate(item,answers);
    };
  }
});
