# Plano — Utilização de planos nos atendimentos

- **Status:** rascunho
- **Slug:** assinaturas-utilizacao
- **Spec:** `.specs/0024-assinaturas-utilizacao.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0024-assinaturas-utilizacao
- **Depende de (planos):** `0011-agendamentos-nucleo`, `0014-agenda-administrativa`, `0015-app-agendar-cliente`, `0019-atendimento-status`, `0023-assinaturas-gestao`
- **Bloqueios herdados da spec:** nenhum direto; ligado à 0022 apenas via 0023 (gateway real bloqueado pela pergunta do Mercado Pago; os testes usam assinaturas ativadas pelo adaptador falso ou por fixture).

## Contexto
O cliente escolhe "usar plano" ao agendar: o crédito fica reservado (sai do saldo do **ciclo da data de criação** do agendamento, decidido), é devolvido se cancelar, confirmado ao concluir e consumido também no Cliente ausente. Suspensa a assinatura, o crédito não vale, mas o agendamento avulso continua. A spec **estende de forma aditiva** a criação de agendamento (0011), a agenda administrativa (0014) e o app (0015).

## Objetivo
Saldo por serviço e por ciclo, reserva atômica, devolução, consumo, limite de agendamentos, expiração/acúmulo na virada do ciclo e extrato completo, com a opção "usar plano" no app e na agenda web.

## Não-objetivos
Contratação, ciclo e estados da assinatura (0023), suspensão por atraso (0025), rateio e comissão (0030), telas de saldo e extrato do app (0031), desconto fora do plano, compartilhar créditos.

## Usuários e permissões
Cliente: usa o plano ao agendar, vê o próprio saldo e extrato. Administrador: usa o plano ao agendar em nome do cliente e consulta saldo e extrato de qualquer cliente. Barbeiro: sem acesso a saldo/extrato (403). Outro cliente: 403/404. RLS por `tenant_id`.

## Fluxos e estados
- Feliz: agendar "usando o plano" → reserva → Concluído confirma o consumo.
- Vazio: cliente sem assinatura não vê a opção. Carregando: saldo vem junto ao resumo; botão bloqueado no envio.
- Erro: sem saldo ou Suspensa ou serviço fora do plano (422), corrida pelo último crédito (409), 403.
- Parcial: agendamento, reserva e extrato na mesma transação (tudo ou nada). Retry: devolução e consumo idempotentes por agendamento.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | A cada ciclo, a assinatura Ativa tem um saldo por serviço incluído, conforme as condições contratadas no ciclo (ou ilimitado); depois de uma troca de plano (0023), vale o plano novo a partir do ciclo seguinte | Must | Given plano com 4 cortes, When começa o ciclo, Then o saldo de corte é 4 |
| R2 | Ao criar agendamento marcado "usar plano", o crédito de cada serviço é reservado se houver saldo e a assinatura estiver Ativa; a reserva vale para todos os serviços do agendamento ou para nenhum | Must | Given saldo 1, When o cliente agenda usando o plano, Then o saldo passa a 0 e o agendamento fica marcado como por plano; Given dois serviços e saldo só de um, When agenda usando o plano, Then recebe 422 e nada é reservado |
| R3 | A reserva é atômica: dois agendamentos simultâneos para o último crédito resultam em um aceito e um recusado com 409 | Must | Given saldo 1 e duas requisições, When executam, Then uma recebe 201 e a outra 409 |
| R4 | Sem saldo, com assinatura Suspensa ou serviço fora do plano, "usar plano" é recusado com mensagem clara; o agendamento avulso continua possível | Must | Given saldo 0, When tenta usar o plano, Then recebe 422 e pode agendar sem plano |
| R5 | Cancelar o agendamento (cliente ou administrador) devolve o crédito reservado | Must | Given um agendamento por plano, When cancela, Then o saldo volta |
| R6 | Concluído confirma o consumo; Cliente ausente consome o crédito sem devolver | Must | Given Cliente ausente, When o status muda, Then o crédito permanece consumido |
| R7 | O limite de agendamentos do plano por ciclo é respeitado (conta agendamentos por plano não cancelados) | Must | Given limite 8 e 8 usados, When tenta o nono, Then recebe 422 |
| R8 | No fim do ciclo, créditos expiram ou acumulam conforme a regra contratada, por job idempotente | Must | Given regra "acumulam" e saldo 2, When o ciclo vira, Then o novo saldo é 2 mais o do ciclo |
| R9 | Todo consumo, reserva, devolução e expiração gera registro no extrato, com data, serviço, agendamento e origem | Must | Given uma devolução, When consulta o extrato, Then há o lançamento correspondente |
| R10 | O cliente consulta o próprio saldo e extrato; o administrador consulta os de qualquer cliente; o barbeiro não tem acesso; dados isolados por barbearia | Must | Given outro cliente, When consulta, Then recebe 403 ou 404; Given um barbeiro, When consulta, Then recebe 403 |
| R11 | O app do cliente e a agenda administrativa oferecem "usar plano" quando há saldo, mostrando o saldo restante | Should | Given saldo disponível, When abre o resumo do agendamento, Then vê a opção e o saldo |

## Contratos de dados
- `credito_ciclo`: `assinatura_id`, `ciclo` (início/fim), `servico_id`, `saldo_inicial`, `reservado`, `consumido`, `ilimitado` (bool; sem saldo, só extrato), `tenant_id`. Saldo disponível = inicial + acumulado − reservado − consumido, nunca negativo (CHECK no banco para a reserva atômica).
- `credito_lancamento` (extrato, append-only): tipo (`reserva`, `devolucao`, `consumo`, `expiracao`, `acumulo`), serviço, agendamento, origem, data. Chave única por `(agendamento_id, servico_id, tipo)` para idempotência.
- `agendamento.por_plano` e `agendamento.assinatura_id` (extensão aditiva da 0011), com crédito ligado ao ciclo da criação. Sem PII. Retenção: extrato nunca apagado.

## Integrações
Interna: contrato público de `assinaturas` (estado da assinatura, condições do ciclo) usado por `agendamentos` na criação; consome eventos "agendamento cancelado", "status alterado" e "atendimento concluído" (0011, 0019) via processador de eventos da 0020; job de virada de ciclo (pg-boss, idempotente, tentativas limitadas). Falha do consumidor: reprocessa; a reserva em si é síncrona e transacional.

## Decisões e premissas
- Decisões (spec): usar plano é escolha do cliente; Suspensa bloqueia só créditos; crédito sai do ciclo da data de criação do agendamento, sem realocar reservas pendentes na virada.
- Premissas (spec): Cliente ausente consome; remarcar horário/profissional mantém a reserva; ilimitado só registra uso no extrato.
- Premissa deste plano: reserva atômica por `UPDATE ... SET reservado = reservado + n WHERE saldo disponível >= n` dentro da transação do agendamento (sem lock de aplicação). Impacto: R3.
- Premissa: administrador que edita serviços de agendamento por plano recebe 422 (sugestão da spec §11); trocar horário ou profissional mantém a reserva. Impacto: 0014 R6.
- Premissa: eventos de agendamento da 0011/0019 já têm `por_plano` no payload (extensão aditiva do evento "criado"); se não, é desvio a registrar.
- Premissa: serviço desativado depois de incluído segue no saldo contratado (condições copiadas).

## Abordagem
1. TDD do domínio do saldo (`SaldoCreditos`: reservar, devolver, consumir, expirar, acumular).
2. Migrations aditivas: `credito_ciclo`, `credito_lancamento`, colunas em `agendamento`, RLS e CHECK de saldo.
3. Estender o caso de uso de criação de agendamento (0011) com a reserva na mesma transação, por contrato público de `assinaturas`.
4. Consumidores de eventos de cancelamento, Concluído e Cliente ausente; job de criação de saldo e de virada de ciclo.
5. Endpoints `GET /v1/assinaturas/{id}/creditos` e `/extrato`.
6. Opção "usar plano" no app (0015) e na agenda web (0014).
7. Atualizar `API.md` e `DATA.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: saldo do ciclo (4 cortes) e agendamento "usar plano" com 1 serviço reservando 1 crédito de forma atômica, com lançamento no extrato | R1, R2, R3, R9 | Unitário TDD do saldo; integração (Postgres real): saldo 4→3, 2 requisições para o último crédito = 201 e 409, falha desfaz agendamento e reserva, RLS; E2E API Playwright | pendente |
| 2 | Recusas, vários serviços e limite de agendamentos | R2, R4, R7 | Integração: dois serviços com saldo de um = 422 e nada reservado, saldo 0 = 422 e avulso permitido, Suspensa e serviço fora do plano = 422, nono agendamento com limite 8 = 422 | pendente |
| 3 | Devolução no cancelamento, consumo ao concluir e Cliente ausente consome | R5, R6, R9 | Integração: cancelar (cliente e administrador) devolve; evento repetido não duplica lançamento; Concluído e Cliente ausente consomem; E2E API do ciclo completo | pendente |
| 4 | Virada de ciclo: expiração, acúmulo e troca de plano no ciclo seguinte | R1, R8 | Integração com relógio controlado: acumulam 2+4=6, expiram zeram, job rodando 2x não duplica, reservas pendentes não realocadas, plano novo só no próximo ciclo | pendente |
| 5 | Endpoints de saldo e extrato com permissões | R10 | Integração: cliente vê o próprio, alheio 403/404, barbeiro 403, administrador qualquer; ilimitado sem saldo | pendente |
| 6 | "Usar plano" no app e na agenda web, com saldo restante | R11 | Componente (app): opção só com saldo e assinatura Ativa, saldo exibido; E2E Playwright web: administrador agenda por plano e vê o saldo cair | pendente |

