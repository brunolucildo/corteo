# Plano — Recebimento do atendimento no caixa

- **Status:** rascunho
- **Slug:** caixa-recebimento-atendimento
- **Spec:** `.specs/0046-caixa-recebimento-atendimento.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0046-caixa-recebimento-atendimento
- **Depende de (planos):** `.plans/0045-caixa-controle-plan.md` (caixa, lançamentos, ajuste, contrato público de entrada), `.plans/0043-unidades-cadastro-plan.md` e `.plans/0044-unidades-agendamento-plan.md` (unidade do agendamento, R11), planos das specs 0014, 0018 e 0019 (agenda, app do barbeiro, evento "atendimento concluído"). A 0051 (resgate) vem depois: o caso "recompensa" é testado lá (0051 R7).
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec; depende de a 0045 estar entregue. Pré-condição de processo: gates de `QA.md` sem comando até a 0001.

## Contexto
O app não processa pagamento: a barbearia recebe no balcão e anota. Hoje o atendimento avulso concluído não tem registro de dinheiro; a 0045 entrega o caixa, mas só mensalidades entram sozinhas. Usuários: barbeiro (registra os próprios) e administrador (registra, confere, baixa pendências). Estado atual: nada implementado; a spec 0045 define o caixa e seu contrato de entrada.

## Objetivo
Cada atendimento avulso Concluído tem um recebimento registrado (valor, forma de pagamento, quem registrou, diferença para o valor a receber) com a entrada no caixa aberto da unidade, ou aparece como pendência (derivada) até ser registrado ou baixado com motivo.

## Não-objetivos
- Estrutura, abertura, fechamento e ajuste do caixa (0045); venda de produto (0049).
- Alterar o cálculo da comissão (segue o preço do agendamento, 0030).
- Processar pagamento, integrar maquininha, gorjeta e desconto negociado (backlog).
- Recebimento de itens por plano ou por recompensa; reabrir uma baixa; notificação ao administrador.

## Usuários e permissões
- **Barbeiro:** registra e vê só os recebimentos (e pendências) dos próprios atendimentos; não baixa pendência (403); atendimento alheio é 403.
- **Administrador:** registra qualquer atendimento, corrige por ajuste (0045), lista pendências com filtros e baixa pendência com motivo.
- **Cliente:** sem acesso. Isolamento por barbearia com RLS (ADR 0004); barbeiro limitado ao próprio profissional na camada de aplicação.

## Fluxos e estados
- **Feliz:** barbeiro conclui → app sugere registrar com o valor a receber preenchido → escolhe forma → entrada aparece no extrato do caixa.
- **Caixa fechado:** 422; o atendimento fica na lista de pendências; registra-se depois, com caixa aberto (lançamento com a data do registro; o atendimento mantém a sua data).
- **Sem valor a receber** (tudo por plano/recompensa): sem recebimento nem pendência, identificado como tal (422 ao tentar registrar).
- **Repetição:** mesma chave → mesmo resultado; chave diferente em recebimento já existente → 409; baixa repetida com chave igual não duplica; baixa de atendimento já baixado ou recebido → 409.
- **Baixa:** administrador informa motivo obrigatório (422 sem motivo), sai da lista, sem lançamento no caixa, conta como "justificado".
- **Vazio/carregando/erro:** estado vazio de pendências; botões bloqueados durante o envio com chave de idempotência; erro com nova tentativa; registro e entrada no caixa atômicos.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Ao concluir um atendimento avulso, o app do barbeiro sugere registrar o recebimento, com o valor dos itens a receber preenchido (itens avulsos: os não pagos por plano nem por recompensa) e a forma de pagamento a escolher | Must | Given um atendimento concluído, When o barbeiro registra, Then a entrada aparece no caixa com a forma de pagamento |
| R2 | O valor recebido é editável (maior que zero); a diferença para o valor dos itens a receber é guardada | Must | Given valor a receber 50,00 e recebido 45,00, When registra, Then guarda a diferença de 5,00 |
| R3 | Cada atendimento tem no máximo um recebimento; repetir o registro com a mesma chave é idempotente, e uma segunda tentativa com chave diferente recebe 409. Correção é ajuste no caixa (0045 R6), não novo recebimento | Must | Given recebimento registrado, When repete com a mesma chave, Then não duplica; Given dois registros simultâneos com chaves diferentes, When executam, Then um é aceito e o outro recebe 409 |
| R4 | O recebimento exige caixa aberto na unidade do atendimento (a do profissional no agendamento, 0043 e 0044 R11); sem caixa aberto, o registro é adiado e o atendimento fica como pendente (a pendência é derivada: atendimento avulso Concluído com valor a receber, sem recebimento e não baixado, R10) | Must | Given o caixa fechado, When tenta registrar, Then recebe 422 e o atendimento aparece nas pendências |
| R5 | Atendimentos sem valor a receber (todos os itens por plano e, quando a 0051 existir, por recompensa de fidelidade) não geram recebimento nem pendência e são identificados como tal; com itens mistos, o recebimento cobre só os itens avulsos | Must | Given atendimento por plano, When consulta as pendências, Then ele não aparece; Given itens por plano e avulso, When registra, Then o valor sugerido é só o dos itens avulsos (o caso da recompensa é verificado na 0051 R7) |
| R6 | O administrador registra, corrige (por ajuste, 0045) e consulta recebimentos na agenda da web, com a lista de pendências de recebimento | Must | Given três pendentes, When abre a lista, Then vê os três com filtros por data, profissional e unidade |
| R7 | O barbeiro registra e vê somente os recebimentos dos próprios atendimentos; o administrador, todos | Must | Given outro barbeiro, When tenta registrar atendimento alheio, Then recebe 403 |
| R8 | Cada registro gera auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given dois tenants, When cada um consulta, Then não vê o outro |
| R9 | Estados vazio, carregando e erro no app e na web; nenhum dado pessoal em log | Should | Given nenhuma pendência, When abre a lista, Then vê o estado vazio |
| R10 | O administrador pode **baixar** uma pendência de recebimento que não será cobrada (cortesia, erro de lançamento), informando motivo obrigatório (texto curto); a baixa é auditada, não lança valor no caixa, tira o atendimento da lista de pendências e o conta como "justificado" na métrica de sucesso; o barbeiro não baixa; o motivo (texto livre) nunca vai para logs nem para a auditoria em texto | Must | Given uma pendência, When o administrador a baixa com motivo, Then ela sai da lista, não há lançamento no caixa e há registro de auditoria sem dados pessoais; Given a baixa sem motivo, Then recebe 422; Given um barbeiro, When tenta baixar, Then recebe 403; Given um atendimento já baixado ou com recebimento, When baixa de novo, Then recebe 409; Given a mesma baixa repetida com a mesma chave de idempotência, Then não duplica |

## Contratos de dados
- `recebimento_atendimento`: `id`, `tenant_id`, `unidade_id`, `agendamento_id` (**único**), `valor_a_receber_centavos`, `valor_recebido_centavos` (>0), `diferenca_centavos` (recebido − a receber, com sinal), `forma_pagamento` (a da 0045 R2), `lancamento_caixa_id`, `registrado_por`, `chave_idempotencia`, `criado_em`. Sem PII; RLS por `tenant_id`.
- `baixa_pendencia_recebimento`: `id`, `tenant_id`, `agendamento_id` (único), `motivo` (texto livre curto; fora de logs e auditoria em texto), `baixado_por`, `chave_idempotencia`, `criado_em`.
- **Pendência não é tabela:** consulta derivada (avulso Concluído com valor a receber > 0, sem recebimento e sem baixa). Valor a receber = soma dos itens avulsos guardados no agendamento (preço do momento).
- Fonte de verdade do dinheiro: lançamento do caixa (0045); retenção: histórico financeiro não é apagado (`DATA.md`); texto de motivo anonimizável sem afetar totais.

## Integrações
- **Caixa (0045):** chamada por contrato público (ADR 0003) na mesma transação do recebimento; falha do caixa desfaz o recebimento. Origem do lançamento: atendimento; chave de idempotência derivada do agendamento.
- **Agenda/status (0019):** só lê o agendamento Concluído e seus itens; não escuta evento para criar pendência (é derivada).
- Sem serviço externo; sem timeout próprio. Caminho de falha: 422/409 acima, retry seguro pela chave.

## Decisões e premissas
- Decisão (spec): lançamento manual, comissão intacta, baixa com motivo pelo administrador, recebimento único por atendimento, correção só por ajuste.
- Premissa: o valor recebido pode ser maior ou menor que o a receber; a diferença guarda o sinal (gorjeta é backlog, mas R2 só exige valor > 0). Impacto: painel 0052. Reversível.
- Premissa: barbeiro vê a lista de pendências dos próprios atendimentos (para registrar), sem baixar.
- Premissa (spec): regularização de dia anterior = registrar no caixa aberto; atendimento baixado não aceita recebimento depois (409).
- Premissa: unicidade entre recebimento e baixa garantida por bloqueio da linha do agendamento na transação, não só por índice (duas tabelas).
- Premissa: código em `apps/api/src/modules/financeiro` (recebimento é financeiro); leitura do agendamento via contrato público de `agendamentos`.
- ADR a escrever: "Recebimento de atendimento: um por atendimento, pendência derivada e idempotência" (dinheiro, concorrência, idempotência): bloqueio do agendamento, chave de idempotência, 409 com chave diferente. Só passa a `aceito` com decisão do responsável.

## Abordagem
1. Escrever o domínio puro: cálculo do valor a receber (itens avulsos), diferença e regras de elegibilidade (TDD).
2. Criar migration Drizzle de `recebimento_atendimento` e `baixa_pendencia_recebimento` com RLS e índices únicos (SQL manual da política).
3. Implementar `RegistrarRecebimento` (bloqueio do agendamento, idempotência, lançamento no caixa na mesma transação) e o controller `POST /v1/atendimentos/{id}/recebimento`.
4. Implementar `ListarPendenciasRecebimento` (consulta derivada, filtros data, profissional, unidade) em `GET /v1/recebimentos/pendentes`.
5. Implementar `BaixarPendencia` (`POST /v1/atendimentos/{id}/baixa-recebimento`, motivo obrigatório, auditoria).
6. Gerar o cliente tipado (ADR 0011); tela de pendências e ação na agenda da web; ação no app do barbeiro.
7. Atualizar `API.md` e a matriz de auditoria de `SECURITY.md` (grupo financeiro).

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: registrar recebimento avulso com caixa aberto (valor a receber, forma, diferença, entrada no caixa atômica, RLS) | R1, R2, R3 (um recebimento), R4 (caixa aberto), R5, R8 | Unitário: valor a receber e diferença (plano, misto, 0). Integração (PostgreSQL real): entrada no extrato; atomicidade (falha do caixa desfaz); RLS entre tenants. E2E Playwright (API): registrar e ver a entrada | pendente |
| 2 | Idempotência e concorrência (mesma chave, 409 com chave diferente, dois registros simultâneos) e caixa fechado (422) | R3, R4 | Integração: duas requisições simultâneas → uma aceita e outra 409; repetição com a mesma chave não duplica; caixa fechado → 422 sem recebimento | pendente |
| 3 | Pendências derivadas e permissões do barbeiro/administrador | R4, R5, R6 (lista), R7, R8 | Integração: lista exclui plano, baixados e recebidos; filtros por data, profissional e unidade; barbeiro alheio → 403; RLS. E2E (API) | pendente |
| 4 | Baixa de pendência com motivo | R10, R8 | Integração: baixa sem motivo 422; barbeiro 403; repetida 409 / mesma chave idempotente; sem lançamento no caixa; auditoria sem PII; baixado não aceita recebimento (409) | pendente |
| 5 | Web: registrar e corrigir na agenda administrativa, lista de pendências, baixa | R6, R9, R10 | E2E Playwright (web): concluir → registrar → ver no caixa; lista de três pendências com filtros; baixa; estado vazio; checagem de console sem erro | pendente |
| 6 | App do barbeiro: sugestão ao concluir e registro posterior | R1, R2, R7, R9 | Testes de componente (sem E2E mobile): valor preenchido, editável, forma obrigatória, bloqueio durante envio, erro 422 de caixa fechado, estado vazio; checklist manual Android/iOS | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/domain/recebimento/*` — regras de valor a receber, diferença, elegibilidade.
- `apps/api/src/modules/financeiro/application/*` — casos de uso registrar, listar pendências, baixar.
- `apps/api/src/modules/financeiro/infrastructure/*` e migration Drizzle (RLS) — persistência.
- `apps/api/src/modules/financeiro/presentation/*` — controllers e DTOs OpenAPI.
- `apps/web/**` (agenda administrativa e pendências), `apps/mobile/**` (tela de conclusão do barbeiro).
- `.docs/API.md`, `.docs/SECURITY.md` — rotas e auditoria.
- Testes de integração e E2E nos respectivos workspaces (locais conforme a 0001).

