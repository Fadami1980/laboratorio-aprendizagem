# Identificação de Elementos Cartográficos

## Esquemas didáticos originais do laboratório · edição 1.0

Fonte interna das nove figuras e dos enunciados. A tentativa de consultar
[o Atlas Escolar do IBGE](https://atlasescolar.ibge.gov.br/conceitos-gerais/o-que-e-cartografia.html)
retornou HTTP 403. A conferência externa está pendente.

- Orientação. O norte aponta para cima. O deslocamento horizontal a partir
  de O indica leste à direita e oeste à esquerda. Os pontos ficam nos eixos.
- Escala. Em 1 para N, cada centímetro do original representa N centímetros
  reais. A barra usa três intervalos iguais. O trecho e a barra compartilham
  o mesmo sistema de coordenadas SVG. Redimensionar a tela mantém a razão
  entre comprimentos. A escala numérica refere-se ao original esquemático.
- Legenda. Os símbolos são convenções internas da figura. O quadrado representa
  escola, o círculo indica praça e a cruz identifica hospital. A forma permite
  responder sem distinguir cores. A posição é relativa ao rio com o norte acima.

## Avaliação básica experimental

O perfil genérico v1 recebe um banco de itens objetivos por configuração.
Cada uma das duas respostas vale um ponto. Uma correta gera parcial.
O painel separa acertos integrais, parciais, compreensão, aplicação, ajuda
e tempo. A janela recente contém até dez tentativas por conteúdo.
Não há diagnóstico da causa do erro, penalidade por demora ou declaração
de domínio. Cada acerto integral sem dica agenda revisão em 24 horas.
Outros resultados avaliados sugerem retomada. A cada terceira seleção
no escopo escolhido, priorizam-se retomadas e revisões. Nos demais turnos
priorizam-se inéditos, depois os menos recentes. Evita-se repetição imediata.

Mudança conceitual requer nova edição, identificador de exercício novo e
manutenção do item original inativo com sua fonte e figura. O painel usa
itens ativos. O diário conserva a pontuação da edição respondida.

## Pontos de integração e verificação

- sgpa/generico.mjs fornece correção de partes de mesmo peso, seleção,
  indicadores e recomendações sem referência a uma disciplina concreta.
- sgpa/mapas.mjs configura conteúdos, figuras, gabaritos, dicas e explicações.
- experimental/treino-mapas.html declara manifesto e interface.
  experimental/mapas.mjs desenha os SVG e usa a prática compartilhada.
- experimental/curriculo.json cadastra os três conteúdos.
  experimental/catalogo.json é gerado por catalogo_experimental.py.
- experimental/perfis.mjs registra o perfil no planejamento local.
  experimental/biblioteca.mjs exclui o jogo no modo autenticado.
  A descoberta é automática após geração do índice. Esses dois registros
  de integração ainda são explícitos e ficam fora do núcleo e do Geral.
- tests/mapas.mjs verifica geometria, gabaritos, histórico, recomendações
  e reutilização do adaptador em disciplina fictícia. tests/mapas.py
  verifica figuras, alternância, exclusividade e recuperação no Chromium.
- Em tests/, informatica.py permite continuar o percurso das seis disciplinas.
  biblioteca.py verifica a nova contagem. constitucional-conta.py verifica
  autenticação e isolamento. portugues.mjs acrescenta uma evidência ao teste
  misto. logica.mjs, constitucional.mjs, administrativo.mjs e informatica.mjs
  delimitam os catálogos históricos de quatro, cinco e seis disciplinas.
  O cenário completo de sete compara as tarefas anteriores antes e depois.
