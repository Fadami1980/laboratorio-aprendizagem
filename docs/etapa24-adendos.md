# SGPA · Etapa 24 — adendos propostos para revisão independente

Base de código `1954594`. Complemento experimental ao registro 14 v1.3. Preservar as versões anteriores e anexar estas decisões após revisão. A aprovação das propostas autoriza apenas o laboratório com dados fictícios e emuladores oficiais. A aprovação técnica continua suspensa.

## 02 — Arquitetura do sistema

A interface de conta abre o diário do UID conferido pelo Authentication emulado. O núcleo valida a posse ao gravar. O adaptador do Firestore grava sessão e reserva do par UID/jogo em uma operação atômica. O diário registra a intenção antes da chamada. Só a confirmação da revisão permite jogar. Após perda da resposta, sincronizar a mesma intenção e reabrir a tela, sem criar uma segunda sessão.

O aparelho de origem envia as tentativas antes de liberar a reserva ao pausar ou encerrar. Uma recusa de posse mantém a evidência local e bloqueia a liberação daquela sessão. O usuário deve preservar o diário e resolver a divergência antes de trocar de aparelho. O laboratório local anônimo e os perfis sintéticos dos testes usam bancos separados dos autenticados.

## 03 — Infraestrutura e segurança

Projeto de demonstração `demo-sgpa`. Authentication em 127.0.0.1 porta 9099 e Firestore em 127.0.0.1 porta 8080. Sem implantação de regras, serviços pagos ou credenciais incorporadas.

Cada exportação autenticada exige conexão e cria um registro imutável por UID e identificador aleatório, com versão, SHA-256 e horário do servidor. A restauração exige correspondência com esse registro. As regras restringem criação e leitura individual ao titular e impedem listagem, edição e exclusão pelos clientes.

O registro atesta a associação do resumo à conta autenticada. Um cliente que controla essa conta pode registrar conteúdo fabricado. O mecanismo não fornece assinatura independente, sigilo do arquivo ou defesa contra comprometimento do dispositivo. A posse identifica uma revisão de sessão. Não identifica fisicamente o aparelho. Cada exportação acrescenta um documento e consultas de confirmação. Avaliar retenção e consumo antes de qualquer ambiente oficial.

## 04 — Protocolo de integração

O núcleo acrescenta `claim` à tentativa de conta. O servidor exige jogo compatível, sessão ativa, conteúdo autorizado, posse vigente e reserva correspondente. A retomada de sessão pausada exige nova posse. Abertura e transferência requerem conexão. Uma sessão já confirmada pode registrar localmente durante uma queda. Reenvios mantêm o mesmo identificador.

A Soma mede trechos ativos por relógio monotônico. `spansV1` contém pares de início inclusivo e fim exclusivo em centésimos desde a época Unix, com até 2.048 trechos. A soma deve corresponder a `activeSeconds`. O cliente valida ordem, tamanho, duração e limites. As regras validam formato geral e limites de tamanho, sem recalcular cada trecho.

Uma amostra de horário do servidor aproxima o instante UTC pelo ponto médio da consulta. `clockErrorMs` estima a incerteza pela metade da latência, arredondada para cima, mais 1 ms. Ausência de amostra ou idade superior a 60 segundos gera valor nulo e aviso de horário incerto. A referência é fixa durante a questão. Latência assimétrica e deriva entre relógios podem afetar sobreposições. A estimativa não garante precisão absoluta.

## 05 — Dados e recuperação

O diário mantém os eventos originais. A projeção une os intervalos, contando cada trecho uma vez. O desempate usa início, fim e ID. O campo opcional `residualV1` guarda os trechos da questão interrompida no bloco, sem criar resposta ou alterar critérios pedagógicos. Eventos anteriores sem trechos conservam a aproximação anterior. Durações legadas permanecem inalteradas.

Em **Backup experimental**, escolher o arquivo e usar **Inspecionar localmente**. A inspeção verifica integridade e reconstitui o diário em memória sem ativar sessões, mesclar históricos ou transmitir filas. Guardar o arquivo original. Para arquivos autenticados, usar **Registrar e baixar** e, na mesma conta, **Restaurar arquivo registrado**. A restauração só estende um prefixo comum. Históricos divergentes, operações pendentes e sessões ativas exigem inspeção isolada. Concluir a sincronização na origem e gerar nova exportação quando possível. Não apagar o armazenamento local.

## 13 — Matriz complementar

- D01–D03 e D08–D09. Reexecutar migração, reenvios, corrupção, restauração e isolamento. Trocar UID e recalcular o resumo deve falhar.
- D04–D05 e D07. Obter a reserva antes de interromper a conexão. Perder a confirmação e repetir sem duplicação. Confirmar convergência nos dois sentidos.
- D06. A soma bruta da antiga linha 141 superestimava a união de períodos simultâneos. O teste Python enumera centésimos ocupados, confere cada duração e compara a união com os dois perfis. Manter verificações de IDs, quantidade, progresso, painel, plano e conflito. Disputar a reserva, exigir um vencedor e registrar ambas as práticas por turnos. Exercitar também concorrência entre leitura e escrita.
- S01–S03 e S05. Negar acesso anônimo, outro titular, registro falso, alteração, exclusão, tentativa sem posse ou após encerramento. Verificar logout e reentrada com pendências.
- M02 e G03. Conferir pausa, retomada, aba oculta, relógios divergentes, trecho residual, sobreposição parcial, ordem inversa e reenvio.
- Reexecutar os testes Node de catálogo, geral, matemática e tempo24, os testes Python de persistência, migração, etapa22, soma, biblioteca e planejamento e `sh tests/emuladores.sh`. O teste `tests/contas24.py` sem a opção `--firestore` cobre somente o subconjunto local com Auth.

## 14 — Registro cumulativo a acrescentar à v1.3

| Etapa | Decisão e evidência | Situação |
| --- | --- | --- |
| 21 | Auditoria da base a76802c encontrou falhas de isolamento, exclusividade e tempo e risco de escala. | Aprovação suspensa |
| 22 | 1954594 introduziu vínculo declarado, reserva, projeção temporal e leitura incremental. | Homologação parcial |
| 23 | Auditoria independente relatou recálculo do hash, gravação simultânea e perda de tempo em pausas. A melhoria de escala foi mantida. | Suspensão mantida |
| 24 | Aprovação condicionada das três propostas. Registro por UID, posse obrigatória e trechos ativos versionados. | Experimental, sujeita a auditoria |

Pendências de homologação incluem o Firestore emulado, transferências interrompidas, testes físicos, avaliação da precisão temporal e política de recuperação de pendências sem acesso à origem. Nenhuma autorização de produção ou de avanço de etapa decorre deste adendo.
