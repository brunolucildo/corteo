# Plano — Status do atendimento

- **Status:** rascunho
- **Slug:** atendimento-status
- **Spec:** `.specs/0019-atendimento-status.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0019-atendimento-status
- **Depende de (planos):** `0011-agendamentos-nucleo`, `0013-agendamentos-tempo-real`, `0014-agenda-administrativa`, `0018-app-agenda-barbeiro` (todos em `.plans/`, escritos por outros agentes)
- **Bloqueios herdados da spec:** nenhum (a spec não tem pergunta bloqueante). Bloqueios do plano: ver "Perguntas abertas" (validação do Advisor e comandos de gate).

## Contexto
O agendamento nasce Agendado (0011). Falta a máquina de status operada pelo barbeiro (app) e pelo administrador (web), o evento de conclusão que a Fase 3 usa para comissão e plano (0024, 0030) e o histórico do barbeiro. Nada existe no repositório: o esqueleto vem da 0001.

## Objetivo
Barbeiro e administrador conduzem Agendado → Confirmado → Em atendimento → Concluído (ou Cliente ausente) com histórico, auditoria (administrador) e eventos gravados na mesma transação; o evento "atendimento concluído" sai uma única vez, sem dados pessoais.

## Não-objetivos
Criação, cancelamento básico (0011), edição e troca de profissional (0014), cancelamento pelo cliente (0016), cálculo de comissão e consumo de plano (Fase 3), notificações das mudanças (0020), penalidade por Cliente ausente e rotina de encerramento de agendamentos sem status (backlog), tolerância de 15 min configurável.

## Usuários e permissões
- Barbeiro: confirma, inicia, conclui e marca ausente só os próprios atendimentos (403 nos de outro profissional); vê o histórico só dos seus.
- Administrador: qualquer atendimento da barbearia; transições geram auditoria.
- Cliente: nenhuma transição (403). Isolamento por barbearia com RLS (ADR 0004); `X-Barbearia` obrigatório.

## Fluxos e estados
- Feliz: Agendado → Confirmado → Em atendimento → Concluído. Alternativas: Confirmado → Cliente ausente; Agendado/Confirmado → Cancelado (0011).
- Vazio: histórico sem atendimentos no período. Carregando: botões bloqueados no envio. Erro: 422 (transição ou janela inválida), 403, 409 (mudança simultânea), sem rede.
- Retry: repetir transição já aplicada devolve o estado atual (idempotente, sem novo histórico nem evento). Estados finais não reabrem.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | As transições válidas são: Agendado → Confirmado; Confirmado → Em atendimento; Em atendimento → Concluído; Agendado ou Confirmado → Cancelado (0011); Confirmado → Cliente ausente | Must | Given um Agendado, When tenta ir direto a Concluído, Then recebe 422 |
| R2 | Barbeiro e administrador confirmam um agendamento (Agendado → Confirmado) | Must | Given um Agendado, When o barbeiro confirma, Then o status vira Confirmado |
| R3 | O barbeiro só altera o status dos próprios atendimentos; o administrador, de qualquer um | Must | Given outro profissional, When o barbeiro tenta confirmar, Then recebe 403 |
| R4 | "Em atendimento" pode ser marcado a partir de 15 minutos antes do início (inclusive); "Cliente ausente" só após o início; as duas regras valem para o barbeiro e para o administrador | Must | Given 20 minutos antes, When o barbeiro tenta marcar Em atendimento, Then recebe 422; Given exatamente 15 minutos antes ou 10 minutos antes, Then aceita; Given antes do horário, When o barbeiro ou o administrador tenta marcar Cliente ausente, Then recebe 422 |
| R5 | Concluído, Cancelado e Cliente ausente são estados finais; nenhum retorna a outro estado | Must | Given um Concluído, When tenta reabrir, Then recebe 422 |
| R6 | Cada transição grava o histórico (de, para, ator, instante), publica o evento "status alterado" (só identificadores e os estados de e para, na tabela de eventos da 0011) e é idempotente quando repetida com o mesmo destino | Must | Given duas chamadas iguais, When ocorrem, Then há um só registro de histórico e um só evento de status; Given Cliente ausente, When marcado, Then o evento "status alterado" para Cliente ausente é publicado |
| R7 | Ao concluir, publica-se também o evento "atendimento concluído" com identificadores, profissional, data (do atendimento) e preços dos itens, uma única vez, sem dados pessoais | Must | Given a conclusão repetida, When ocorre, Then só um evento é publicado; Given o evento, When inspeciona o conteúdo, Then não há nome, e-mail, telefone nem CPF |
| R8 | Transições feitas pelo administrador geram auditoria sem dados pessoais | Must | Given uma confirmação pelo administrador, When ocorre, Then há registro de auditoria |
| R9 | No app, o barbeiro vê as ações possíveis do atendimento conforme o estado e confirma antes de ações finais; ações fora da janela de tempo (R4) ficam indisponíveis com explicação | Must | Given um Confirmado, When abre o detalhe, Then vê "Iniciar", "Cliente ausente" e não vê "Concluir"; Given um Confirmado 30 minutos antes do início, Then "Iniciar" e "Cliente ausente" estão indisponíveis com a explicação |
| R10 | Na agenda da web, o administrador vê o status e aciona as transições permitidas | Must | Given um Agendado, When confirma na agenda, Then o status muda e a tela atualiza |
| R11 | O barbeiro consulta o histórico de atendimentos por período, com o nome dos clientes atendidos e sem outros dados pessoais | Must | Given um período, When filtra, Then vê os atendimentos Concluídos e Cliente ausente dele, com o nome do cliente; Given a resposta, When inspeciona, Then não há CPF, e-mail, telefone nem data de nascimento |
| R12 | Estados vazio, carregando e erro; ao vivo pelo fluxo da 0013; dados isolados por barbearia | Should | Given a agenda aberta, When outra pessoa muda o status, Then a tela atualiza |

## Contratos de dados
- Reaproveita `agendamento` e `agendamento_status_historico` (0011): colunas de, para, ator (conta), instante. Nenhuma tabela nova esperada; se faltar coluna (ex.: versão para controle otimista), é desvio a registrar antes de codar.
- Evento "status alterado": `agendamento_id`, `de`, `para`, `profissional_id`, `ocorrido_em`; "atendimento concluído": `agendamento_id`, `profissional_id`, `data_atendimento` (fuso da barbearia), itens `{servico_id, preco_centavos}`. Nenhum PII. Retenção da tabela de eventos: definida no plano da 0020.
- Histórico do barbeiro devolve só `cliente.nome` (nunca CPF, e-mail, telefone, nascimento).

## Integrações
Sem sistema externo. Interna: tabela de eventos transacional (0011) e SSE (0013, em memória após o commit). Falha: erro ao gravar evento ou histórico desfaz a transição inteira; falha do SSE não afeta a operação. Não há retry nesta spec (o processamento do evento é da 0020).

## Decisões e premissas
- Decisão (spec): "Em atendimento" a partir de 15 min antes (constante); Cliente ausente só após o início; Agendado não vai direto a Em atendimento; barbeiro vê só o próprio histórico; evento gravado na transação e processado por job (garantia híbrida).
- Premissa (reversível): endpoint único `POST /v1/agendamentos/{id}/status` com `{ "status": "..." }`; histórico em `GET /v1/atendimentos/historico?de=&ate=` (nomes finais no OpenAPI). Impacto: só contrato.
- Premissa: mudança simultânea detectada por atualização condicional (`WHERE status = :de`) devolvendo 409. Impacto: sem coluna nova.
- Premissa: idempotência do evento por chave única (tipo + `agendamento_id` + destino) na tabela de eventos da 0011, a confirmar no plano da 0011. Impacto: se a tabela não tiver chave de deduplicação, a fatia 2 exige ajuste (desvio).
- Premissa: relógio injetável (TESTING.md §4) para testar a janela de 15 min.
- Dúvida: "consulta de clientes atendidos" sem tela própria (default da spec §11).

## Abordagem
1. Escrever (TDD) o domínio `StatusAtendimento` e a tabela de transições com a janela de tempo em `agendamentos/domain`.
2. Caso de uso `AlterarStatusAtendimento` (um arquivo): carrega, valida papel e propriedade, aplica transição condicional, grava histórico e evento(s) na mesma transação.
3. Controller só traduz HTTP; auditoria do administrador via serviço de auditoria da 0005.
4. Caso de uso `ListarHistoricoBarbeiro` com projeção sem PII.
5. Eventos SSE de status (0013) após o commit; UI web e app consomem.
6. Atualizar `API.md` e o OpenAPI gerado; regenerar o cliente tipado (ADR 0011).

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: máquina de estados no domínio + `confirmar` ponta a ponta (barbeiro dono e administrador), histórico, evento "status alterado", idempotência, 403 de outro profissional e do cliente | R1, R2, R3, R5, R6 | Unitário TDD das transições (válidas, inválidas, finais); integração: confirmar, repetir (1 histórico, 1 evento), 403, isolamento entre tenants com RLS; E2E API Playwright: confirmar | pendente |
| 2 | Em atendimento, Cliente ausente e janela de tempo com relógio injetável; 409 em mudança simultânea | R4, R1, R5, R6 | Unitário: 20, 15 e 10 min antes; ausente antes do início = 422; integração: duas requisições concorrentes (1 aceita, 1 409); evento de Cliente ausente publicado | pendente |
| 3 | Concluir: evento "atendimento concluído" único e sem PII | R7, R6 | Unitário do payload; integração: conclusão repetida gera 1 evento; inspeção do payload sem nome, e-mail, telefone, CPF | pendente |
| 4 | Auditoria das transições do administrador | R8 | Integração: confirmação pelo administrador cria registro de auditoria sem PII; barbeiro não cria | pendente |
| 5 | Histórico do barbeiro por período (API) | R11 | Integração: só os dele, só Concluído e Cliente ausente, resposta sem CPF/e-mail/telefone/nascimento; barbeiro sem profissional associado recebe vazio; E2E API | pendente |
| 6 | Web: ações de status na agenda e atualização ao vivo | R10, R12 | E2E Playwright web: confirmar na agenda, tela atualiza, estados vazio/erro; permissões | pendente |
| 7 | App: ações no detalhe e tela de histórico | R9, R11, R12 | Testes de componente (único nível do mobile): ações por estado, indisponíveis fora da janela com explicação, confirmação antes de ação final, histórico vazio/carregando/erro | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/domain/status-atendimento.ts` e testes — máquina de estados.
- `apps/api/src/modules/agendamentos/application/alterar-status-atendimento.ts`, `listar-historico-barbeiro.ts` — casos de uso.
- `apps/api/src/modules/agendamentos/infrastructure/` — repositório e gravação de evento.
- `apps/api/src/modules/agendamentos/presentation/` — controllers e DTOs.
- `apps/web` (agenda administrativa da 0014) — botões de transição; `apps/mobile` (detalhe da 0018) — ações e tela de histórico.
- `.docs/API.md` — endpoints e catálogo de eventos.

