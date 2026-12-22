# Plano — Fidelidade: cartão no app e resgate

- **Status:** rascunho
- **Slug:** fidelidade-resgate
- **Spec:** `.specs/0051-fidelidade-resgate.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0051-fidelidade-resgate
- **Depende de (planos):** `.plans/0050-fidelidade-carimbos-plan.md` (programa, recompensa, evento "recompensa gerada"); planos das specs 0014 (agenda administrativa), 0015 (agendar no app), 0024 (padrão "usar plano": reserva, devolução e consumo), 0019 e 0020/0033 (notificações e push), 0030 (comissão); `.plans/0046-caixa-recebimento-atendimento-plan.md` (valor a receber só dos itens avulsos; R7 desta spec fecha o caso recompensa).
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante. Ajuste aditivo pendente (breakdown): 0024 precisa tratar plano e recompensa no mesmo agendamento, e a comissão do item resgatado (0030).

## Contexto
A recompensa de fidelidade é um serviço gratuito. O cliente a usa agendando esse serviço com "usar recompensa", no padrão de "usar plano" (0024): reserva ao criar, devolução no cancelamento, consumo ao concluir. Usuários: cliente (app) e administrador (agenda web). Estado atual: nada implementado.

## Objetivo
Cliente vê seu cartão no app e usa a recompensa ao agendar, sem uso em duplicidade; administrador faz o mesmo ao agendar pelo cliente; o item resgatado não gera recebimento pendente e conta carimbo.

## Não-objetivos
- Regra e acúmulo do programa (0050); resgate sem agendar; pontos, catálogo, campanhas; push dedicado de fidelidade (usa a categoria "Comunicados").
- E2E mobile (só testes de componente); cobrança do atendimento resgatado (0046).

## Usuários e permissões
Cliente vê e usa só as próprias recompensas (outro cliente: 403 ou 404). Administrador resgata ao agendar para o cliente. Barbeiro sem ação nova. RLS por barbearia (ADR 0004).

## Fluxos e estados
- **Estados da recompensa:** Disponível → Reservada → Consumida; Reservada → Disponível (cancelamento).
- **Feliz:** cliente completa o cartão → recebe aviso → agenda o serviço marcando "usar recompensa" → atendimento concluído consome.
- **Regras:** a opção aparece só com recompensa disponível, programa ligado e serviço ativo; usa a mais antiga; vale só para o serviço configurado (outros itens cobrados normalmente); plano e recompensa nunca no mesmo item; remarcar ou trocar profissional mantém a reserva; Cliente ausente consome.
- **Erros:** recompensa já reservada (409, em duas reservas simultâneas), serviço diferente (422), serviço inativo (422, a recompensa segue Disponível), programa desligado (422; cartão visível, "usar recompensa" indisponível).
- **Vazio/carregando:** cartão vazio explicando como funciona; botão confirmar bloqueado com chave de idempotência; reserva e agendamento atômicos; devolução e consumo idempotentes por agendamento.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O app mostra o cartão: carimbos atuais, N, quanto falta e as recompensas disponíveis com o serviço de cada uma | Must | Given 7 carimbos e N 10, When abre o cartão, Then vê "faltam 3" |
| R2 | Ao agendar o serviço da recompensa, o cliente pode marcar "usar recompensa" quando houver uma disponível, o programa estiver ligado e o serviço estiver ativo; havendo mais de uma, usa-se a mais antiga | Must | Given recompensa disponível, When agenda o serviço dela, Then vê a opção; Given o programa desligado, When agenda, Then a opção não aparece e a API recusa com 422 |
| R3 | A recompensa é reservada ao criar o agendamento; duas reservas simultâneas da mesma recompensa resultam em uma aceita e uma recusada com 409 | Must | Given uma recompensa e duas requisições, When executam, Then uma recebe 201 e a outra 409 |
| R4 | A recompensa só vale para o serviço configurado; combinar com outros serviços cobra os demais normalmente (premissa) | Must | Given um agendamento com dois serviços, When usa a recompensa, Then só o serviço gratuito é marcado como resgate e ele não consome crédito de plano (com "usar plano" no mesmo agendamento, os demais serviços seguem a 0024) |
| R5 | Cancelar o agendamento (pelo cliente ou pelo administrador) devolve a recompensa; Concluído e Cliente ausente consomem; remarcar ou trocar o profissional mantém a reserva | Must | Given um agendamento cancelado, When consulta o cartão, Then a recompensa voltou a Disponível |
| R6 | A agenda administrativa oferece "usar recompensa" ao agendar para um cliente com recompensa disponível | Must | Given um cliente com recompensa, When o administrador agenda, Then vê a opção |
| R7 | O item resgatado não gera recebimento pendente no caixa (0046 R5; com itens avulsos no mesmo agendamento, só estes são cobrados) e o atendimento conta como carimbo ao concluir | Must | Given atendimento só com item resgatado concluído, When consulta as pendências, Then não consta e o cartão ganha um carimbo |
| R8 | O cliente é avisado no app quando ganha uma recompensa (lista de notificações e push na categoria "Comunicados", premissa; disparado pelo evento "recompensa gerada" da 0050 R4) | Should | Given o décimo carimbo, When o atendimento conclui, Then há a notificação |
| R9 | O cliente só vê e usa as próprias recompensas; dados isolados por barbearia com RLS | Must | Given outro cliente, When tenta usar a recompensa alheia, Then recebe 403 ou 404 |
| R10 | Estados vazio, carregando e erro; acessibilidade AA; nenhum dado pessoal em log do app | Should | Given nenhum carimbo, When abre o cartão, Then vê o estado vazio explicando como funciona |

## Contratos de dados
- Reutiliza `recompensa_fidelidade` (0050) com transições de situação e `agendamento_id`; índice único parcial: no máximo uma recompensa Reservada por agendamento e uma reserva por recompensa.
- `item_agendamento` (Fase 2): novo marcador `origem_pagamento` (avulso, plano, recompensa) — mudança aditiva; item resgatado tem valor a receber zero para a 0046.
- Histórico de transições da recompensa (de, para, agendamento, instante); sem PII; o cartão do cliente anonimizado segue a 0050 R8.
- Evento de entrada: "recompensa gerada" (0050 R4) alimenta a notificação (categoria Comunicados).

## Integrações
- **Agendamento (0011/0015/0014):** a reserva ocorre na mesma transação da criação; cancelamento e conclusão (eventos de status) devolvem ou consomem, idempotentes por agendamento.
- **0024 (plano):** ajuste aditivo para o item marcado como recompensa não consumir crédito; precedência: um item usa plano ou recompensa.
- **0046 e 0030:** item resgatado fora do valor a receber; comissão pelo preço do item (0030).
- **Notificações e push (0020, 0032, 0033):** evento "recompensa gerada" gera notificação e push na categoria Comunicados. Condições de Expo/FCM/APNs são "a conferir" (bloqueante herdado da 0033 apenas para o push real; testar com dublê).

## Decisões e premissas
- Decisão (spec): resgate ao agendar, como "usar plano".
- Premissa (spec): Cliente ausente consome; serviço da recompensa só vale para ele; categoria "Comunicados" para o aviso; programa desligado impede reservar mas preserva; remarcar mantém a reserva; comissão do item segue a 0030.
- Premissa: a unicidade da reserva é garantida por bloqueio da recompensa mais antiga (`FOR UPDATE SKIP LOCKED` ou índice único parcial), com 409 para a perdedora. Reversível.
- ADR a escrever: "Reserva de recompensa de fidelidade: atomicidade com o agendamento e idempotência de devolução e consumo" (concorrência, idempotência).

## Abordagem
1. Domínio (TDD): máquina de estados da recompensa (reservar, devolver, consumir) e regra de elegibilidade do item.
2. Migration aditiva: marcador de origem do pagamento no item; índices de reserva; histórico de transições.
3. Estender a criação de agendamento (app e agenda administrativa) com `usarRecompensa`, na mesma transação, com bloqueio.
4. Consumidores dos eventos de status: cancelado → devolve; concluído/ausente → consome; remarcação e troca de profissional → mantêm.
5. `GET /v1/fidelidade/cartao` (cliente) e opção na agenda web; cliente tipado.
6. Tela do cartão e opção "usar recompensa" no app; aviso de recompensa; `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: reservar a recompensa ao criar o agendamento (API), com 409 em reserva simultânea | R2, R3, R4, R9 | Unitário: estados e regra do serviço. Integração (PostgreSQL real): agendar o serviço com recompensa → Reservada; programa desligado → 422; duas requisições → 201 e 409; serviço diferente → 422; recompensa alheia → 403/404; RLS | pendente |
| 2 | Devolução, consumo e manutenção da reserva | R5 | Integração: cancelado (cliente ou administrador) → Disponível; concluído e Cliente ausente → Consumida; remarcar e trocar profissional mantêm; repetição do evento é idempotente | pendente |
| 3 | Item resgatado e recebimento, carimbo e plano | R4, R7 | Integração: só item resgatado concluído → fora das pendências (0046) e com carimbo; itens mistos cobram só o avulso; plano e recompensa no mesmo agendamento em itens distintos | pendente |
| 4 | Resgate na agenda administrativa | R6 | E2E Playwright (web): administrador agenda para cliente com recompensa e vê a opção; reserva refletida no cartão | pendente |
| 5 | Cartão no app e opção ao agendar | R1, R10 | Testes de componente (sem E2E mobile): "faltam 3" (7 de 10), recompensas e serviço, estado vazio, opção só quando elegível, botão bloqueado no envio, erro 409/422; checklist manual Android/iOS | pendente |
| 6 | Aviso de recompensa gerada | R8 | Integração: evento "recompensa gerada" → notificação na lista e push (com dublê do provedor); componente: item na lista; sem dado pessoal em log | pendente |

