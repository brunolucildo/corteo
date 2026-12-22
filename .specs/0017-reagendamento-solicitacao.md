# 0017 — Solicitação de reagendamento

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** reagendamento-solicitacao
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0014 e 0016; ADR 0009; `.docs/BUSINESS.md` §6.1

## 1. Escopo

### Dentro do escopo

- O **cliente solicita** o reagendamento de um agendamento, escolhendo um novo horário disponível (app).
- O **administrador aprova ou recusa** a solicitação (web), com motivo opcional na recusa.
- Na aprovação, o agendamento muda de horário (mesmo profissional e mesmos serviços, decidido em §11) e libera o horário antigo, de forma atômica.
- Estado da solicitação: pendente, aprovada, recusada, expirada, cancelada pelo cliente ou **encerrada** (automaticamente, sem efeito, quando o agendamento é cancelado ou tem horário ou profissional alterados).
- Eventos de domínio e auditoria das decisões.

### Fora do escopo

- Reagendamento direto feito pelo administrador (edição do agendamento) → 0014.
- Cancelamento pelo cliente → 0011 e 0016.
- Notificações das solicitações e decisões → 0020 (esta spec publica os eventos).
- Cobrança por reagendamento → não pedida.
- Aprovação pelo barbeiro → decidido: só o administrador decide.

## 2. Contexto

No contexto inicial, o cliente **solicita** o reagendamento e o cancelamento é direto. O responsável decidiu que **o administrador aprova ou recusa**. O horário antigo só é liberado se a solicitação for aprovada, e o novo horário é validado no momento da aprovação (pode ter sido ocupado nesse intervalo).

Decisões compartilhadas: a restrição de exclusão do banco decide conflitos (ADR 0009); auditoria nos agendamentos; fuso da barbearia; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente (solicita) e administrador (decide) |
| Decisão ou ação que muda | Mudanças de horário passam por uma decisão da barbearia, sem mensagens soltas |
| Resultado esperado | Solicitações rastreáveis, aprovadas ou recusadas, sem perder o horário atual por engano |
| Métrica de sucesso | Aprovar uma solicitação troca o horário sem janela em que o cliente fique sem nenhum horário |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O cliente solicita o reagendamento de um agendamento Agendado ou Confirmado escolhendo um horário entre os disponíveis (0012, com o próprio agendamento desconsiderado pelo parâmetro do R11 da 0012 e a janela do cliente de 1 hora a 7 dias) | Must | Given um agendamento futuro, When escolhe um horário disponível, Then a solicitação fica pendente e o agendamento original não muda; Given um novo horário que se sobrepõe ao horário atual e está livre, Then é aceito; Given um horário fora da janela do cliente, Then recebe 422 |
| R2 | Cada agendamento tem no máximo uma solicitação pendente | Must | Given uma pendente, When o cliente tenta outra, Then recebe 409 com explicação |
| R3 | A solicitação só é possível até um prazo antes do início (2 horas, igual ao do cancelamento) | Must | Given 90 minutos antes, When solicita, Then recebe 422 |
| R4 | O administrador vê as solicitações pendentes e decide: aprova ou recusa (com motivo opcional) | Must | Given uma pendente, When o administrador recusa, Then a solicitação fica recusada e o agendamento permanece |
| R5 | Na aprovação, o agendamento muda para o novo horário e libera o antigo na mesma transação, revalidando jornada, exceções e conflito | Must | Given o novo horário livre, When aprova, Then o agendamento passa ao novo horário e o antigo volta a ser oferecido |
| R6 | Se o novo horário deixou de estar livre na aprovação, a aprovação é recusada com mensagem clara e o agendamento original permanece; a aprovação também é recusada se o agendamento deixou de estar Agendado ou Confirmado ou se o novo horário já passou | Must | Given o horário ocupado entre a solicitação e a aprovação, When aprova, Then recebe 409 e nada muda; Given o agendamento Cancelado, When aprova, Then recebe 409; Given o novo horário já passado, When aprova, Then recebe 422 |
| R7 | A solicitação expira quando o horário original chega e passa a constar como expirada | Must | Given o início do atendimento, When passa, Then a pendente vira expirada |
| R8 | O cliente cancela a própria solicitação pendente | Should | Given uma pendente, When cancela, Then a solicitação fica cancelada |
| R9 | Solicitação e decisão geram eventos de domínio (gravados na tabela de eventos da 0011, na mesma transação) e a decisão do administrador gera auditoria; a aprovação publica também "agendamento alterado" para o tempo real e a disponibilidade (0013) | Must | Given uma aprovação, When ocorre, Then há os eventos de decisão e de agendamento alterado e o registro de auditoria sem dados pessoais; Given a transação desfeita, Then nenhum evento existe |
| R10 | O cliente vê o estado da solicitação no detalhe do agendamento | Must | Given uma recusada, When abre o detalhe, Then vê o estado e o motivo; Given uma encerrada, When abre o detalhe, Then vê o estado Encerrada |
| R11 | Somente o dono do agendamento solicita; somente administradores decidem; dados isolados por barbearia | Must | Given outro cliente, When tenta solicitar, Then recebe 403 |
| R12 | Telas: app (solicitar e acompanhar) e web (lista de pendentes e decisão), com estados vazio, carregando e erro | Should | Given nenhuma pendente, When o administrador abre a lista, Then vê o estado vazio |
| R13 | Quando o agendamento é cancelado (pelo cliente ou pelo administrador) ou tem o horário ou o profissional alterados (edição ou troca do administrador, 0014), a solicitação pendente dele é encerrada automaticamente, sem efeito, com estado Encerrada, pelo consumo idempotente dos eventos "agendamento cancelado" e "agendamento alterado" (0011, 0014 R16; processamento por job); até o encerramento, a aprovação já é recusada com 409 se o agendamento foi cancelado ou teve horário ou profissional alterados desde a solicitação; o evento de encerramento é gravado na tabela de eventos (0011) e o cliente é avisado quando o encerramento decorre de ação do administrador (notificação própria na 0020 R14); a solicitação Encerrada sai da lista de pendentes, não expira depois e não pode ser decidida | Must | Given uma pendente e o administrador cancelando o agendamento, When o evento é processado, Then a solicitação fica Encerrada e sai da lista de pendentes; Given uma pendente e o administrador trocando o horário, Then fica Encerrada e o agendamento segue com o horário novo; Given uma pendente e o cliente cancelando o próprio agendamento, Then fica Encerrada; Given o horário trocado e o evento ainda não processado, When o administrador aprova, Then recebe 409; Given uma Encerrada, When o administrador tenta aprovar ou recusar, Then recebe 409; Given o evento entregue duas vezes, Then há um só encerramento e um só aviso; Given uma edição só das observações, Then a solicitação segue pendente |

