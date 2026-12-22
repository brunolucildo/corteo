# Plano — Caixa: controle por unidade e dia

- **Status:** rascunho
- **Slug:** 0045-caixa-controle
- **Spec:** `.specs/0045-caixa-controle.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução (`.plans/fase-5-evolucao-breakdown.md`)
- **Branch sugerida:** feat/0045-caixa-controle (a partir da branch da 0044)
- **Depende de (planos):** `0022-pagamentos-gateway`, `0043-unidades-cadastro`; consome `0020-notificacoes-basicas` (eventos por tabela e job), `0023-assinaturas-gestao` e `0026-financeiro-recebimentos` (pagamento manual)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante em aberto (as 3 do mapa foram decididas em 2026-12-22: entrada de mensalidade pendente até o próximo caixa aberto; valor contado só de dinheiro físico)

## Contexto
O produto só estima receita por cobranças; não há controle de caixa. A 0045 cria o caixa por unidade e dia (abertura com saldo inicial, lançamentos de entrada e saída, fechamento com conferência, ajustes sem apagar) e recebe automaticamente as mensalidades confirmadas. Habilitadora das 0046, 0047, 0049 e 0052. O app não processa pagamento: tudo é registro. Estado atual: nada implementado.

## Objetivo
O administrador opera o caixa da unidade (abrir, lançar, estornar por ajuste, fechar com diferença apurada só do dinheiro físico), e cada mensalidade confirmada entra uma única vez na unidade padrão, ficando pendente quando não há caixa aberto e sendo lançada no próximo caixa aberto, sem perder nem duplicar.

## Não-objetivos
- Recebimento do atendimento concluído (0046); venda de produtos (0049); despesas e pagamento delas (0047).
- Conciliação bancária, maquininhas, nota fiscal e pagamento presencial processado pelo app.
- Painéis e relatórios de resultado (0052).

## Usuários e permissões
- Administrador: abre, lança, ajusta, fecha e consulta o caixa de qualquer unidade.
- Barbeiro: não vê movimentos (403); só lança via 0046 (outra spec).
- Isolamento: `tenant_id` e RLS em todas as tabelas; cada caixa pertence a uma unidade; observação e motivo (texto livre) nunca vão para logs (R9).

## Fluxos e estados
- Estados do caixa: Aberto → Fechado; um aberto por unidade (índice único parcial); só unidade ativa abre.
- Feliz: abrir (saldo inicial em dinheiro) → lançar → conferir saldo → fechar com valor contado em dinheiro; cartão, Pix e outro aparecem à parte, sem diferença.
- Erro: caixa fechado (422), caixa duplicado (409), valor inválido (422), 403; caixa de dia anterior aberto bloqueia nova abertura (R7).
- Concorrência: lançamento simultâneo ao fechamento entra antes ou é recusado (422); abertura simultânea decidida pelo índice único.
- Retry: abertura, lançamento (mesma chave de idempotência) e fechamento não duplicam; a entrada automática de mensalidade é única por cobrança.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador abre o caixa da unidade no dia informando o saldo inicial (maior ou igual a zero); há no máximo um caixa aberto por unidade, e só unidade ativa abre caixa | Must | Given caixa aberto, When tenta abrir outro na mesma unidade, Then recebe 409; Given duas aberturas simultâneas, When executam, Then uma recebe 201 e a outra 409 |
| R2 | Lançamentos de entrada e de saída exigem valor em centavos maior que zero, forma de pagamento, categoria e data (o instante do registro, dia no fuso da barbearia); cada lançamento guarda também a origem (mensalidade, atendimento, venda de produto, despesa ou manual), definida pelo sistema, e aceita chave de idempotência; só são aceitos com o caixa aberto | Must | Given o caixa fechado, When lança, Then recebe 422 |
| R3 | Mensalidades confirmadas (pelo gateway ou registradas manualmente, 0022) entram automaticamente como entrada de origem mensalidade na unidade padrão (0043; premissa), uma única vez por cobrança (chave: identificador da cobrança). Sem caixa aberto na unidade padrão, a entrada fica pendente de caixa, guarda a data real da confirmação e é lançada no próximo caixa aberto dessa unidade, sem perder nem duplicar (decidido, seção 11) | Must | Given a cobrança paga repetida, When o evento chega duas vezes, Then há um só lançamento; Given a unidade padrão sem caixa aberto, When a cobrança é paga, Then a entrada fica pendente de caixa com a data real do pagamento; When o caixa da unidade padrão é aberto, Then ela é lançada uma única vez |
| R4 | O saldo em dinheiro é o saldo inicial (em dinheiro, premissa) mais as entradas em dinheiro menos as saídas em dinheiro; o resumo do caixa mostra, separados e sem saldo conferível, os totais das demais formas (cartão de débito, cartão de crédito, Pix e outro), e o extrato lista todos os lançamentos do dia e do período em ordem | Must | Given saldo inicial 50,00, entrada em dinheiro de 30,00, saída em dinheiro de 10,00 e entrada em Pix de 40,00, When consulta, Then o saldo em dinheiro é 70,00 e o resumo mostra 40,00 em Pix à parte |
| R5 | O fechamento informa o valor contado apenas do dinheiro físico e registra a diferença (sobra ou falta) contra o saldo em dinheiro; as demais formas aparecem separadas no resumo, sem diferença apurada; o caixa fechado não aceita novos lançamentos | Must | Given saldo em dinheiro 100,00 e contado 98,00, When fecha, Then a diferença registrada é falta de 2,00; Given entradas em cartão e Pix no dia, When fecha, Then elas constam no resumo por forma e não entram na diferença |
| R6 | Lançamentos não são editados nem apagados; a correção é um ajuste vinculado ao original, de sentido contrário e valor entre 0,01 e o que ainda não foi ajustado dele, com motivo obrigatório e auditoria; o ajuste entra no caixa aberto da unidade (data do registro), mesmo que o original seja de caixa já fechado, e corrigir um valor é ajustar e lançar de novo | Must | Given um lançamento errado, When corrige, Then há um ajuste e o original permanece |
| R7 | Um caixa esquecido aberto de dias anteriores é sinalizado e deve ser fechado antes de abrir outro | Should | Given caixa aberto de ontem, When tenta abrir o de hoje, Then é orientado a fechar o anterior |
| R8 | Somente administradores operam o caixa e veem seus movimentos; barbeiros só lançam pela 0046 | Must | Given um barbeiro, When consulta o extrato, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS; cada caixa pertence a uma unidade; auditoria sem dados pessoais; observação e motivo (texto livre) nunca vão para logs | Must | Given duas barbearias, When cada uma consulta, Then não vê a outra |
| R10 | Telas na web: abertura, lançamento, extrato e fechamento, com estados vazio, carregando e erro | Should | Given nenhum caixa aberto, When abre a tela, Then vê a ação "Abrir caixa" |
| R11 | Desativar uma unidade (0043 R5) com caixa aberto é recusado com 409 e a orientação de fechar o caixa antes; com o caixa fechado, a verificação não bloqueia | Must | Given uma unidade com caixa aberto, When o administrador a desativa, Then recebe 409 com a orientação de fechar o caixa; Given o caixa fechado, When desativa (sem outros bloqueios), Then é aceito |

## Contratos de dados
- `caixa` (tenant_id, unidade_id, aberto_em, dia no fuso da barbearia, saldo_inicial_centavos ≥ 0, fechado_em, valor_contado_centavos, diferenca_centavos, estado); índice único parcial (tenant_id, unidade_id) onde estado = Aberto.
- `lancamento_caixa` (caixa_id, sentido, valor_centavos > 0, forma_pagamento: dinheiro, cartão de débito, cartão de crédito, Pix, outro; categoria; origem: mensalidade, atendimento, venda_produto, despesa, manual, ajuste; chave_idempotencia única por tenant; cobranca_id único por origem mensalidade; ajuste_de_id para ajustes; observação). Imutável: sem UPDATE/DELETE.
- `entrada_pendente_caixa` (cobranca_id único, valor, forma, data real da confirmação, estado Pendente/Lançada) para mensalidades sem caixa aberto na unidade padrão.
- Dinheiro em inteiro de centavos (BRL). Auditoria sem dados pessoais. Retenção: histórico financeiro não é apagado (`DATA.md` §1); a anonimização (0035) não toca lançamentos de caixa (sem dado pessoal).

## Integrações
- Evento "cobrança paga" (0022, pelo gateway ou registro manual): consumido pelo padrão de evento em tabela + job pg-boss (ADR 0008, decisão de entrega da Fase 2), consumidor idempotente pela chave cobranca_id.
- Sem chamada ao Mercado Pago. Falha do job: repetição automática; sem caixa aberto → pendência, nunca descarte; duplicidade impedida pela chave única.
- Abertura do caixa da unidade padrão dispara o lançamento das pendências na mesma transação (ou job idempotente), com a data real preservada.

## Decisões e premissas
- Decisão (2026-12-22): entrada pendente de caixa para mensalidade sem caixa aberto, com data real da confirmação.
- Decisão (2026-12-22): fechamento confere apenas o dinheiro físico; demais formas separadas, sem diferença (R4, R5).
- Premissas da spec: mensalidades na unidade padrão; um caixa por unidade e dia aberto e fechado manualmente; saldo inicial em dinheiro; dia do caixa = data de abertura no fuso da barbearia; ajuste pode corrigir caixa fechado (entra no caixa aberto).
- Sugestão da spec (pergunta aberta não bloqueante): categorias do lançamento manual em lista fixa curta, saída permitida com aviso se o saldo ficar negativo.
- ADR a escrever: "Modelo do caixa" (lançamentos imutáveis com ajuste, unicidade do caixa aberto, entrada pendente de mensalidade); `aceito` só com aprovação do responsável.
- R11: a verificação de caixa aberto no desativar unidade (0043 R5) é implementada e testada aqui.

## Abordagem
1. Escrever o ADR (proposto) e a migration (tabelas, índices únicos parciais, RLS, sem UPDATE/DELETE por política) com `down`.
2. Caso de uso de abertura (R1, R7) com tratamento do índice único e unidade ativa.
3. Lançamentos com chave de idempotência, validações e origem definida pelo sistema (R2).
4. Cálculo do saldo em dinheiro e resumo por forma (R4) e extrato (dia e período).
5. Fechamento com valor contado e diferença; concorrência com lançamento (R5).
6. Ajuste vinculado ao original com limite e motivo (R6).
7. Consumidor da "cobrança paga" para a unidade padrão, entrada pendente e lançamento na abertura (R3).
8. Integração com a desativação de unidade (R11), telas web (R10) e autorização/auditoria (R8, R9).

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: abrir caixa (um por unidade, 409 no duplicado) e lançar uma entrada manual idempotente, via API | R1, R2, R9 | Integração: abertura simultânea (201 e 409), unidade inativa, lançamento com caixa fechado (422) e idempotência, RLS entre barbearias | pendente |
| 2 | Saldo em dinheiro, resumo por forma e extrato do dia e do período | R4 | Unitário (TDD, domínio): exemplo 50,00 + 30,00 − 10,00 = 70,00 em dinheiro, Pix 40,00 à parte; integração: extrato em ordem | pendente |
| 3 | Fechamento com valor contado só do dinheiro, diferença, bloqueio de novos lançamentos e concorrência | R5 | Unitário: falta de 2,00; integração: lançamento simultâneo ao fechamento entra antes ou 422; fechar duas vezes é idempotente | pendente |
| 4 | Ajuste (estorno) vinculado ao original, imutabilidade e caixa de dia anterior esquecido | R6, R7 | Unitário: limite do ajuste (0,01 até o saldo ajustável); integração: original permanece, ajuste entra no caixa aberto, motivo obrigatório, auditoria | pendente |
| 5 | Entrada automática da mensalidade e pendência de caixa | R3 | Integração: evento repetido gera um lançamento; sem caixa aberto fica pendente com a data real; abertura lança uma única vez; pagamento manual (0022) também entra | pendente |
| 6 | Permissões, desativação de unidade com caixa aberto e telas web | R8, R10, R11 | Integração: barbeiro 403, desativar unidade com caixa aberto 409 e com caixa fechado aceito; E2E Playwright: abrir, lançar, ajustar e fechar pela web; estados vazio, carregando e erro | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/` — caixa, lançamento, ajuste, entrada pendente
- `apps/api/src/modules/pagamentos/` — evento "cobrança paga" (contrato público)
- `apps/api/src/database/migrations/` — tabelas do caixa, índices parciais e RLS
- `apps/api/src/modules/profissionais/` (unidades) — verificação de caixa aberto no desativar
- `apps/web/` — telas do caixa; `packages/` — cliente gerado
- `.adrs/NNNN-modelo-do-caixa.md`; `.docs/DATA.md`, `API.md`, `BUSINESS.md`
- `.plans/0045-caixa-controle-plan.md`

