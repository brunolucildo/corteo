# Plano de fase — Fase 2: Agendamentos

- **Status:** rascunho
- **Fase:** 2 de 5 (MVP = Fases 1 a 3, com app básico)
- **Mapa:** `.plans/fase-2-agendamentos-breakdown.md`
- **Data:** 2026-12-22

## 1. Objetivo e resultado observável

Permitir que o cliente agende pelo app, que o barbeiro conduza os atendimentos pelo app e que o administrador gira toda a agenda pela web, com cancelamento, reagendamento, atualização em tempo real (SSE) e notificações básicas dentro do app (sem push nem e-mail).

**Resultado observável:**
- Cliente escolhe serviços, profissional (ou "qualquer"), horário e confirma; dois clientes não conseguem o mesmo horário (restrição de exclusão no banco).
- Administrador cria, edita, cancela e troca profissional na agenda web; o barbeiro vê a agenda do dia, semana e mês no app.
- Barbeiro e administrador marcam o status do atendimento; reagendamento é solicitado pelo cliente e decidido pelo administrador.
- Notificações aparecem na lista do app, ao vivo e com lembrete 24 h antes.

## 2. Pré-requisitos

- Fase 1 concluída (critério de saída verificado): serviços, profissionais, horários, clientes, vínculos e app com login.
- Specs 0011–0020 refinadas e promovidas a `pronta`.
- Ajustes pendentes em specs da Fase 1 feitos ou registrados: 0006 (intervalo de início do serviço, tratado na 0012), 0007 (filtro por vários serviços), 0008 (evento de disponibilidade), 0010 (texto sobre push).
- Requisitos novos do refine-spec já confirmados pelo responsável: 0011 R13, 0012 R11 e R5 (422), 0014 R14.

## 3. Ordem de execução

Sequência do mapa, um PR por spec, branches encadeadas, nunca merge automático.

| Ordem | Spec | Plano individual | Depende de | Tamanho | Status do plano |
| --- | --- | --- | --- | --- | --- |
| 1 | 0011 `agendamentos-nucleo` | `0011-agendamentos-nucleo-plan.md` | Fase 1 | G | a gerar |
| 2 | 0012 `agendamentos-disponibilidade` | `0012-agendamentos-disponibilidade-plan.md` | 0011 | G | a gerar |
| 3 | 0013 `agendamentos-tempo-real` | `0013-agendamentos-tempo-real-plan.md` | 0011 | M | a gerar |
| 4 | 0014 `agenda-administrativa` | `0014-agenda-administrativa-plan.md` | 0011, 0012, 0013 | G | a gerar |
| 5 | 0015 `app-agendar-cliente` | `0015-app-agendar-cliente-plan.md` | 0010, 0012, 0013 | G | a gerar |
| 6 | 0016 `app-meus-agendamentos` | `0016-app-meus-agendamentos-plan.md` | 0011, 0015 | M | a gerar |
| 7 | 0017 `reagendamento-solicitacao` | `0017-reagendamento-solicitacao-plan.md` | 0014, 0016 | M | a gerar |
| 8 | 0018 `app-agenda-barbeiro` | `0018-app-agenda-barbeiro-plan.md` | 0010, 0011, 0013 | M | a gerar |
| 9 | 0019 `atendimento-status` | `0019-atendimento-status-plan.md` | 0014, 0018 | M | a gerar |
| 10 | 0020 `notificacoes-basicas` | `0020-notificacoes-basicas-plan.md` | 0013, 0016, 0017, 0018, 0019 | G | a gerar |

0011, 0014 e 0020 têm mais de 11 requisitos Must; a divisão fica para o plano individual (fatias) ou para novo `refine-spec`.

### Marcos

| Marco | Após | Verificação |
| --- | --- | --- |
| M2.1 — agendamento sem conflito | 0011 + 0012 | criação via API com idempotência; teste de concorrência; horários corretos |
| M2.2 — agenda ao vivo | 0013 + 0014 | mudança feita na web aparece em outro cliente por SSE |
| M2.3 — cliente agenda no app | 0015 + 0016 | agendar, ver e cancelar (até 2 h antes) ponta a ponta |
| M2.4 — barbeiro atende | 0018 + 0019 | status Confirmado → Em atendimento → Concluído; evento de conclusão publicado |
| M2.5 — notificações | 0020 | lembrete 24 h e avisos na lista, ao vivo |

## 4. Gates da fase

`QA.md` §3: lint e formatação (commit); lint, tipos e build; E2E Playwright (merge). Comandos nascem na 0001 e são conhecidos nesta fase. E2E de API e web cobrem criação, conflito, cancelamento, reagendamento e status; app só com testes de componente e checklist manual (push só na Fase 4). Suítes unitária e de integração (conflito de agenda, RLS das tabelas novas) rodadas manualmente, mesmo fora do gate.

## 5. Decisões e ADRs a registrar

| Decisão | Onde nasce |
| --- | --- |
| Biblioteca de SSE no React Native e premissa de uma instância da API (escala) | 0013 (ADR) |
| Eventos de domínio gravados em tabela e processados por job (pg-boss) | 0011 (conforme ADR 0008/0012; ADR se houver contrato novo) |
| Restrição de exclusão da agenda (ADR 0009 já existe; registrar detalhes de índice) | 0011 |
| Padrão de auditoria de agendamentos | 0011 |
| Intervalo de início por serviço (extensão da 0006) | 0012 |
| Modelo de notificações e retenção (90 dias) | 0020 |

## 6. Perguntas bloqueantes abertas

Nenhuma bloqueante. Não bloqueantes: SSE com mais de uma instância e biblioteca de SSE no React Native (decidir no plano da 0013, com ADR); divisão de 0011, 0014 e 0020. Os provedores 0022 (Mercado Pago) e 0033 (push) **não** pertencem a esta fase. Nova pergunta bloqueante: parar tudo e perguntar.

## 7. Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| Agendamentos simultâneos | restrição de exclusão por profissional em transação + teste de concorrência |
| Cálculo de disponibilidade complexo (vários serviços, jornada, bloqueios, antecedência) | TDD no domínio; casos de borda listados no plano da 0012 |
| SSE no app e com várias instâncias | uma instância (premissa em ADR); validação final sempre no servidor |
| Fuso horário e horário de verão | tratar datas com fuso da barbearia; testes de borda |
| Especs grandes (0011, 0014, 0020) | fatias pequenas; dividir no plano |
| Dados pessoais em notificações e logs | texto fixo por tipo; barbeiro vê só o nome do cliente |
| Desalinhamento com a Fase 1 (ajustes pendentes) | fazer os ajustes aditivos no PR da spec que os exige |

## 8. Critério de saída

- [ ] Specs 0011–0020 com PR mesclado; planos individuais em `concluído`.
- [ ] CI verde com os 3 gates.
- [ ] Teste de concorrência prova que não há dois agendamentos no mesmo horário do profissional.
- [ ] Fluxos de cliente (app), barbeiro (app) e administrador (web) funcionam ponta a ponta, com atualização em tempo real.
- [ ] Notificações básicas e lembrete de 24 h funcionando; evento de conclusão disponível para a Fase 3.
- [ ] Checklist manual de `QA.md` §5 (web, app, API, isolamento entre barbearias) com evidência.

**Atualizar em `.docs/` ao fechar:** `BUSINESS.md` (regras de agenda e status), `DATA.md`, `API.md` (endpoints, SSE), `ARCHITECTURE.md` (eventos, SSE), `QA.md`, `TESTING.md`, `OBSERVABILITY.md` (jobs), `ROADMAP.md` (Fase 2 concluída), ajustes registrados nas specs da Fase 1.
