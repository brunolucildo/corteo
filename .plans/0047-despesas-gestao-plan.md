# Plano — Gestão de despesas

- **Status:** rascunho
- **Slug:** despesas-gestao
- **Spec:** `.specs/0047-despesas-gestao.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0047-despesas-gestao
- **Depende de (planos):** `.plans/0043-unidades-cadastro-plan.md` (unidade, unidade padrão, ponto de extensão da desativação R5), `.plans/0045-caixa-controle-plan.md` (saída de origem despesa, ajuste, caixa aberto); infraestrutura de jobs (pg-boss, ADR 0008) vinda das fases anteriores.
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec; pergunta não bloqueante sobre série recorrente com categoria/unidade desativada (ver Perguntas abertas).

## Contexto
A barbearia não tem controle do que gasta, do que vence e do que já pagou. A 0045 entrega o caixa; esta spec entrega o cadastro de despesas e a saída no caixa ao pagar. Usuário: administrador. Estado atual: nada implementado.

## Objetivo
O administrador lança despesas (com categoria, unidade e vencimento), vê vencidas e a vencer, paga gerando saída no caixa aberto da unidade uma única vez, e despesas recorrentes mensais geram o mês seguinte por job, sem duplicar.

## Não-objetivos
- Estrutura do caixa (0045) e resultado do período (0052).
- Boleto, integração bancária, comprovante, folha, nota fiscal.
- Gerar despesa automática a partir do fechamento de comissão; rateio entre unidades; pagamento retroativo.

## Usuários e permissões
Somente administrador (barbeiro e cliente recebem 403). Isolamento por barbearia com RLS (ADR 0004). Auditoria de criação, pagamento e cancelamento sem dados pessoais; descrição e motivo (texto livre) nunca em logs.

## Fluxos e estados
- **Estados:** A pagar → Paga; A pagar → Cancelada (motivo). Paga só é corrigida por ajuste do caixa (0045).
- **Feliz:** lançar → vence → pagar (forma de pagamento, caixa aberto) → saída no extrato.
- **Já Paga ao lançar:** equivale a lançar e pagar na mesma operação (forma e caixa aberto; data de pagamento = registro no caixa).
- **Recorrência:** job diário gera o mês seguinte (dia do vencimento da primeira; último dia em meses curtos sem deslocar o dia nos seguintes), uma vez por série e mês, recuperando meses faltantes até o próximo mês.
- **Erros:** caixa fechado ao pagar (422), valor inválido (422), pagamento concorrente/chave diferente (409), sem permissão (403), cancelar Paga (orientação ao ajuste).
- **Vazio/carregando:** estado vazio com "Nova despesa"; esqueleto; botões bloqueados no envio; pagar e cancelar idempotentes por chave.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria e edita categorias de despesa (nome único), podendo desativá-las sem apagar despesas existentes | Must | Given nome repetido, When salva, Then recebe 409 |
| R2 | O administrador lança uma despesa com valor em centavos maior que zero, categoria, unidade, vencimento, descrição e situação inicial A pagar (ou Paga já, o que equivale a lançar e pagar na mesma operação: exige forma de pagamento e caixa aberto, gera a saída e a data de pagamento é a do registro no caixa; pagamento retroativo não é suportado, premissa) | Must | Given valor zero, When salva, Then recebe 422 |
| R3 | Pagar uma despesa A pagar exige forma de pagamento e caixa aberto da unidade; gera a saída de origem despesa no caixa (0045) e marca como Paga uma única vez; repetir com a mesma chave de idempotência devolve o mesmo resultado, e uma segunda tentativa com chave diferente recebe 409 | Must | Given o caixa aberto, When paga, Then há uma saída no extrato e a despesa fica Paga; Given dois pagamentos simultâneos da mesma despesa, When executam, Then há uma só saída |
| R4 | Despesa marcada como recorrente mensal gera, por job diário, o lançamento de cada mês seguinte (dia de vencimento da primeira despesa da série; último dia em meses curtos, sem deslocar o dia nos meses seguintes), A pagar, uma só vez por série e mês; se o job atrasar, recupera os meses faltantes até o próximo mês, sem gerar além dele | Must | Given recorrência, When o job roda duas vezes, Then há um só lançamento do mês; Given vencimento dia 31, When gera fevereiro e março, Then vencem em 28 (ou 29) e 31 |
| R5 | A lista de despesas filtra por período, categoria, unidade e situação, e destaca vencidas e a vencer nos próximos 7 dias | Must | Given vencimento ontem, When lista, Then aparece como vencida |
| R6 | O administrador cancela uma despesa A pagar com motivo; despesa Paga só é desfeita por ajuste no caixa (0045) | Must | Given uma Paga, When tenta cancelar, Then é orientado ao ajuste |
| R7 | Alterar ou encerrar a recorrência vale para os próximos meses e não muda os lançamentos já gerados | Must | Given a recorrência encerrada, When o mês vira, Then não gera lançamento |
| R8 | Somente administradores acessam; dados isolados por barbearia com RLS; criação, pagamento e cancelamento geram auditoria sem dados pessoais; descrição e motivo (texto livre) nunca vão para logs | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R9 | Telas na web (lista, formulário, pagamento) com estados vazio, carregando e erro | Should | Given nenhuma despesa, When abre, Then vê o estado vazio com a ação "Nova despesa" |
| R10 | Desativar uma unidade (0043 R5) com despesas A pagar nela é recusado com 409 e a orientação de quitá-las ou cancelá-las antes; despesas Pagas ou Canceladas não bloqueiam | Must | Given uma unidade com uma despesa A pagar, When o administrador a desativa, Then recebe 409 com a orientação; Given a despesa paga ou cancelada, When desativa (sem outros bloqueios), Then é aceito |

## Contratos de dados
- `categoria_despesa`: `id`, `tenant_id`, `nome` (único por barbearia), `ativa`.
- `serie_despesa` (recorrência): `id`, `tenant_id`, `unidade_id`, `categoria_id`, `valor_centavos`, `dia_vencimento`, `descricao`, `ativa`, `data_fim` (nula = indefinida), `criado_em`.
- `despesa`: `id`, `tenant_id`, `unidade_id`, `categoria_id`, `serie_id` (opcional), `competencia` (mês), `valor_centavos` (>0), `vencimento` (data no fuso da barbearia), `descricao`, `situacao` (a_pagar, paga, cancelada), `pago_em`, `forma_pagamento`, `lancamento_caixa_id`, `motivo_cancelamento`, `chave_pagamento`. Índice único `(serie_id, competencia)`.
- Despesa não é apagada; PII: nenhuma (descrição livre fora de logs). Retenção: histórico financeiro permanece (`DATA.md`).

## Integrações
- **Caixa (0045):** pagamento chama o contrato público do caixa na mesma transação; sem caixa aberto → 422 e nada muda.
- **pg-boss (ADR 0008):** job diário de recorrência, idempotente por `(série, competência)`, repetição em falha; ao falhar, a próxima execução recupera os meses faltantes.
- **Unidades (0043 R5):** registra a verificação "despesas A pagar" no ponto de extensão da desativação da unidade.

## Decisões e premissas
- Decisão (spec): categorias, vencimento, situação e recorrência mensal; pagar gera saída no caixa; R10 bloqueia desativar unidade com A pagar.
- Premissa (spec): despesas gerais ficam na unidade padrão; sem data final a série continua até ser encerrada; Paga desfeita por ajuste permanece Paga na lista.
- Premissa: módulo `financeiro` (submódulo `despesas`); job registrado no `financeiro`. Reversível.
- Premissa: dia do vencimento da série fica guardado para evitar o deslocamento (31 → 28 → 31).
- Dúvida em aberto (não bloqueante): job com categoria ou unidade da série inativa; sugestão: gerar e sinalizar, mas isso deixa A pagar em unidade inativa (conflito com R10). Default conservador do plano: **pausar a série e sinalizar** quando a unidade estiver inativa e gerar com sinal quando só a categoria estiver inativa; confirmar com o responsável.
- ADR a escrever: "Recorrência mensal de despesas: geração por job idempotente e regra de dia de vencimento" (dinheiro, concorrência, idempotência de job e de pagamento).

## Abordagem
1. Domínio (TDD): cálculo da data de vencimento por mês (fim de mês), máquina de estados da despesa e regra de geração de meses faltantes.
2. Migrations Drizzle das três tabelas com RLS e índice único `(serie_id, competencia)`.
3. Casos de uso: criar/editar/desativar categoria; lançar despesa (a pagar ou já paga); listar com filtros e destaque de vencidas/7 dias; pagar (bloqueio da despesa, idempotência, saída no caixa); cancelar; encerrar/alterar série.
4. Job diário de geração, com transação por série e recuperação de meses.
5. Registrar a verificação da R10 na desativação da unidade.
6. Controllers `/v1/despesas`, `/v1/categorias-despesa`, `/v1/despesas/{id}/pagamento`, `/v1/despesas/{id}/cancelamento`; cliente tipado.
7. Telas web (lista, formulário, pagamento); atualizar `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: lançar despesa A pagar (categoria mínima) e pagar com saída no caixa, atômico e idempotente | R1, R2, R3, R8 | Integração: saída no extrato e despesa Paga; dois pagamentos simultâneos → uma saída; chave diferente → 409; caixa fechado → 422; valor 0 → 422; RLS e barbeiro 403. E2E API | pendente |
| 2 | Categorias, edição, cancelamento e lançamento já Paga | R1, R2, R6 | Integração: nome repetido 409; categoria desativada preserva despesas; cancelar Paga orienta ao ajuste; já Paga exige forma e caixa | pendente |
| 3 | Lista com filtros, vencidas e a vencer em 7 dias | R5 | Integração: filtros por período, categoria, unidade e situação; vencimento ontem → vencida; fuso da barbearia | pendente |
| 4 | Recorrência mensal por job | R4, R7 | Unitário: fim de mês (31 → 28/29 → 31), recuperação de meses; integração com pg-boss: job duas vezes → um lançamento; atraso recupera até o próximo mês; encerrar a série não gera | pendente |
| 5 | Bloqueio na desativação de unidade | R10 | Integração: unidade com A pagar → 409 com orientação; com Paga ou Cancelada → aceita (sem outros bloqueios) | pendente |
| 6 | Telas web e fechamento | R9, R8 | E2E Playwright (web): lançar, pagar, ver saída no caixa, cancelar, estado vazio; auditoria sem PII; console limpo | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/despesas/*` — domínio, casos de uso, repositórios, controllers e job.
- Migration Drizzle (tabelas e RLS); registro do job pg-boss.
- `apps/web/**` — telas de despesas.
- `.docs/API.md` — rotas; `.docs/SECURITY.md` — auditoria.

## Testes
- Unitário: datas de vencimento, estados, geração de meses.
- Integração (PostgreSQL real): RLS, concorrência de pagamento, idempotência do job e do pagamento, bloqueio de unidade.
- E2E (Playwright, web e API): fluxo lançar–pagar–cancelar.
- Manual: checklist web de `QA.md` §5. Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: job duplicar ou pular meses (relógio e fuso). Mitigação: índice único e relógio injetável nos testes.
- Risco: série em unidade inativa gerando pendência (R10). Mitigação: default de pausar e sinalizar.
- Risco: pagamento duplicado em concorrência. Mitigação: bloqueio da linha e chave.
- Rollback: migration de tabelas novas; desabilitar o job e as rotas; saídas já lançadas ficam no caixa (corrigem-se por ajuste).

## Critério de pronto
- [ ] Todos os Must (R1 a R8, R10) com teste verde; R9 verificado.
- [ ] Testes de idempotência (pagamento e job), concorrência e isolamento entre tenants passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Sem dado pessoal, descrição ou motivo em logs.
- [ ] `API.md` e `SECURITY.md` atualizados; ADR criado.
- [ ] Checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Job com categoria ou unidade da série desativada (conflita com R10; default do plano: pausar a série se a unidade estiver inativa) | R4, R10 | Não | Bruno Lucildo |
| Submódulo `despesas` dentro de `financeiro` | estrutura | Não | Bruno Lucildo |
