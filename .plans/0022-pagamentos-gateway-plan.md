# Plano — Gateway de pagamentos (Mercado Pago)

- **Status:** rascunho
- **Slug:** pagamentos-gateway
- **Spec:** `.specs/0022-pagamentos-gateway.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0022-pagamentos-gateway
- **Depende de (planos):** Fase 1: `0001-plataforma-esqueleto`, `0002-barbearias-isolamento`, `0005-identidade-vinculos-papeis`; Fase 2: `0011-agendamentos-nucleo` (tabela de eventos transacional) e `0020-notificacoes-basicas` (processador de eventos por job)
- **Bloqueios herdados da spec:** **pergunta bloqueante: condições do Mercado Pago** (conta de pessoa física, Pix ou link, webhook, ambiente de teste, limites do plano gratuito). A fatia 1 fica `bloqueada` até a resposta explícita do responsável; as demais ficam planejadas atrás da interface do ADR 0015 com o adaptador falso. A fatia do adaptador real (7) também depende da resposta.

## Contexto
Só assinaturas são cobradas. O Corteo gera **uma cobrança por mês** (Pix ou link) e confirma por webhook; sem recorrência automática do gateway. O domínio nunca conhece o Mercado Pago (ADR 0015). É a spec habilitadora de 0023, 0025, 0026, 0030 e 0031. O webhook não traz `X-Barbearia`: o tenant sai da referência da cobrança.

## Objetivo
Cobranças criadas, pagas (webhook, conciliação ou registro manual) e canceladas sem nunca pagar duas vezes, com evento "cobrança paga" na transação e tudo testável sem rede pelo adaptador falso.

## Não-objetivos
Geração mensal e ciclo (0023), vencimento/tolerância/suspensão/avisos (0025), telas financeiras (0026) e do cliente (0031), pagamento de serviço avulso, cartão salvo, estorno e reembolso.

## Usuários e permissões
Administrador: registra pagamento manual, cancela cobrança Pendente, consulta o histórico de qualquer cliente. Cliente: só o próprio histórico. Barbeiro: sem acesso. Webhook: chamada sem sessão, autenticada por assinatura do provedor, executada com o papel administrativo do banco só para resolver o tenant e depois no contexto do tenant (ADR 0004). Isolamento por RLS.

## Fluxos e estados
- Feliz: módulo chamador pede cobrança → gateway devolve Pix/link → cliente paga → webhook valida e consulta o gateway → cobrança Paga + evento.
- Estados da cobrança: Pendente, Vencida (transição pela 0025), Paga, Cancelada.
- Erro: gateway indisponível (criação falha com mensagem clara; chamador repete), notificação inválida (recusada, nada muda), divergência de valor (não vira Paga; registrada para revisão), cobrança inexistente.
- Retry: webhook, job e registro manual repetidos não duplicam; cancelar cobrança Paga é recusado.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Existe uma interface de gateway (criar cobrança, consultar situação, validar notificação) com adaptador do Mercado Pago e adaptador falso | Must | Given o adaptador falso, When o teste cria e paga uma cobrança, Then o fluxo completo roda sem rede |
| R2 | Outro módulo cria uma cobrança informando valor em centavos, vencimento, origem (tipo e identificador) e pagador; a cobrança nasce Pendente. Estados da cobrança: Pendente, Vencida (transição feita pela 0025), Paga e Cancelada. Repetir o pedido da mesma origem e ciclo devolve a cobrança existente, sem criar outra | Must | Given os dados válidos, When cria, Then retorna a cobrança com os dados de pagamento (Pix ou link); Given o mesmo pedido repetido, When cria, Then devolve a mesma cobrança |
| R3 | O webhook valida a autenticidade da notificação e confirma a situação consultando o gateway antes de marcar a cobrança como Paga | Must | Given uma notificação sem assinatura válida, When chega, Then é recusada e nada muda |
| R4 | O processamento é idempotente: a mesma notificação ou o mesmo pagamento tratado mais de uma vez gera um único pagamento; cada notificação recebida é registrada com identificador externo único antes de ser processada (`API.md` §4) | Must | Given a notificação repetida, When processa duas vezes, Then há um só pagamento e um só evento |
| R5 | Cobrança Paga publica o evento "cobrança paga" (tabela de eventos transacional) e não pode ser paga de novo | Must | Given cobrança Paga, When chega outro pagamento, Then é registrado como divergência sem alterar a cobrança |
| R6 | O administrador registra manualmente o pagamento de uma mensalidade Pendente ou Vencida, com forma e data, e a cobrança passa a Paga | Must | Given cobrança Pendente, When registra, Then fica Paga com origem "manual" e auditoria; Given um barbeiro ou um cliente, When tenta registrar, Then recebe 403 |
| R7 | O administrador cancela uma cobrança Pendente (ex.: assinatura cancelada), sem apagar o histórico | Must | Given cobrança Pendente, When cancela, Then fica Cancelada e permanece no histórico |
| R8 | Um job concilia periodicamente cobranças Pendentes e Vencidas com o gateway, com timeout e repetição limitada | Must | Given webhook perdido, When o job roda, Then a cobrança paga é confirmada |
| R9 | O histórico de cobranças de uma origem e de um cliente é consultável com paginação; o administrador consulta o de qualquer cliente, o cliente só o próprio e o barbeiro não tem acesso | Must | Given um cliente, When consulta, Then lista as cobranças em ordem decrescente; Given o histórico de outro cliente, When consulta, Then recebe 403 ou 404; Given um barbeiro, Then recebe 403 |
| R10 | Segredos e payload bruto nunca são logados nem gravados em resposta de erro; dados pessoais do pagador seguem o mínimo | Must | Given um erro do gateway, When inspeciona os logs, Then não há segredo nem payload completo |
| R11 | O webhook resolve a barbearia pela referência da cobrança e executa no contexto do tenant correto | Must | Given duas barbearias, When chega pagamento de A, Then só A é alterada |

## Contratos de dados
- `cobranca`: `id`, `tenant_id`, `valor_centavos`, `vencimento` (data no fuso da barbearia), `estado`, `origem_tipo`, `origem_id`, `ciclo` (chave de idempotência `(tenant_id, origem_tipo, origem_id, ciclo)` única), `pagador_ref` (referência à pessoa, sem copiar CPF), `referencia_externa`, `dados_pagamento` (Pix copia-e-cola/link e validade), timestamps. Pagador mínimo; CPF só se o provedor exigir (a conferir).
- `pagamento`: `id`, `cobranca_id`, `valor_centavos`, `forma`, `origem` (`gateway` | `manual`), `pago_em`, `chave_idempotencia` única por cobrança.
- `evento_gateway`: `id_externo` único, `tipo`, `recebido_em`, `processado_em`, `resultado`; **só campos mínimos**, nunca o corpo bruto completo. `divergencia_pagamento`: motivo e referência.
- Retenção: histórico financeiro não é apagado (anonimização no pedido de exclusão, ADR 0014).

## Integrações
Mercado Pago (condições **a conferir**, bloqueante), atrás da interface `GatewayPagamento` em `pagamentos/domain`; adaptador falso nos testes e na demonstração local.
- Autenticação: segredos só por variável de ambiente; validação do webhook por assinatura do provedor **e** consulta à API do gateway antes de confirmar (premissa da spec).
- Timeout **premissa**: 10 s por chamada. Retry: consultas e conciliação com até 3 tentativas e espera crescente (2 s, 8 s, 30 s); criação só é repetida porque a cobrança é única por origem e ciclo. Conciliação **premissa**: a cada 15 min para Pendentes e Vencidas. Valores finais em `INTEGRATIONS.md` após conferir o provedor.
- Falha esgotada: cobrança continua Pendente e o registro manual segue disponível. Idempotência: `id_externo` único registrado antes de processar.

## Decisões e premissas
- Decisão (spec): cobrança mensal gerada pelo Corteo; sem recorrência do gateway; Mercado Pago atrás de interface.
- Premissa: ao receber o webhook consulta-se o gateway antes de confirmar. Premissa: divergências ficam em tabela consultável por API, sem tela nesta fase (sugestão da spec).
- Premissa: o endpoint do webhook é público (`/v1/webhooks/mercado-pago`), sem `X-Barbearia`, com limite de taxa próprio. Impacto: segurança.
- Premissa: registro manual aceita chave de idempotência opcional no cabeçalho (a 0026 R5 exige repetição segura). Impacto: R6; **inconsistência a corrigir na spec** (0022 R6 não cita a chave).
- Dúvida (não bloqueante): validade do Pix/link e como obter novos dados para cobrança Pendente ou Vencida com Pix expirado (0031 mostra "como pagar" também na Vencida). Premissa: endpoint de "renovar dados de pagamento" reaproveita a mesma cobrança.

## Abordagem
1. Antes de qualquer código de adaptador real: o responsável responde a pergunta bloqueante; registrar o resultado em `INTEGRATIONS.md` e, se mudar algo, em ADR.
2. Definir a interface de gateway e o adaptador falso (determinístico, com simulação de pagamento e de falha).
3. Domínio `Cobranca`/`Pagamento` (TDD, estados e idempotência) e migrations com RLS.
4. Casos de uso: criar, consultar histórico, registrar manual, cancelar, processar notificação, conciliar.
5. Endpoint do webhook; job de conciliação com pg-boss.
6. Adaptador Mercado Pago real, contra o ambiente de teste do provedor (sem dados reais).
7. Atualizar `API.md`, `SECURITY.md`, `INTEGRATIONS.md`, `OBSERVABILITY.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | **Conferir as condições do Mercado Pago** com o responsável e registrar em `INTEGRATIONS.md`/ADR (assinatura do webhook, Pix ou link, sandbox, limites) | R3, R8, R10 (viabilidade) | Verificação documental: respostas registradas; teste manual no ambiente de teste do provedor, sem dados reais | bloqueada |
| 2 | Caminho mais fino com adaptador falso: interface + `cobranca` + criação idempotente por origem e ciclo, devolvendo dados de pagamento | R1, R2 | Unitário do domínio; integração (Postgres real): mesmo pedido repetido devolve a mesma cobrança, RLS; E2E API Playwright com adaptador falso | pendente |
| 3 | Webhook idempotente e evento "cobrança paga": assinatura, consulta ao gateway, registro único da notificação, tenant resolvido pela referência, divergência | R3, R4, R5, R11 | Integração: assinatura inválida recusada, notificação repetida = 1 pagamento e 1 evento, segundo pagamento vira divergência, A não afeta B; E2E API (criar, pagar, repetir) | pendente |
| 4 | Registro manual e cancelamento com auditoria | R6, R7 | Integração: Pendente/Vencida → Paga manual com auditoria; 403 barbeiro e cliente; cancelar Paga recusado; Cancelada permanece no histórico; E2E API | pendente |
| 5 | Histórico paginado e permissões | R9 | Integração: cliente vê só o próprio, 403/404 em alheio, 403 barbeiro, ordem decrescente | pendente |
| 6 | Conciliação por job com timeout e retry limitado; logs sem segredo nem payload | R8, R10 | Integração com pg-boss e adaptador falso: webhook perdido é confirmado, falha esgotada mantém Pendente; inspeção de logs sem segredo/payload | pendente |
| 7 | Adaptador Mercado Pago real atrás da interface | R1, R3, R8, R10 | Teste de contrato do adaptador contra o ambiente de teste do provedor; os mesmos testes de integração da interface rodam com o falso | bloqueada |

