# Plano — Solicitação de reagendamento

- **Status:** rascunho
- **Slug:** reagendamento-solicitacao
- **Spec:** `.specs/0017-reagendamento-solicitacao.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0017-reagendamento-solicitacao
- **Depende de (planos):** 0014-agenda-administrativa-plan, 0016-app-meus-agendamentos-plan (e 0011, 0012, 0013 por transitividade)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente; **a fatia 6 (job de eventos) tem pergunta bloqueante própria sobre a ordem com a 0020** (ver Perguntas abertas).

## Contexto
O cliente cancela direto, mas **solicita** o reagendamento; o administrador aprova ou recusa. O horário antigo só é liberado na aprovação, que revalida jornada, exceções e conflito na mesma transação (ADR 0009). A 0014 já publica "agendamento alterado" com indicadores (R16) e a 0011 publica "agendamento cancelado"; esta spec os consome para encerrar solicitações pendentes.

## Objetivo
O cliente solicita um novo horário pelo app; o administrador decide pela web; o horário muda só na aprovação, de forma atômica; solicitações obsoletas são encerradas, expiradas ou canceladas sem efeito.

## Não-objetivos
Reagendamento direto do administrador (0014); cancelamento pelo cliente (0011/0016); texto e entrega das notificações (0020, que também envia o aviso de encerramento); cobrança por reagendamento; aprovação pelo barbeiro; troca de profissional ou serviços pela solicitação.

## Usuários e permissões
Somente o dono do agendamento solicita (outro cliente 403); somente administradores decidem; barbeiro não decide. Cliente vê o estado e o motivo da recusa só da própria solicitação. Isolamento por barbearia (RLS).

## Fluxos e estados
- **Caminho feliz:** cliente solicita → administrador aprova → agendamento muda de horário → cliente vê o novo horário.
- **Vazio:** sem pendentes, a lista do administrador mostra estado vazio.
- **Carregando:** esqueletos e botões bloqueados no envio.
- **Erro:** duplicada (409), prazo vencido (422), horário ocupado na aprovação (409), decisão contrária/solicitação não pendente (409), sem rede.
- **Sucesso parcial:** a aprovação é atômica (troca e liberação juntas ou nenhuma).
- **Cancelamento/retry:** repetir aprovação/recusa é idempotente; o cliente cancela a pendente.
- **Estados:** Pendente → Aprovada, Recusada, Expirada, Cancelada (cliente) ou Encerrada (cancelamento do agendamento ou alteração de horário/profissional, R13).

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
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

## Contratos de dados
Tabela `solicitacao_reagendamento` (`tenant_id`, RLS): `agendamento_id`, `inicio_solicitado`, `inicio_original` e `profissional_original_id` (para detectar alteração desde a solicitação, R13), `estado` (pendente, aprovada, recusada, expirada, cancelada, encerrada), `motivo_recusa` (curto, ≤ 200, visível só ao cliente solicitante e ao administrador), `decidido_por`, `decidido_em`; índice único parcial `(tenant_id, agendamento_id) WHERE estado='pendente'` (R2). Rotas `/v1/solicitacoes-reagendamento` (criar, listar pendentes por horário original, aprovar, recusar, cancelar) e o estado da solicitação no detalhe do agendamento (R10). Eventos novos: `reagendamento.solicitado`, `.aprovado`, `.recusado`, `.encerrado` (só ids) na tabela da 0011. Consumo idempotente por `evento_dominio.id` (ou chave natural estado→encerrada). **PII:** o motivo da recusa é texto livre: sem log/auditoria/evento; retenção: A DEFINIR junto da do agendamento.

## Integrações
Job pg-boss: expiração (`startAfter` = início original, com varredura periódica de segurança) e consumo dos eventos da 0011/0014. Idempotente, com retry do pg-boss em falha; se o job atrasar, a regra de 409 na aprovação (R13) protege. Aprovação usa a restrição de exclusão da 0011 (transação única: validar → `UPDATE` do horário → solicitação aprovada → histórico → eventos → auditoria). Sem sistema externo.

## Decisões e premissas
- Decisão (spec): prazo de 2 h igual ao do cancelamento; troca só o horário; expira quando o atendimento começa; só uma pendente por vez e sem limite de solicitações; sem prazo para decidir; Encerrada ≠ Expirada; só o administrador decide.
- Premissa (spec): editar só serviços/observações não encerra a solicitação; o aviso ao cliente é notificação própria da 0020 (R14), só quando a ação vem do administrador.
- Premissa (reversível, default da spec): só o cliente solicitante (e o administrador) vê o motivo da recusa; limite 200 caracteres.
- Premissa (reversível): a 0017 cria a infraestrutura mínima do consumidor de `evento_dominio` por pg-boss (despachante idempotente por tipo) e o ADR de configuração do pg-boss; a 0020 a reutiliza. Impacto: ordem de implementação (ver Perguntas abertas).
- Premissa (reversível): a aprovação compara `inicio_original`/`profissional_original_id` da solicitação com o agendamento atual para devolver 409 antes do processamento do evento.
- Dúvida em aberto: o administrador não é notificado de novas solicitações (a 0020 não o notifica) — risco aceito, pendentes ordenadas pelo horário original.

## Abordagem
1. Migration da tabela e do índice único parcial; domínio com TDD (estados, transições, regras de prazo e de obsolescência).
2. Casos de uso: solicitar (consulta da 0012 com desconsiderar, janela e prazo), cancelar, recusar.
3. Caso de uso aprovar: transação com revalidação e atualização do horário reutilizando o serviço de reagendamento interno do módulo `agendamentos`; eventos e auditoria.
4. Infraestrutura pg-boss: job de expiração e despachante de eventos de 0011/0014 que encerra solicitações (idempotente).
5. Endpoints, OpenAPI, `API.md`; estado no detalhe do agendamento.
6. Telas: app (solicitar, acompanhar) e web (pendentes e decisão); testes.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: cliente solicita (API), administrador aprova (API) e o agendamento muda de horário liberando o antigo | R1, R5, R11 | Unitário: transições; integração (PostgreSQL real): solicitar mantém o horário, aprovar troca atomicamente e o antigo volta na 0012; outro cliente 403; E2E API Playwright: solicitar→aprovar | pendente |
| 2 | Regras de solicitação | R2, R3, R1 (janela e sobreposição ao próprio horário) | Integração: segunda pendente → 409 (índice único parcial); 90 min → 422; fora da janela → 422; horário sobreposto ao atual e livre aceito | pendente |
| 3 | Recusa, cancelamento da pendente, idempotência e conflito | R4, R6, R8 | Integração: recusar mantém o agendamento; aprovar com horário ocupado → 409 e nada muda; agendamento Cancelado → 409; horário passado → 422; repetir aprovação devolve o estado atual sem novo evento; decisão contrária → 409 | pendente |
| 4 | Eventos e auditoria | R9 | Integração: eventos de decisão + `agendamento.alterado` e auditoria sem PII; rollback sem evento | pendente |
| 5 | Expiração por job | R7 | Integração com relógio injetável e pg-boss real: no início do atendimento a pendente vira expirada; varredura de segurança | pendente |
| 6 | Encerramento automático (R13) e job de eventos | R13 | Integração: cancelamento (cliente e administrador) e troca de horário/profissional encerram; só observações não encerram; evento duplicado → um encerramento e um aviso; aprovar antes do processamento → 409; Encerrada não pode ser decidida nem expira | pendente |
| 7 | Estado no detalhe do cliente e telas (app e web) | R10, R12 | Componente (app): solicitar, estado recusada com motivo, Encerrada; E2E Playwright (web+API): lista de pendentes, aprovar, recusar, conflito na aprovação, estado vazio | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{domain,application,infrastructure,presentation}/solicitacao-reagendamento/` — domínio, casos de uso, repositório, controller
- `apps/api/src/modules/agendamentos/infrastructure/jobs/` — expiração e despachante de eventos (pg-boss)
- `apps/mobile/app/(cliente)/agendamento/[id]` e `src/reagendamento/` — solicitar e acompanhar
- `apps/web/src/app/(admin)/reagendamentos/` — pendentes e decisão
- `e2e/web/`, `e2e/api/` — Playwright
- `.docs/DATA.md`, `.docs/API.md`, `.docs/SECURITY.md` §6 (decisão do administrador)
- `.adrs/NNNN-pg-boss-configuracao-e-consumo-de-eventos.md` — se ainda não existir

