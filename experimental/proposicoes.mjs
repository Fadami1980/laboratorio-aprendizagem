import {practice} from './pratica.mjs';
import * as profile from '../sgpa/logica.mjs';

const truth=v=>v?'V':'F';
practice({
  profile,name:'Raciocínio Lógico',localOnly:true,
  assess:(rows,gameId)=>profile.summarizeProgress(rows,new Date(),gameId),
  explain:{valor:'Valor incorreto',estrutura:'Estrutura diferente da solicitada',reconhecimento:'Classificação incorreta'},
  hint:item=>item.form?'¬ inverte. ∧ exige ambos. ∨ aceita ao menos um. → exclui V seguido de F. ↔ compara igualdade.':
    item.contentId==='rl.valor'?'Confira a afirmação com um cálculo ou uma definição.':
    'Uma proposição pode ser verdadeira ou falsa. Uma pergunta não afirma um fato.',
  render({el,item,add,locked}) {
    const box=el('choices'), tokens=[];
    let answer;
    box.replaceChildren();
    const classify=item.contentId==='rl.proposicao';
    el('prompt').textContent=item.form?'Formalize “'+item.prompt+'”':classify?'É uma proposição?':'Qual é o valor lógico?';
    el('instruction').textContent=item.form?
      'Monte ¬P ou P seguido de um operador e Q. Depois, indique o valor da fórmula pedida.':
      'Escolha uma resposta e confira a explicação.';
    const preview=()=>{
      el('word').textContent=item.form?'P = '+truth(item.p)+'   ·   Q = '+truth(item.q)+'   ·   Fórmula '+(tokens.join(' ')||'…'):item.prompt;
    };
    preview();
    if(item.form) {
      const group=add(box,'fieldset','');
      add(group,'legend','1 · Monte a fórmula');
      const names={P:'P',Q:'Q','¬':'não','∧':'e','∨':'ou','→':'se… então','↔':'se e somente se'};
      for(const [symbol,name] of Object.entries(names)) {
        const button=add(group,'button',symbol);
        button.title=name;
        button.setAttribute('aria-label',symbol+' · '+name);
        button.onclick=()=>{if(!locked()&&tokens.length<3){tokens.push(symbol);preview();}};
      }
      add(group,'button','Desfazer').onclick=()=>{if(!locked()){tokens.pop();preview();}};
    }
    const group=add(box,'fieldset','');
    add(group,'legend',item.form?'2 · Avalie a fórmula':classify?'Classificação':'Valor');
    for(const option of [true,false]) {
      const button=add(group,'button',classify?(option?'Sim':'Não'):(option?'Verdadeiro':'Falso'));
      button.setAttribute('aria-pressed','false');
      button.onclick=()=>{
        if(locked()) return;
        answer=option;
        for(const b of group.querySelectorAll('button')) b.setAttribute('aria-pressed',String(b===button));
      };
    }
    return ()=>profile.evaluate(item,{answer,form:tokens.join('')});
  }
});