## Testes
- Unitário: transições, janela de 15 min, estados finais, payload dos eventos.
- Integração (PostgreSQL real): idempotência, concorrência, RLS, permissões, ausência de PII.
- E2E: Playwright (API e web); o app só tem teste de componente.
- Manual: no app, conduzir um atendimento do início ao fim e conferir a agenda web.

## Riscos e rollback
- Risco: evento de conclusão perdido ou duplicado afeta a comissão (0030). Mitigação: tabela transacional e chave de deduplicação.
- Risco: fuso/janela de 15 min com relógio real. Mitigação: relógio injetável e testes de borda.
- Como reverter: sem migration prevista, basta reverter o PR; se uma migration for necessária, ela deve ser aditiva (coluna anulável) com rollback por migration inversa.

## Critério de pronto
- [ ] Critérios de aceite R1 a R12 verificados (R12 Should).
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR, criados pela 0001).
- [ ] Testes obrigatórios: isolamento entre tenants; suíte unitária/integração rodada (fora do gate de merge, `QA.md` §3).
- [ ] `API.md` e OpenAPI atualizados na mesma mudança.
- [ ] ADR: nenhum previsto; se o desvio de chave de deduplicação ocorrer, registrar.
- [ ] Nenhum dado pessoal em logs; PR aberto sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; este plano está em `rascunho` | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` e do executor de testes estão A DEFINIR até a 0001 | rodar gates | Sim, para validar fatias (RULES §8) | Bruno Lucildo (spec 0001) |
| Formato/chave de deduplicação da tabela de eventos da 0011 | R6 e R7 (idempotência) | Não (premissa acima) | Bruno Lucildo |