## Testes
- Unitário: máquina de estados da solicitação, regras de prazo e obsolescência.
- Integração: PostgreSQL real e pg-boss — atomicidade, conflito, índice único parcial, idempotência dos eventos, expiração.
- E2E: Playwright (web e API): solicitar, aprovar, recusar, conflito na aprovação. App: componente.
- Manual: checklist web e mobile de `QA.md` §5.

## Riscos e rollback
- Risco: aprovação concorrente e horário ocupado → transação única e 409.
- Risco: primeiro uso do pg-boss → configuração em ADR, teste de reinício do processo.
- Risco: atraso do job deixa pendente obsoleta → 409 na aprovação por comparação de horário/profissional.
- Risco: administrador não vê novas solicitações (sem notificação) → lista ordenada; risco aceito pela spec.
- Rollback: reverter o PR e a migration (tabela nova isolada); os eventos novos são aditivos.

## Critério de pronto
- [ ] R1–R13 e os 7 critérios da §6 verificados.
- [ ] Gates de `QA.md` §3 passando (comandos A DEFINIR na 0001); E2E Playwright de solicitar/aprovar/recusar/conflito.
- [ ] `DATA.md`, `API.md` e `SECURITY.md` §6 atualizados; ADR do pg-boss/consumo de eventos criado.
- [ ] Checklist manual de web e mobile executado.
- [ ] Sem PII em log, auditoria e eventos.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Ordem: a 0011 diz que o processamento dos eventos por job fica na 0020, mas o R13 da 0017 (anterior à 0020) exige consumo por job. Confirmar que a 0017 entrega o despachante mínimo e a 0020 o reutiliza | fatia 6 e ADR | Sim (para a fatia 6; conflito entre specs, `RULES.md` §8) | Bruno Lucildo |
| Visibilidade e tamanho do motivo da recusa (default: só cliente solicitante e administrador; 200 caracteres) | privacidade | Não | Bruno Lucildo |
| Retenção de solicitações (LGPD) | `DATA.md` §4 | Não | Bruno Lucildo |