## Testes
- Unitário: domínio (valor a receber, diferença, elegibilidade).
- Integração (PostgreSQL real): idempotência, concorrência, RLS, atomicidade com o caixa, permissões.
- E2E (Playwright, web e API): registrar, pendência, baixa.
- Manual: checklist mobile e web de `QA.md` §5; evidência sem dados pessoais. Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: dupla contagem (recebimento e baixa) por corrida. Mitigação: bloqueio da linha do agendamento e teste concorrente.
- Risco: esquecimento de registrar. Mitigação: lista de pendências e aviso no fechamento (0045).
- Risco: ADR/contrato do caixa (0045) mudar. Mitigação: usar só o contrato público.
- Rollback: migration reversível (tabelas novas, sem alterar existentes); desligar rotas e telas; lançamentos já feitos permanecem (histórico imutável) e se corrigem por ajuste.

## Critério de pronto
- [ ] Todos os Must (R1 a R8, R10) com teste verde; R9 verificado.
- [ ] Teste de isolamento entre tenants, de idempotência e de concorrência passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Nenhum dado pessoal ou motivo em log ou auditoria em texto.
- [ ] `API.md` e `SECURITY.md` atualizados; ADR criado.
- [ ] Checklist manual de `QA.md` §5 executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; comandos dos gates de `QA.md` são A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Valor recebido maior que o a receber é aceito? (default: sim, diferença com sinal) | R2, painel 0052 | Não | Bruno Lucildo |
| Interação baixa × recebimento: atendimento baixado não aceita recebimento (409), sem reabrir a baixa (default da spec) | R3, R10 | Não | Bruno Lucildo |
| Módulo de destino (`financeiro`) para recebimento | estrutura | Não | Bruno Lucildo |