## Arquivos previstos
- `apps/api/src/modules/assinaturas/domain/saldo-creditos.ts` e `application/` (reservar, devolver, consumir, virar ciclo).
- `apps/api/src/modules/assinaturas/infrastructure/` — repositórios, consumidores de eventos, job de ciclo.
- `apps/api/src/modules/assinaturas/presentation/creditos.controller.ts`.
- `apps/api/src/modules/agendamentos/application/criar-agendamento.ts` — extensão aditiva (flag e chamada ao contrato público).
- `apps/web` (agenda da 0014) e `apps/mobile` (resumo da 0015); migrations; `.docs/API.md`, `.docs/DATA.md`.

## Testes
- Unitário: domínio do saldo, expiração e acúmulo.
- Integração: concorrência (R3), idempotência de eventos, RLS, permissões, jobs.
- E2E: Playwright (API e web); app só com teste de componente.
- Manual: agendar por plano no app, cancelar e conferir devolução; concluir e conferir consumo.

## Riscos e rollback
- Risco: corrida na reserva e dupla devolução. Mitigação: atualização condicional com CHECK no banco e chave única de lançamento.
- Risco: regressão na criação de agendamento. Mitigação: campo opcional (padrão avulso) e teste de regressão da 0011.
- Risco: spec grande. Mitigação: seis fatias independentes.
- Rollback: migrations aditivas, coluna `por_plano` anulável/padrão falso; desligar a opção no cliente; reverter o PR. Reservas já feitas precisam de devolução manual por SQL administrativo se o rollback ocorrer após uso (registrar procedimento).

## Critério de pronto
- [ ] R1 a R11 verificados (R11 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); testes de concorrência da reserva e de isolamento rodados.
- [ ] ADR: modelo de saldo (reserva atômica por atualização condicional, extrato append-only, ciclo da criação).
- [ ] `API.md` e `DATA.md` atualizados; extensão da 0011/0014/0015 anotada nas specs.
- [ ] Sem PII em logs; PR sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar | Bruno Lucildo |
| Edição de serviços de agendamento por plano (0014 R6) | reserva | Não | Bruno Lucildo |
| Cliente ausente consome; remarcação mantém a reserva; ilimitado só registra | regras | Não | Bruno Lucildo |
| `por_plano` no payload dos eventos da 0011/0019 | consumidores | Não (desvio se ausente) | Bruno Lucildo |
