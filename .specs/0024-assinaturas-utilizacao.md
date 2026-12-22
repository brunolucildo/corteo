# 0024 — Utilização do plano e créditos

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** assinaturas-utilizacao
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0011, 0014, 0015, 0019 e 0023; `.docs/BUSINESS.md` §6.3

## 1. Escopo

### Dentro do escopo

- **Saldo de créditos** por serviço e por ciclo da assinatura, a partir das condições contratadas.
- Opção **"usar plano"** ao agendar (app do cliente e agenda administrativa), com **reserva** do crédito.
- **Devolução** do crédito quando o agendamento é cancelado; consumo definitivo ao concluir; **Cliente ausente consome**.
- **Limite de agendamentos** do plano por ciclo.
- **Expiração ou acúmulo** dos créditos no fim do ciclo, por job.
- **Extrato de utilização** (registro de todo consumo) consultável.
- Bloqueio dos créditos quando a assinatura está Suspensa.

### Fora do escopo

- Contratação, ciclo e estados da assinatura → 0023.
- Suspensão por atraso → 0025.
- Rateio da mensalidade e comissão sobre atendimentos por plano → 0030.
- Telas de saldo e extrato no app do cliente → 0031.
- Desconto em serviços fora do plano (decidido: não há).
- Compartilhar créditos entre clientes → não pedido.

## 2. Contexto

O responsável decidiu que o cliente **escolhe "usar plano" ao agendar** e o crédito fica **reservado** naquele momento; o saldo reflete o que está marcado. Cancelar devolve o crédito; **Cliente ausente consome**; concluir confirma o consumo. Suspensa a assinatura, o crédito não vale, mas o **agendamento avulso continua** (decidido).

Esta spec **estende** o agendamento da Fase 2 de forma aditiva: um campo "usa plano" na criação (0011), a opção no app (0015) e na agenda administrativa (0014). Os eventos de agendamento criado, cancelado e concluído (0011 e 0019) alimentam a reserva, a devolução e a confirmação.

Decisões compartilhadas: eventos por tabela e job; auditoria; fuso da barbearia; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente (usa o plano), administrador (agenda por ele) e barbeiro (atende) |
| Decisão ou ação que muda | O benefício do plano vira saldo real, consumido nos atendimentos |
| Resultado esperado | Saldo correto a cada agendamento, cancelamento e conclusão, sem uso além do contratado |
| Métrica de sucesso | Dois agendamentos disputando o último crédito: só um é aceito |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** agendar usando o plano → crédito reservado → atendimento Concluído → consumo confirmado.
- **Vazio:** cliente sem assinatura não vê a opção.
- **Carregando:** saldo carregado junto ao resumo; botão bloqueado durante o envio.
- **Erro:** sem saldo (422), assinatura suspensa (422), corrida pelo último crédito (409), sem permissão.
- **Sucesso parcial:** agendamento, reserva e extrato na mesma transação; falha em qualquer parte desfaz tudo.
- **Cancelamento/retry:** devolução e consumo idempotentes por agendamento.

## 6. Acceptance Criteria

- [ ] Given uma assinatura com saldo 1 e duas requisições simultâneas para o último crédito, When executam, Then um agendamento é criado e o outro é recusado.
- [ ] Given um agendamento por plano cancelado, When consulta o saldo, Then o crédito foi devolvido e o extrato mostra o lançamento.
- [ ] Given Cliente ausente, When o status muda, Then o crédito não volta.
- [ ] Given créditos que acumulam, When o ciclo vira duas vezes o job, Then o saldo não duplica.
- [ ] Given assinatura Suspensa, When o cliente tenta usar o plano, Then é recusado, mas agenda avulso.
- [ ] Given o E2E (Playwright, web e API) e testes de componente no app, When rodam, Then cobrem reservar, devolver, consumir e expirar.

## 7. O que fazer

1. Modelar `credito_ciclo` e `credito_lancamento`, com `tenant_id`, RLS e migrations, e o campo "por plano" no agendamento.
2. Implementar o domínio do saldo (reserva atômica, devolução, consumo, expiração e acúmulo) com TDD.
3. Estender a criação de agendamento (0011) e consumir os eventos de cancelamento e conclusão por job; criar o job de virada de ciclo.
4. Endpoints de saldo e extrato (`/v1/assinaturas/{id}/creditos`) e a opção "usar plano" no app e na agenda web.
5. Escrever testes unitários, de integração (concorrência, idempotência) e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não cobrar nem calcular preço do atendimento por plano.
- Não bloquear agendamento avulso por causa da assinatura.
- Não calcular rateio nem comissão.
- Não alterar créditos fora do extrato.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0011, 0014, 0015 (Fase 2), 0019 (eventos) e 0023 | Executar depois delas |
| Risco | Estender specs da Fase 2 de forma não aditiva | Mudança só aditiva; registrada no mapa |
| Risco | Corrida pelo último crédito | Reserva atômica com restrição e teste de concorrência |
| Risco | Eventos duplicados ou atrasados | Consumidores idempotentes por agendamento |
| Dependência | A 0019 publica só o evento "atendimento concluído"; a devolução depende do evento "agendamento cancelado" (0011) e o consumo por Cliente ausente precisa de um evento (ou leitura do histórico de status) que a 0019 não define | Divergência reportada; decidir na 0019 ou aqui antes de implementar |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (concorrência, idempotência, RLS), de componente (app) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo reserva, devolução, consumo, expiração e acúmulo.
- **Comportamento observável:** o cliente agenda usando o plano e o saldo reflete o que está marcado.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o cliente escolhe "usar plano" ao agendar; crédito reservado e devolvido se cancelar | fluxo | — | Bruno Lucildo |
| Decidido (2026-12-22): assinatura Suspensa bloqueia só os créditos; agendar avulso continua | regra | — | Bruno Lucildo |
| Premissa: Cliente ausente consome o crédito | regra | Não | Bruno Lucildo |
| Premissa: agendamento remarcado pelo administrador mantém o crédito já reservado | regra | Não | Bruno Lucildo |
| Premissa: serviço ilimitado no plano não mantém saldo, só registra o uso no extrato | modelo | Não | Bruno Lucildo |
| Decidido (2026-12-22): o crédito reservado sai do saldo do **ciclo da data de criação** do agendamento (crédito já pago); a reserva vale mesmo se o atendimento cair depois da virada do ciclo, e reservas pendentes na virada não são realocadas | saldo, expiração e acúmulo (R1, R2, R8) | — | Bruno Lucildo |
| Pergunta (sugestão: recusar a edição de serviços de agendamento por plano; trocar horário ou profissional mantém a reserva): administrador edita os serviços (0014 R6) de um agendamento por plano | reserva | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R1: plano vigente no ciclo; R2: reserva tudo ou nada (critério); R10: barbeiro sem acesso; risco de evento de Cliente ausente (divergência com 0019); duas perguntas novas (ciclo da reserva é bloqueante para R2 e R8) | Ambiguidade de ciclo, vários serviços sem regra, evento ausente na 0019, interação com a edição da 0014 |
| 2026-12-22 | Pergunta bloqueante sobre o ciclo da reserva decidida: vale o ciclo da data de criação | Decisão do responsável no quiz de perguntas bloqueantes |
