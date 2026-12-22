# Plano — Notificações básicas

- **Status:** rascunho
- **Slug:** notificacoes-basicas
- **Spec:** `.specs/0020-notificacoes-basicas.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0020-notificacoes-basicas
- **Depende de (planos):** `0011-agendamentos-nucleo` (tabela de eventos), `0013-agendamentos-tempo-real`, `0016-app-meus-agendamentos`, `0017-reagendamento-solicitacao`, `0018-app-agenda-barbeiro`, `0019-atendimento-status`
- **Bloqueios herdados da spec:** nenhum (spec sem pergunta bloqueante). Bloqueios do plano: ver "Perguntas abertas".

## Contexto
A Fase 2 notifica **dentro do app** (lista e aviso ao vivo; sem push nem e-mail). Os eventos de domínio já são gravados em tabela na transação do dado (0011, 0014, 0017, 0019), mas **ninguém os processa**: esta spec cria o processador por job (pg-boss, ADR 0008) que também servirá a comissão (0030) e a cobrança (0025). É o módulo `notificacoes`, ainda inexistente.

## Objetivo
Cada evento relevante gera exatamente uma notificação por destinatário (mesmo com entrega repetida), o cliente recebe o lembrete 24 h antes sem duplicidade, e cliente e barbeiro veem a lista ao vivo, com contagem de não lidas.

## Não-objetivos
Push e registro de dispositivo (Fase 4), e-mail, preferências, avisos administrativos, notificações de plano/cobrança (0025), notificar o administrador, o SSE em si (0013).

## Usuários e permissões
Cliente e barbeiro leem e marcam como lidas só as próprias notificações da barbearia selecionada (`X-Barbearia`); administrador não é destinatário. RLS por `tenant_id`; cliente sem conta vinculada não gera destinatário.

## Fluxos e estados
- Feliz: evento gravado → job processa → notificação criada → evento SSE "notificação criada" (só identificador e conta destinatária) → lista e contagem atualizam → pessoa marca como lida.
- Vazio: "Nenhuma notificação". Carregando: esqueleto e paginação. Erro: falha ao listar (tentar de novo); falha no processamento reprocessa sem afetar a operação de negócio.
- Parcial: uma falha de destinatário não impede o outro. Retry: reprocesso e job de lembrete idempotentes.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Cada notificação guarda conta, barbearia, tipo, texto, referência ao agendamento, lida ou não e instante | Must | Given uma notificação criada, When consulta, Then os campos existem e a leitura é do dono |
| R2 | O cliente recebe: agendamento confirmado, horário alterado, agendamento cancelado e decisão do reagendamento; cliente sem conta vinculada não tem destinatário | Must | Given o administrador cancelando, When ocorre, Then o cliente recebe a notificação de cancelamento; Given um cliente cadastrado sem conta, When o administrador cancela, Then nenhuma notificação é criada e o cancelamento segue normal |
| R3 | O barbeiro recebe: novo agendamento, cancelamento, reagendamento e alteração na agenda | Must | Given um cliente agendando com o barbeiro, When ocorre, Then o barbeiro recebe "novo agendamento" |
| R4 | Cada evento gera uma notificação por destinatário, mesmo que o evento seja entregue mais de uma vez | Must | Given o evento repetido, When processa, Then existe uma só notificação por destinatário |
| R5 | O lembrete é gerado 24 horas antes do início, um por agendamento Agendado ou Confirmado | Must | Given um agendamento para daqui a 3 dias, When chega 24 horas antes, Then o cliente recebe o lembrete |
| R6 | O lembrete é reprogramado quando o horário muda e cancelado quando o agendamento é cancelado ou concluído | Must | Given um agendamento reagendado, When o job roda, Then o lembrete sai no novo horário e não no antigo |
| R7 | Agendamentos criados com menos de 24 horas de antecedência não geram lembrete; se depois o horário passar a ficar a mais de 24 horas, o lembrete é programado | Must | Given um agendamento para daqui a 5 horas, When criado, Then não há lembrete; Given esse agendamento reagendado para daqui a 3 dias, When o horário muda, Then o lembrete é programado para 24 horas antes do novo horário; Given o reagendamento para daqui a 6 horas, Then continua sem lembrete |
| R8 | O texto da notificação traz só o necessário (tipo, serviço, data e hora) e nunca é logado; o motivo do cancelamento feito pelo administrador (0011 R7) nunca consta no texto nem no payload | Must | Given o texto, When inspeciona os logs, Then não há conteúdo de notificação nem dados pessoais; Given um cancelamento do administrador com motivo, When a notificação ao cliente é criada, Then o texto e o payload não contêm o motivo |
| R9 | A lista de notificações no app mostra as mais recentes primeiro, com contagem de não lidas, e permite marcar uma ou todas como lidas | Must | Given três não lidas, When marca uma, Then a contagem cai para duas |
| R10 | Uma nova notificação aparece ao vivo na lista e na contagem pelo fluxo da 0013 | Should | Given a lista aberta, When chega um evento, Then a lista e a contagem atualizam |
| R11 | Cada pessoa só lê as próprias notificações da barbearia selecionada; dados isolados por barbearia | Must | Given outra conta, When tenta ler, Then não vê nada |
| R12 | Falha no processamento de uma notificação não impede a operação de negócio que a originou e é reprocessada | Must | Given uma falha ao gravar a notificação, When ocorre, Then o agendamento permanece e a notificação é tentada de novo |
| R13 | Retenção das notificações lidas por 90 dias (decidido em §11), com limpeza por job | Should | Given notificações lidas há mais de 90 dias, When o job roda, Then são removidas; Given lidas há menos de 90 dias ou não lidas, Then permanecem |
| R14 | Quando a solicitação de reagendamento pendente é encerrada por ação do administrador (cancelamento do agendamento, ou alteração de horário ou de profissional; 0017 R13), o cliente recebe a notificação "solicitação de reagendamento encerrada" (texto fixo, sem motivo); encerramento causado pelo cancelamento do próprio cliente não notifica | Must | Given uma pendente e o administrador trocando o horário, When o evento de encerramento é processado, Then o cliente recebe a notificação; Given o mesmo evento entregue duas vezes, Then há uma só notificação; Given o cliente cancelando o próprio agendamento com solicitação pendente, Then nenhuma notificação de encerramento é criada; Given um cliente sem conta vinculada, Then nenhuma notificação é criada e o encerramento segue |

## Contratos de dados
- `notificacao`: `id`, `tenant_id`, `conta_id` (destinatário), `tipo`, `texto` (fixo por tipo, pt-BR), `agendamento_id`, `evento_id`, `lida_em` (nulo = não lida), `criada_em`. Chave única `(evento_id, conta_id, tipo)` garante R4. PII: o texto só tem serviço, data e hora; nunca o motivo do cancelamento; nunca logado.
- `lembrete_agendamento` (ou chave de job pg-boss por `agendamento_id`): instante programado e estado; reprogramado em "agendamento alterado".
- Consome a tabela de eventos da 0011 (marca processado por consumidor). Retenção dos eventos já processados: definida aqui (premissa: 30 dias, só identificadores).
- Retenção: lidas 90 dias (contados da leitura, default da spec); não lidas mantidas.

## Integrações
pg-boss (ADR 0008, no PostgreSQL). Processador: fila por consumidor, **premissa:** 5 tentativas com espera exponencial (30 s base) e descarte para fila de falhas com métrica/log sem PII; valores finais no ADR. Timeout por job: 30 s. SSE: emite "notificação criada" só após o commit, endereçado à conta (0013 R4). Falha: reprocessa; operação de negócio nunca é bloqueada.

## Decisões e premissas
- Decisão (spec): garantia híbrida (tabela transacional + job; SSE em memória); texto fixo por tipo; "confirmado" = notificação de status Confirmado; retenção lidas 90 dias; motivo do cancelamento fora do texto.
- Premissa: destinatários conforme o default da spec §11 (barbeiro: novo agendamento na criação e no novo profissional, reagendamento na aprovação, alteração na edição/troca, cancelamento sempre; cliente não é notificado do cancelamento que ele próprio fez). Impacto: R2/R3.
- Premissa: na aprovação do reagendamento (0017) o cliente recebe só a notificação da decisão, não a de "horário alterado" (default da spec). Impacto: R4.
- Premissa: "solicitação encerrada" é tipo próprio, categoria Agendamentos (0032).
- Premissa: lembrete implementado como job agendado pg-boss com `singletonKey` por agendamento (reprogramar = cancelar e criar). Impacto: R5 a R7.
- Premissa: config do pg-boss reaproveitada da 0017; se ausente, criada aqui e registrada em ADR.
- Dúvida: biblioteca SSE no React Native (decidida no plano da 0013).

## Abordagem
1. Registrar ADR da garantia de entrega e da política de repetição do processador.
2. Criar `notificacoes/domain` (tipos, textos fixos, política de destinatários) com TDD.
3. Criar processador de eventos (worker pg-boss) com consumo idempotente por `(evento_id, conta_id, tipo)`.
4. Migrations `notificacao` e lembrete com `tenant_id` e RLS.
5. Endpoints `GET /v1/notificacoes`, `POST /v1/notificacoes/{id}/lida`, `POST /v1/notificacoes/lidas`, `GET /v1/notificacoes/nao-lidas/contagem` (nomes finais no OpenAPI).
6. Tipo SSE "notificação criada" no catálogo da 0013; lista no app (cliente e barbeiro).
7. Job de retenção; atualizar `API.md`, `OBSERVABILITY.md` (métricas dos jobs).

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: processador pg-boss consome "agendamento criado", cria "novo agendamento" ao barbeiro (idempotente) e `GET /v1/notificacoes` devolve só as dele | R1, R3, R4, R11, R12 | Unitário da política de destinatários; integração (Postgres real + pg-boss): evento entregue 2x = 1 notificação, falha injetada é reprocessada e o agendamento permanece, RLS entre tenants; E2E API Playwright | pendente |
| 2 | Demais notificações por evento (cliente e barbeiro), sem destinatário para cliente sem conta, texto sem motivo | R2, R3, R8, R14 | Unitário dos textos; integração: cancelamento do administrador com motivo (payload sem motivo), cliente sem conta, encerramento de solicitação (administrador notifica, cliente não), evento duplicado | pendente |
| 3 | Lista paginada, contagem de não lidas e marcar uma/todas | R9, R11 | Integração: ordem decrescente, contagem 3→2, outra conta não vê; E2E API | pendente |
| 4 | Lembrete de 24 h: programar, reprogramar, cancelar, sem lembrete se <24 h | R5, R6, R7 | Unitário do cálculo no fuso da barbearia (relógio injetável); integração: job dispara uma vez, reagendamento move o lembrete, cancelado/concluído não dispara; E2E API | pendente |
| 5 | Aviso ao vivo "notificação criada" via SSE | R10 | Integração: só o destinatário recebe, administrador não; sem texto no evento | pendente |
| 6 | Job de retenção de lidas (90 dias) e dos eventos processados | R13 | Integração com relógio controlado: >90 dias lida removida; <90 e não lida permanecem | pendente |
| 7 | App: lista de notificações, contagem e leitura (cliente e barbeiro) | R9, R10 | Testes de componente: vazio, carregando, erro, marcar lida, contagem ao vivo | pendente |

## Arquivos previstos
- `apps/api/src/modules/notificacoes/{domain,application,infrastructure,presentation}/` — módulo novo (consumidores, repositório, controller).
- `apps/api/src/shared/eventos/` (ou equivalente criado na 0011) — leitura/marcação da tabela de eventos e worker.
- `apps/api/src/db/migrations/` — `notificacao`, lembrete, RLS.
- `packages/` (cliente SSE da 0013) — tipo "notificação criada"; `apps/mobile` — telas de notificações.
- `.adrs/` — ADRs listados abaixo; `.docs/API.md`, `.docs/DATA.md`, `.docs/OBSERVABILITY.md`.

## Testes
- Unitário: política de destinatários, textos fixos, cálculo do lembrete.
- Integração (Postgres real): idempotência, RLS, retry, retenção, pg-boss.
- E2E: Playwright de API (evento → notificação, idempotência, lembrete, isolamento); app só com testes de componente.
- Manual: conta barbeiro com app aberto recebe "novo agendamento" ao vivo.

## Riscos e rollback
- Risco: perda/duplicidade de eventos. Mitigação: chave única por evento+destinatário e tentativas limitadas.
- Risco: lembrete fora de hora por fuso. Mitigação: cálculo no fuso da barbearia e teste de mudança de horário.
- Risco: 1º uso do pg-boss. Mitigação: reutilizar config da 0017 ou ADR.
- Rollback: migrations aditivas (tabelas novas); desligar o worker (a operação de negócio continua, eventos acumulam na tabela) e reverter o PR.

## Critério de pronto
- [ ] R1 a R14 verificados (R10 e R13 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); suíte de integração rodada.
- [ ] ADRs: garantia de entrega dos eventos (tabela transacional + job, SSE em memória); política de repetição e retenção do processador; configuração do pg-boss (se não existir da 0017).
- [ ] `API.md`/`DATA.md` atualizados; logs sem conteúdo de notificação nem PII.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status do plano | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` A DEFINIR até a 0001 | validar fatias | Sim, para validar (RULES §8) | Bruno Lucildo |
| Destinatários por evento, duplicidade na aprovação do reagendamento, retenção das não lidas (defaults na spec §11) | R2, R3, R4, R13 | Não | Bruno Lucildo |
| Notificar o barbeiro da confirmação feita pelo administrador | conteúdo | Não | Bruno Lucildo |
| Valores de tentativas, espera e retenção dos eventos (premissas acima) | R12 | Não | Bruno Lucildo (via ADR) |
