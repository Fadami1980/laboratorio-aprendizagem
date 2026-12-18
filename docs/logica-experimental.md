# Construção de Proposições

Experimento local com exemplos próprios e dados fictícios. O manifesto identifica o jogo `rl.lab.proposicoes` 1.0.0 e o perfil `rl.proposicoes.v1`. A rubrica 1 usa campos existentes de SGPA/1. O banco conserva IDs explícitos mesmo se a ordem de apresentação mudar.

## Conteúdo e comandos

Em lógica proposicional clássica bivalente, uma afirmação falsa também é proposição. Perguntas, ordens e sentenças abertas com variável livre não recebem uma verdade determinada neste exercício. O ou é inclusivo. A condicional é material.

| Conteúdo | Ação observável | Evidência |
|---|---|---|
| rl.proposicao | Classificar quatro enunciados | Compreensão |
| rl.valor | Avaliar quatro afirmações aritméticas elementares | Compreensão com pré-requisito aritmético |
| rl.composta | Traduzir oito pedidos e avaliar a fórmula com valores dados | Aplicação |

Use toque ou Tab e Enter para escolher símbolos, desfazer, indicar o valor e conferir. A gramática do exercício admite ¬P ou P seguido de ∧, ∨, → ou ↔ e Q. Preservar a ordem pedida faz parte da tarefa. Não há reconhecimento geral de equivalência, inferência ou justificativa escrita.

## Parâmetros experimentais

- Classificação e valor simples valem um ponto. A tradução pedida vale um ponto e sua avaliação correta mais um. Fórmula bem formada diferente do pedido recebe zero mesmo se coincidir o valor. Entrada incompleta ou fora da gramática solicita correção antes de registrar. Encerrar sem responder não gera tentativa.
- O painel separa acertos integrais, parciais, tamanho da amostra, dez respostas recentes, uso da dica e tempo ativo. Autonomia significa apenas ausência de dica registrada. Lentidão não reduz pontos. Não há limiar de aquisição ou declaração de domínio.
- Acerto sem dica agenda revisão experimental em 24 horas. Novo acerto autônomo reinicia o intervalo. Erro, parcial ou falta de confirmação de autonomia indicam retomada. A cada terceira escolha priorizar retomada e revisão. Nas demais, começar por inéditos e depois pelos menos recentes, evitando repetição imediata. Treino dirigido restringe o conjunto antes de ordenar.
- Urgência é a fração de itens para retomada ou revisão no conteúdo. Confiança desconhecida sem tentativas e baixa com evidência. Blocos sugeridos de cinco minutos, mínimo de um, sujeitos aos limites do plano. Sem pesos novos.
- A recuperação local utiliza a sessão e o rascunho do núcleo nos blocos planejados. Símbolos ainda não enviados não são persistidos. Não há homologação remota, física ou científica.

## Referências conceituais e verificação

- P. D. Magnus et al., *forall x: Calgary*, parte II, Truth-functional logic. [Edição aberta](https://forallx.openlogicproject.org/).
- Oscar Levin, *Discrete Mathematics: An Open Introduction*, 3ª edição, seção 0.2, [Mathematical Statements](https://discrete.openmathbooks.org/dmoi3/sec_intro-statements.html).

Os itens foram redigidos para o experimento. O teste em tests/logica.mjs fixa separadamente as 16 chaves e as colunas da tabela nas quatro valorações, sem obter os resultados esperados do corretor. Isso permite verificação interna independente do algoritmo. A revisão por especialista externo continua necessária.

Execute `python3 -B catalogo_experimental.py`, `node --test tests/logica.mjs` e `python3 -B tests/logica.py` na raiz. O teste de interface usa Chromium e Playwright com perfis descartáveis.
