# Direito Constitucional · Princípios fundamentais

Jogo local de certo ou errado, versão 1.0.0, perfil experimental `dc.principios.v1`. O banco contém 18 itens próprios sobre fundamentos, Poderes, objetivos e relações internacionais. O treino livre percorre o banco. O dirigido restringe a seleção ao conteúdo escolhido.

## Referência e limites

[Constituição da República Federativa do Brasil de 1988, Título I, arts. 1º a 4º](https://www.planalto.gov.br/ccivil_03/constituicao/constituicao.htm). Referência adotada para os itens — texto promulgado em 05/10/1988. A consulta externa foi bloqueada por HTTP 403. A correspondência com a redação oficial vigente requer revisão jurídica independente antes de qualquer uso fora do laboratório.

Cada ID inclui a edição normativa e uma chave estável. Em caso de mudança, manter a fonte e o item originais em `editions`, marcar a versão superada como inativa e criar outra com nova fonte e ID. Incrementar a versão do jogo. Nunca reutilizar IDs ou reavaliar respostas históricas pelo gabarito novo. O painel considera apenas os itens ativos e a rubrica compatível. O histórico original permanece no núcleo. A atualização normativa é manual.

## Hipóteses pedagógicas

- Um ponto para o julgamento correto e zero para o incorreto. Sem resposta, não há tentativa. O feedback cita o dispositivo e explica a distinção. O julgamento isolado não revela o motivo do erro.
- O primeiro acerto sem dica indica aquisição inicial do item. Um novo acerto sem dica reinicia o intervalo de revisão de 24 horas. Erro ou ausência de acerto autônomo confirmado recoloca o item em retomada. Reaprender exige novo acerto sem dica.
- Retenção é a fração de acertos em respostas sem dica após o intervalo contado do acerto autônomo imediatamente anterior no mesmo item. Sem observações elegíveis, o painel indica ausência de avaliação. O indicador não comprova domínio consolidado.
- Recordação, compreensão e aplicação descrevem a tarefa. Precisão acumulada e recente (dez respostas por conteúdo) exibem contagens. Autonomia registra somente o uso de dica no jogo. O tempo ativo não afeta nota, seleção ou revisão.
- Priorizar retomadas e revisões a cada terceira escolha. Nas demais, oferecer inéditos e depois os menos recentes. Evitar repetição imediata. A urgência é a proporção de itens em retomada ou revisão devida. Blocos de um a cinco minutos, limitados ao plano.
- Recomendações restritas ao laboratório local sem conta. A prática reutiliza as sessões, a exclusividade, o relógio e o diário do SGPA/1. Em blocos planejados, a recuperação depende do último rascunho confirmado. Não há garantia de salvar uma escolha ainda não enviada.

## Verificação

Os testes em tests/constitucional.mjs comparam chaves manuais, trechos das justificativas e artigos, exercitam as duas respostas, o intervalo e a independência entre disciplinas. Essa verificação interna não substitui a conferência do texto oficial. tests/constitucional.py usa perfis descartáveis com teclado e toque. tests/constitucional-conta.py exige os emuladores locais de autenticação e Firestore.