## Arquivos previstos
- `apps/api/src/modules/pagamentos/domain/{cobranca.ts,pagamento.ts,gateway-pagamento.ts}` — domínio e porta.
- `apps/api/src/modules/pagamentos/application/*.ts` — casos de uso (um por fluxo).
- `apps/api/src/modules/pagamentos/infrastructure/{gateway-falso.ts,gateway-mercado-pago.ts,repositorios}` — adaptadores e Drizzle.
- `apps/api/src/modules/pagamentos/presentation/{cobrancas.controller.ts,webhook-mercado-pago.controller.ts}`.
- `apps/api/src/db/migrations/` — `cobranca`, `pagamento`, `evento_gateway`, `divergencia_pagamento`, RLS.
- `.docs/INTEGRATIONS.md`, `.docs/SECURITY.md`, `.docs/API.md`, `.docs/OBSERVABILITY.md`; `.adrs/`.

## Testes
- Unitário: estados, idempotência, comparação de valor.
- Integração (Postgres real): idempotência, RLS, webhook, conciliação.
- E2E: Playwright de API com adaptador falso (criar, pagar, repetir, manual, cancelar).
- Manual: um pagamento no ambiente de teste do provedor, após a fatia 1.

## Riscos e rollback
- Risco: condições do provedor inviabilizam o gateway. Mitigação: interface trocável e adaptador falso; fatias 2 a 6 não dependem do provedor.
- Risco: webhook perdido ou repetido. Mitigação: idempotência e conciliação.
- Risco: vazamento de segredo ou payload. Mitigação: lista de campos permitidos nos logs e teste de log.
- Rollback: migrations aditivas; desabilitar o endpoint do webhook e o job; reverter o PR. Cobranças já criadas permanecem para registro manual.

## Critério de pronto
- [ ] R1 a R11 verificados (sem Should).
- [ ] Resposta à pergunta bloqueante registrada em `INTEGRATIONS.md` (fatias 1 e 7 desbloqueadas) ou spec atualizada.
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); testes obrigatórios de idempotência de pagamento e de isolamento rodados.
- [ ] ADRs: validação do webhook e idempotência (chave, tabela de notificações); política de timeout/retry/conciliação; ajuste do ADR 0015 se o provedor mudar.
- [ ] `API.md`, `SECURITY.md`, `INTEGRATIONS.md` sem A DEFINIR resolvido por esta spec; sem segredo ou payload em logs.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Condições do Mercado Pago: conta de pessoa física, Pix ou link, webhook, ambiente de teste e limites do plano gratuito | fatias 1 e 7 e viabilidade de tudo que cobra | **Sim** (RULES §8: fatia 1 `bloqueada`) | Bruno Lucildo |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar | Bruno Lucildo |
| Validade do Pix/link e renovação dos dados de pagamento | 0031 | Não | Bruno Lucildo |
| Onde o administrador vê divergências | operação | Não | Bruno Lucildo |
| Valores de timeout, retry e período da conciliação | resiliência | Não (premissas acima) | Bruno Lucildo |
