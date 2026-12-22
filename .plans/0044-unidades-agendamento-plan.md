# Plano — Unidades no agendamento: escolha, disponibilidade e agendas

- **Status:** rascunho
- **Slug:** 0044-unidades-agendamento
- **Spec:** `.specs/0044-unidades-agendamento.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução (`.plans/fase-5-evolucao-breakdown.md`)
- **Branch sugerida:** feat/0044-unidades-agendamento (a partir da branch da 0043)
- **Depende de (planos):** `0012-agendamentos-disponibilidade`, `0014-agenda-administrativa`, `0015-app-agendar-cliente`, `0018-app-agenda-barbeiro`, `0043-unidades-cadastro`; consome `0011`, `0013`, `0016`, `0020`
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Herda da 0043 a migração com backfill (agendamentos existentes ficam na unidade padrão), cuja aprovação do plano da 0043 cobre; esta migração própria também exige aprovação (pergunta abaixo)

## Contexto
Com unidades (0043), o agendamento precisa saber onde acontece. O cliente escolhe a unidade quando a barbearia tem mais de uma; a disponibilidade considera só profissionais da unidade; a agenda administrativa e a do barbeiro respeitam a unidade; notificações informam nome e endereço. Mudança aditiva sobre as specs da Fase 2, com testes de regressão. Estado atual: nada implementado.

## Objetivo
Agendar, consultar disponibilidade e ver agendas por unidade, mantendo agendamentos antigos na unidade padrão, e a unidade do agendamento imutável quando o profissional é transferido depois.

## Não-objetivos
- Cadastro de unidades e vínculo de profissional (0043); caixa, despesas e estoque por unidade.
- Reagendar para outra unidade (reagendamento do cliente mantém a unidade; o administrador troca o profissional).
- Relatórios por unidade (0053, 0054); planos e créditos por unidade (valem em toda a barbearia).

## Usuários e permissões
- Cliente: escolhe a unidade (só com duas ou mais ativas) e vê a unidade do agendamento.
- Barbeiro: vê a agenda do próprio profissional; detalhe mostra a unidade.
- Administrador: filtra pela unidade ativa ou "todas"; ao agendar com "todas", escolhe a unidade; pode trocar para profissional de outra unidade por escolha explícita (R9).
- RLS por barbearia (ADR 0004); unidade não amplia nem reduz o acesso entre tenants.

## Fluxos e estados
- Feliz: cliente escolhe unidade → serviços → profissional → horário → confirma; voltar entre passos mantém as escolhas.
- Vazio: unidade sem profissionais para os serviços mostra mensagem e sugere outra unidade.
- Erro: profissional de outra unidade (422), "qualquer profissional" com 2+ unidades ativas sem unidade (422), conflito de horário (409, ADR 0009), unidade inativa (422).
- SSE: o evento só vai para telas com a unidade filtrada correspondente; sem dados pessoais (R8).

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Com duas ou mais unidades ativas (catálogo da 0043 R11), o fluxo de agendar no app inclui o passo "unidade"; com uma só, o passo não aparece | Must | Given duas unidades, When o cliente agenda, Then escolhe a unidade antes do profissional |
| R2 | A consulta de horários aceita a unidade e devolve só profissionais dela; "qualquer profissional" escolhe o de menos atendimentos no dia dentro da unidade | Must | Given a unidade B, When consulta, Then não aparecem profissionais da A |
| R3 | A criação recusa profissional que não pertence à unidade informada. Sem unidade informada, vale a do profissional escolhido; com "qualquer profissional" e duas ou mais unidades ativas, a unidade é obrigatória (premissa) | Must | Given profissional da A com unidade B, When cria, Then recebe 422; Given "qualquer profissional", duas unidades ativas e nenhuma unidade informada, When cria, Then recebe 422 |
| R4 | A agenda administrativa filtra pela unidade ativa (ou todas) e exibe a unidade de cada agendamento; ao agendar com "todas" selecionada, o administrador escolhe a unidade | Must | Given a unidade B ativa, When abre o dia, Then vê só agendamentos da B |
| R5 | O barbeiro vê agendamentos do próprio profissional, e o detalhe mostra a unidade | Must | Given um agendamento, When o barbeiro abre o detalhe, Then vê o nome e o endereço da unidade |
| R6 | O detalhe do agendamento do cliente, a confirmação e o lembrete informam a unidade (nome e endereço) | Must | Given um agendamento, When o cliente abre o detalhe, Then vê a unidade |
| R7 | Agendamentos existentes ficam na unidade padrão sem alteração de comportamento | Must | Given dados antigos, When migra, Then a agenda segue igual |
| R8 | O fluxo ao vivo (SSE) e as notificações respeitam a unidade quando houver filtro; sem dados pessoais nos eventos | Should | Given a agenda da unidade B aberta, When outro agendamento é criado na A, Then a tela não recebe o evento |
| R9 | Reagendar e trocar profissional na agenda só oferecem profissionais da mesma unidade, salvo escolha explícita do administrador de outra unidade (nesse caso o agendamento passa para a unidade do novo profissional) | Must | Given troca de profissional, When abre as opções, Then vê só profissionais da unidade |
| R10 | Dados isolados por barbearia com RLS; permissões inalteradas | Must | Given duas barbearias, When cada uma agenda, Then não há vazamento entre unidades de barbearias |
| R11 | A unidade de um agendamento é a do profissional na criação ou na troca de profissional e **não muda** quando o profissional é transferido depois (0043 R4) | Must | Given um agendamento concluído na unidade A e o profissional transferido para a B, When consulta o agendamento, Then ele segue na A |

## Contratos de dados
- Decisão do plano (spec §9): `agendamento.unidade_id` é gravado na criação e na troca de profissional (R11), com FK composta (tenant_id, unidade_id); não é derivada do profissional atual, o que preserva o passado após transferência (0043 R4). Alternativa descartada: derivar do histórico do profissional (consulta mais cara e frágil).
- Migração: adicionar `unidade_id` anulável, backfill com a unidade do profissional vigente (padrão nos dados antigos), depois NOT NULL; índice (tenant_id, unidade_id, início). Reversível com `down`.
- API: `unidade_id` na consulta de horários (0012), na criação (0011) e nos filtros da agenda (0014); respostas de agendamento incluem unidade (nome e endereço); eventos SSE com unidade, sem dados pessoais.
- Notificações (0020): conteúdo com nome e endereço da unidade (dado do estabelecimento, não pessoal).

## Integrações
- SSE da 0013 e notificações da 0020 (eventos por tabela e job): incluir unidade no payload; consumidores idempotentes.
- Mobile (0015/0016/0018): passo de unidade e exibição; testes de componente.
- Falha: unidade inativa ou de outro tenant → 422/404; migração falha → abortar sem estado parcial.

## Decisões e premissas
- Decisão (spec): a unidade do agendamento é a do profissional na criação ou troca e não muda depois (R11).
- Decisão deste plano: coluna `unidade_id` em `agendamento` (denormalização controlada) em vez de derivar. Impacto: duplicação de dado, mas imutabilidade e consulta simples; reversível por migration.
- Premissa (spec): reagendamento do cliente mantém a unidade; créditos do plano valem em qualquer unidade; unidade omitida vale a do profissional, com 2+ unidades e "qualquer profissional" é obrigatória (R3).
- Sem ADR novo se a decisão acima constar no ADR da 0043 (parte do contrato da coluna); caso contrário, anexar adendo ao ADR da 0043.
- Mudança aditiva nas specs 0011, 0012, 0014, 0015 e 0018: registrar o ajuste no plano e manter os testes de regressão da Fase 2.

## Abordagem
1. Aprovar e criar a migration `agendamento.unidade_id` (expand, backfill, contract) com `down`, testada em dados semeados.
2. Atualizar a criação de agendamento (R3, R11) e a troca de profissional (R9) para gravar e validar a unidade.
3. Atualizar a disponibilidade para filtrar por unidade e escolher "qualquer profissional" dentro dela (R2).
4. Atualizar a agenda administrativa (filtro, exibição, escolha ao agendar com "todas") e a agenda do barbeiro (R4, R5).
5. Incluir a unidade em detalhe, confirmação, lembrete e eventos SSE (R6, R8).
6. Atualizar o app do cliente com o passo de unidade (R1) e testes de regressão da Fase 2.

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: migration de `agendamento.unidade_id` (backfill = unidade do profissional) e criação de agendamento gravando a unidade, com 422 para profissional de outra unidade | R3, R7, R10, R11 | Integração: migração mantém a agenda; criação grava a unidade; 422; transferir profissional depois não muda o agendamento; RLS entre barbearias | pendente |
| 2 | Disponibilidade por unidade e "qualquer profissional" dentro dela | R2 | Unitário: escolha do profissional de menos atendimentos no dia na unidade; integração: horários só da unidade escolhida; regressão da 0012 | pendente |
| 3 | Agenda administrativa por unidade ativa e "todas", com unidade exibida; escolha ao agendar com "todas" | R4, R9 | Integração: filtro por unidade; troca de profissional só oferece a mesma unidade, com exceção explícita que move o agendamento; E2E Playwright (web): filtrar por unidade e agendar | pendente |
| 4 | Agenda do barbeiro e detalhes (barbeiro, cliente) com unidade; notificações e lembretes com nome e endereço | R5, R6 | Integração: detalhe com unidade; notificação gerada com nome e endereço; componente (mobile): detalhe do barbeiro e do cliente | pendente |
| 5 | App do cliente: passo "unidade" só com duas ou mais ativas; sem unidades, mensagem e sugestão | R1 | Componente: com 2 unidades o passo aparece, com 1 não; voltar mantém escolhas; unidade sem profissionais para os serviços | pendente |
| 6 | SSE e notificações respeitam a unidade; regressão geral da Fase 2 | R8, R10 | Integração: evento da unidade A não chega à tela da B; sem dados pessoais; suíte de regressão da Fase 2 verde | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{domain,application,infrastructure,presentation}/` — criação, troca de profissional, disponibilidade, agenda, SSE
- `apps/api/src/modules/notificacoes/` — conteúdo com unidade
- `apps/api/src/database/migrations/` — `agendamento.unidade_id`
- `apps/web/` — filtro por unidade e escolha ao agendar; `apps/mobile/src/` — passo de unidade e detalhes
- `packages/` (cliente gerado) e OpenAPI; `.docs/API.md`, `DATA.md`
- `.plans/0044-unidades-agendamento-plan.md`

