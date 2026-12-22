# 0051 — Fidelidade: resgate e cartão no app

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** fidelidade-resgate
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0014, 0015 e 0050

## 1. Escopo

### Dentro do escopo

- **Cartão de fidelidade** no app do cliente: carimbos, quanto falta e recompensas disponíveis.
- **Resgate ao agendar**: o cliente escolhe "usar recompensa" no agendamento do serviço gratuito; a recompensa fica **reservada** e **devolvida** se o agendamento for cancelado.
- Resgate também pela **agenda administrativa** (web).
- **Consumo** da recompensa ao concluir o atendimento.
- Aviso dentro do app quando uma recompensa é gerada.

### Fora do escopo

- Regra do programa, acúmulo e geração de recompensa → 0050.
- Cobrança e caixa do atendimento resgatado (sem recebimento) → 0046 trata o caso.
- Pontos, catálogo e campanhas → não adotados.
- Resgate fora do agendamento (balcão sem agendar) → backlog.
- Push dedicado de fidelidade → usa o canal de notificações existente.

## 2. Contexto

A recompensa é um **serviço gratuito**. Para consumi-la, o cliente **agenda esse serviço** marcando **"usar recompensa"**, como a opção "usar plano" da 0024: a recompensa fica **reservada** ao criar o agendamento e é **devolvida** se ele for cancelado; **Concluído** consome; **Cliente ausente** consome (premissa, como nos créditos de plano).

Um agendamento resgatado **não gera recebimento no caixa** (0046) e **conta como carimbo** (todo Concluído conta, 0050). O serviço gratuito deve ser **o configurado** na recompensa.

Decisões compartilhadas: reserva atômica; aditivo ao fluxo de agendar da Fase 2; textos fixos; estados vazio, carregando e erro; testes de componente no mobile.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente (resgata) e administrador (agenda por ele) |
| Decisão ou ação que muda | O cliente usa a recompensa que ganhou, de forma simples |
| Resultado esperado | Cartão claro e resgate sem erro, sem uso em duplicidade |
| Métrica de sucesso | Duas tentativas de usar a mesma recompensa: só uma é aceita |

## 4. Requisitos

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

## 5. Fluxos e estados

- **Estados da recompensa:** Disponível → Reservada → Consumida; Reservada → Disponível (cancelamento).
- **Caminho feliz:** o cliente completa o cartão → recebe o aviso → agenda o serviço usando a recompensa → é atendido.
- **Vazio:** sem recompensas, o app mostra só o progresso.
- **Carregando:** botão de confirmar bloqueado durante o envio, com chave de idempotência.
- **Erro:** recompensa já reservada (409), serviço diferente (422), serviço da recompensa inativo (422; a recompensa segue Disponível), programa desligado (422; o cartão e as recompensas continuam visíveis, mas "usar recompensa" fica indisponível até religar).
- **Sucesso parcial:** agendamento e reserva são atômicos.
- **Cancelamento/retry:** devolução e consumo idempotentes por agendamento.

## 6. Acceptance Criteria

- [ ] Given uma recompensa disponível, When o cliente agenda o serviço dela usando a recompensa, Then a recompensa fica Reservada.
- [ ] Given duas reservas simultâneas, When executam, Then uma é aceita.
- [ ] Given o agendamento cancelado, When consulta o cartão, Then a recompensa voltou a Disponível.
- [ ] Given o programa desligado, When o cliente abre o cartão, Then vê as recompensas e não consegue usá-las.
- [ ] Given o serviço da recompensa inativo, When tenta usar, Then recebe 422 e a recompensa continua Disponível.
- [ ] Given o atendimento resgatado concluído, When consulta o caixa, Then não há pendência de recebimento.
- [ ] Given a suíte de componente e o E2E de API (Playwright), When rodam, Then passam; o checklist manual do mobile é executado.

## 7. O que fazer

1. Modelar a reserva da recompensa no agendamento, com RLS e migrations aditivas.
2. Implementar o domínio (reserva atômica, devolução, consumo) com TDD e estender a criação de agendamento (0011) de forma aditiva.
3. Criar o cartão e a opção "usar recompensa" no app (0015) e na agenda web (0014).
4. Ligar o aviso de recompensa ao módulo de notificações (0020).
5. Escrever testes unitários, de integração (concorrência, idempotência), de componente e E2E; atualizar `API.md`.

## 8. O que não fazer

- Não calcular pontos nem desconto.
- Não permitir usar a recompensa em serviço diferente do configurado.
- Não gerar recebimento no caixa para o serviço resgatado.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0014 e 0015 (agendar) e 0050 (cartão) | Executar depois delas |
| Risco | Corrida pela mesma recompensa | Reserva atômica com restrição e teste de concorrência |
| Risco | Combinação com "usar plano" no mesmo agendamento | Regra única: um mesmo serviço só pode ser pago por plano ou por recompensa |

## 10. Resultado

- **Comando/verificação:** testes de integração, de componente (app) e E2E Playwright (API); checklist manual do mobile.
- **Evidência esperada:** testes verdes cobrindo reserva, devolução e consumo.
- **Comportamento observável:** o cliente vê o cartão e usa a recompensa ao agendar o serviço gratuito.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Premissa: Cliente ausente consome a recompensa, como nos créditos de plano | regra | Não | Bruno Lucildo |
| Premissa: a recompensa vale só para o serviço configurado; outros serviços do mesmo agendamento são cobrados normalmente | regra | Não | Bruno Lucildo |
| Premissa: um serviço do agendamento usa plano ou recompensa, nunca os dois | regra | Não | Bruno Lucildo |
| Premissa: o aviso de recompensa usa a categoria "Comunicados" do push | notificações | Não | Bruno Lucildo |
| Premissa: com o programa desligado a recompensa existente é preservada (0050 R7) mas não pode ser reservada até religar | regra | Não | Bruno Lucildo |
| Premissa: remarcar ou trocar o profissional mantém a reserva, como em "usar plano" (0024) | regra | Não | Bruno Lucildo |
| Premissa: a comissão do item resgatado segue a 0030 (preço do item × percentual), como em qualquer atendimento Concluído (0046 mantém a comissão pelo preço do agendamento) | cálculo | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R2 (programa ligado e serviço ativo, ordem das recompensas), R4 (convivência com "usar plano"), R5 (quem cancela, remarcação), R7 (itens mistos, ligação com a 0046 R5), R8 (categoria "Comunicados" e evento da 0050); erro com programa desligado e serviço inativo; critérios e premissas | Contradição aparente entre 0050 R7 (preserva) e erro "programa desligado"; R8 deixava a categoria "a definir"; agendamento misto indefinido; comissão do item resgatado não dita |