## Testes
- Unitário: saldo, resumo por forma, diferença do fechamento e limite do ajuste (TDD, sem banco).
- Integração: unicidade do caixa aberto, idempotência de lançamento e de mensalidade, pendência e lançamento na abertura, imutabilidade (sem UPDATE/DELETE), RLS, desativação de unidade; PostgreSQL real em contêiner.
- E2E: Playwright (web e API): ciclo abrir, lançar, ajustar e fechar; gate 3 de `QA.md`.
- Manual: conferir o fechamento com dinheiro, cartão e Pix; abrir o caixa depois de uma mensalidade confirmada sem caixa aberto; temas claro e escuro.

## Riscos e rollback
- Risco: mensalidade sem unidade definida → unidade padrão (premissa) e pendência de caixa.
- Risco: caixa esquecido aberto → sinalização e bloqueio de nova abertura.
- Risco: lançamento duplicado ou perdido → chaves únicas e consumidor idempotente.
- Risco: dado financeiro alterado → imutabilidade por política de banco; correção só por ajuste.
- Rollback: `down` das tabelas só é seguro antes de haver lançamentos; em produção reverter o PR e desativar os consumidores, mantendo os dados (histórico financeiro não se apaga).

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] ADR do caixa escrito e aceito pelo responsável
- [ ] Testes de idempotência, concorrência e RLS verdes (suíte obrigatória, `TESTING.md` §5)
- [ ] `DATA.md`, `API.md` e `BUSINESS.md` atualizados
- [ ] Nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Categorias do lançamento manual (lista fixa curta) e saída com saldo negativo (permitir com aviso), sugestão da spec | R2 | Não | Bruno Lucildo |
| Premissa: mensalidades sempre na unidade padrão, sem troca nesta fase | modelo e painéis (0052) | Não | Bruno Lucildo |
| Confirmar o ADR do modelo do caixa antes da migration (tabelas financeiras novas) | modelo de dados | Sim, para a fatia 1 | Bruno Lucildo |