## Testes
- Unitário: escolha do profissional dentro da unidade e validação profissional × unidade (função pura).
- Integração: migração e imutabilidade da unidade, disponibilidade por unidade, conflito de agenda (ADR 0009), SSE por unidade, regressão da Fase 2; PostgreSQL real em contêiner.
- E2E: Playwright (web e API): agendar por unidade, filtrar a agenda, trocar profissional na mesma unidade; gate 3 de `QA.md`.
- Manual: app: fluxo com duas unidades e com uma; agenda do barbeiro mostrando a unidade; temas claro e escuro.

## Riscos e rollback
- Risco: mudar specs da Fase 2 de forma não aditiva → só campos opcionais e filtros; regressão obrigatória.
- Risco: unidade divergir do profissional após transferência → coluna gravada + teste de R11.
- Risco: backfill em dados reais → testar em cópia semeada, `down` testado.
- Rollback: `down` remove `unidade_id` e os filtros voltam a ignorar a unidade (parâmetro opcional); reverter o PR; agendamentos permanecem.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] Migração testada up/down; regressão da Fase 2 verde
- [ ] `API.md`, `DATA.md` e cliente gerado atualizados
- [ ] Nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Aprovar a migration com backfill de `agendamento.unidade_id` (RULES §8) | modelo de dados | Sim, para a fatia 1 | Bruno Lucildo |
| Confirmar: coluna gravada no agendamento em vez de derivada do histórico | modelo | Não | Bruno Lucildo |
| Premissas: reagendamento mantém a unidade; créditos do plano valem em qualquer unidade | regra | Não | Bruno Lucildo |