## 5. Fluxos e estados

- **Caminho feliz:** o cliente solicita → o administrador aprova → o agendamento muda de horário → o cliente vê o novo horário.
- **Vazio:** sem solicitações pendentes, a lista do administrador mostra estado vazio.
- **Carregando:** esqueletos e botões bloqueados no envio.
- **Erro:** solicitação duplicada (409), prazo vencido (422), horário ocupado na aprovação (409), decisão contrária a uma já tomada ou solicitação não pendente (409), sem rede.
- **Sucesso parcial:** a aprovação é atômica: troca de horário e liberação ocorrem juntas ou nenhuma ocorre.
- **Cancelamento/retry:** repetir a aprovação ou a recusa é idempotente; o cliente cancela a solicitação pendente.
- **Estados da solicitação:** Pendente → Aprovada, Recusada, Expirada, Cancelada (pelo cliente) ou Encerrada (cancelamento do agendamento, ou alteração de horário ou profissional; R13).

## 6. Acceptance Criteria

- [ ] Given um agendamento, When o cliente solicita um novo horário, Then o horário original continua ocupado até a decisão.
- [ ] Given uma solicitação aprovada, When consulta os horários, Then o antigo está livre e o novo, ocupado.
- [ ] Given um novo horário ocupado antes da aprovação, When o administrador aprova, Then a aprovação falha e o agendamento permanece.
- [ ] Given uma segunda solicitação para o mesmo agendamento, When ainda há uma pendente, Then é recusada.
- [ ] Given outro cliente, When tenta solicitar para o agendamento alheio, Then recebe 403.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre solicitar, aprovar, recusar e conflito na aprovação; as telas do app têm testes de componente (sem E2E nativo).
- [ ] Given uma solicitação já aprovada, When o administrador a recusa, Then recebe 409; When repete a aprovação, Then recebe o estado atual sem novo evento.

## 7. O que fazer