## Arquivos previstos
- `apps/api/src/modules/clientes/**/fidelidade/*` (recompensa e consumidores) e `apps/api/src/modules/agendamentos/**` (parâmetro `usarRecompensa`, marcador do item).
- `apps/api/src/modules/notificacoes/**` — tipo de notificação de recompensa.
- Migration Drizzle aditiva; `apps/web/**` (agenda) e `apps/mobile/**` (cartão e agendar).
- `.docs/API.md`; ajuste nos planos/specs 0024 e 0030 (aditivo).

## Testes
- Unitário: estados da recompensa e elegibilidade.
- Integração (PostgreSQL real): concorrência da reserva, idempotência de devolução e consumo, RLS.
- E2E (Playwright): web e API; mobile só componente.
- Manual: checklist mobile e web de `QA.md` §5 (inclui permissão e recebimento de push). Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: uso em duplicidade da recompensa ou perda na devolução. Mitigação: bloqueio, índice único parcial e eventos idempotentes.
- Risco: conflito com "usar plano" (0024). Mitigação: ajuste aditivo e testes de itens mistos.
- Risco: push depende de provedores a conferir. Mitigação: lista dentro do app funciona sem push.
- Rollback: migration aditiva (coluna e índices); desligar a opção "usar recompensa"; reservas existentes voltam a Disponível por script de devolução.

## Critério de pronto
- [ ] Todos os Must (R1 a R7, R9) com teste verde; R8 e R10 verificados.
- [ ] Testes de concorrência da reserva, idempotência e isolamento passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Sem dado pessoal em log; `API.md` atualizado; ADR criado.
- [ ] Checklist manual mobile e web executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Condições de Expo/FCM/APNs (herdadas da 0033) a conferir no provedor | push real do aviso | Sim, para o push real (a fatia 6 usa dublê até a conferência) | Bruno Lucildo |
| Ajuste aditivo na 0024 e na 0030 (plano e recompensa; comissão do item resgatado) | R4 e R7 | Não | Bruno Lucildo |