1. Modelar `solicitacao_reagendamento` (agendamento, horário solicitado, estado, decisão e ator), com `tenant_id`, RLS e migrations.
2. Implementar o domínio e os casos de uso (solicitar, aprovar, recusar, cancelar, expirar) com TDD; a aprovação reutiliza a restrição de exclusão da 0011.
3. Implementar endpoints (`/v1/solicitacoes-reagendamento`), eventos e auditoria, e um job que expira solicitações (pg-boss).
4. Criar as telas no app e na web.
5. Escrever testes de integração e E2E (Playwright, web e API) e testes de componente das telas do app.

## 8. O que não fazer

- Não liberar o horário antigo antes da aprovação.
- Não permitir que o barbeiro decida.
- Não duplicar o reagendamento direto do administrador (0014).
- Não registrar dados pessoais em log nem na auditoria.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0014 (agenda administrativa), 0016 (detalhe no app) e 0012 (horários) | Executar depois delas |
| Risco | Aprovação concorrente e horário ocupado | Transação única e resposta de conflito |
| Risco | Solicitações abandonadas | Expiração no início do atendimento |
| Risco | Primeiro uso do pg-boss no projeto | Registrar a configuração do job em ADR se ainda não existir |
| Risco | O administrador não é notificado de novas solicitações (a 0020 não notifica o administrador) | As pendentes ficam na lista ordenada pelo horário original; sem prazo de decisão (decidido) |

## 10. Resultado

- **Comando/verificação:** testes unitários do domínio, de integração (atomicidade e conflito) e E2E Playwright.
- **Evidência esperada:** testes verdes, incluindo aprovação com horário ocupado.
- **Comportamento observável:** o cliente solicita pelo app, o administrador decide pela web e o horário muda só na aprovação.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): prazo para solicitar igual ao do cancelamento (2 horas antes) | regra | — | Bruno Lucildo |
| Decidido (2026-12-22): a solicitação troca só o horário; mudar de profissional ou de serviços fica fora (o administrador faz na edição, 0014) | escopo | — | Bruno Lucildo |
| Decidido (2026-12-22): a solicitação pendente expira quando o atendimento original começa | regra | — | Bruno Lucildo |
| Decidido (2026-12-22): não há limite de solicitações por agendamento, só uma pendente por vez | abuso | — | Bruno Lucildo |
| Decidido (2026-12-22): sem prazo para o administrador decidir; a solicitação expira quando o atendimento começa; as pendentes aparecem por ordem do horário original | experiência | — | Bruno Lucildo |
| Decidido (2026-12-22): quando o agendamento é cancelado ou tem horário ou profissional alterados, a solicitação pendente é encerrada automaticamente, sem efeito (estado Encerrada, distinto de Expirada), e o cliente é avisado (R13) | lista do administrador e estado exibido ao cliente | — | Bruno Lucildo |
| Premissa: a edição só de serviços ou observações não encerra a solicitação (a decisão cita horário e profissional); o aviso ao cliente é uma notificação própria da 0020 (R14), só quando o encerramento vem de ação do administrador | regra e notificações | Não | Bruno Lucildo |
| Pergunta (default sugerido: só o cliente que solicitou vê o motivo da recusa; limite curto definido no plano): visibilidade e tamanho do motivo | privacidade | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | Últimas premissas decididas no quiz | Quiz da Fase 2 |
| 2026-12-22 | Sem prazo de decisão do administrador | Quiz das pendências não bloqueantes |
| 2026-12-22 | Escopo: removido "e de profissional, se a solicitação permitir" (contradizia a premissa decidida de trocar só o horário); R1: parâmetro de desconsiderar o próprio agendamento e janela do cliente; R6: aprovação recusada se Cancelado ou horário passado; R9: eventos na tabela transacional e "agendamento alterado" na aprovação; conflito de decisão (409) e testes de componente do app; risco de o administrador não ser notificado; 2 perguntas novas | Auditoria do `refine-spec`: contradição interna, estado do agendamento na aprovação sem regra, evento de disponibilidade omitido |
| 2026-12-22 | **R13 novo (Must)**: encerramento automático (estado Encerrada) da solicitação pendente ao cancelar o agendamento ou alterar horário ou profissional, com aviso ao cliente; escopo, R10 e §5 com o estado Encerrada; pergunta correspondente de §11 decidida (antes sugeria "expirada") e premissa nova | Decisão do responsável no quiz das perguntas abertas |
