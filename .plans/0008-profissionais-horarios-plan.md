# Plano — Horários dos profissionais

- **Status:** rascunho
- **Slug:** profissionais-horarios
- **Spec:** `.specs/0008-profissionais-horarios.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0008-profissionais-horarios
- **Depende de (planos):** 0007-profissionais-cadastro-plan (e 0002 para o fuso da barbearia)
- **Bloqueios herdados da spec:** nenhum bloqueante; granularidade mínima de horário segue como premissa (minutos inteiros) até a Fase 2.

## Contexto
Jornada e exceções definem quando um profissional pode receber agendamentos (`BUSINESS.md` §6.1). A Fase 2 combina a disponibilidade configurada com agendamentos e a restrição de exclusão (ADR 0009). Horários são interpretados no fuso IANA da barbearia.

## Objetivo
Configurar jornada semanal, intervalos, folgas, férias/ausências e bloqueios; calcular a disponibilidade configurada de um profissional num dia por função de domínio pura e expô-la por endpoint; telas web para configurar e conferir.

## Não-objetivos
Agendamentos e restrição de exclusão (Fase 2); janelas "para o cliente" com duração do serviço; horário da barbearia como limite global; autoatendimento do barbeiro; aviso de agendamentos afetados por exceção (0014 R15, que estende os endpoints daqui).

## Usuários e permissões
Administrador configura; qualquer vínculo ativo consulta a disponibilidade configurada; cliente/barbeiro que tentam criar → 403. `X-Barbearia`, `tenant_id` e RLS.

## Fluxos e estados
- Feliz: configurar jornada → intervalo → folga/férias/bloqueio → conferir a semana.
- Vazio: "Sem horário configurado"; listas vazias com ação. Carregando: estado na visão semanal e nas listas.
- Erro: sobreposição, intervalo fora da jornada, período invertido, falha de rede. Cancelamento: descartar edição; remover regra com confirmação. Cada regra é salva isoladamente.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Configurar jornada semanal com uma ou mais faixas por dia, sem sobreposição | Must | Given faixas 09:00–12:00 e 11:00–14:00 no mesmo dia, When salva, Then é recusado por sobreposição; Given uma faixa com início igual ou posterior ao fim, Then é recusada |
| R2 | Configurar intervalos recorrentes contidos na jornada | Must | Given um intervalo fora da jornada, When salva, Then é recusado |
| R3 | Cadastrar folgas em datas específicas | Must | Given uma folga em 2027-01-10, When calcula a disponibilidade desse dia, Then não há janelas |
| R4 | Cadastrar férias e ausências por período (início e fim), com motivo | Must | Given férias de 10 a 20 do mês, When calcula qualquer dia do período, Then não há janelas; fora do período, a jornada volta |
| R5 | Cadastrar bloqueios manuais de data, hora inicial e hora final, com motivo opcional | Must | Given um bloqueio de 14:00–15:00, When calcula o dia, Then a janela é removida da disponibilidade |
| R6 | O endpoint de disponibilidade configurada devolve, para um profissional e uma data, as janelas livres no fuso da barbearia | Must | Given jornada, intervalo, bloqueio e folga, When consulta, Then a resposta é o resultado correto da combinação |
| R7 | Editar ou remover uma regra recalcula a disponibilidade; regras passadas permanecem legíveis para consulta | Must | Given uma regra removida, When consulta uma data futura, Then a disponibilidade a ignora |
| R8 | Só o administrador configura; qualquer vínculo ativo consulta a disponibilidade configurada | Must | Given um cliente, When tenta criar um bloqueio, Then 403; When consulta a disponibilidade, Then 200 |
| R9 | Dados isolados por barbearia com RLS | Must | Given profissionais em A e B, When A consulta, Then não acessa horários de B |
| R10 | Telas web: configuração da jornada e dos intervalos, lista e cadastro de folgas, férias e bloqueios, e visão da disponibilidade configurada da semana | Should | Given um profissional sem jornada, When abre a tela, Then é orientado a configurar |
| R11 | Os horários são interpretados no fuso IANA da barbearia, inclusive em fusos com horário de verão | Must | Given um fuso com horário de verão, When consulta uma data de transição, Then as janelas respeitam o horário local |

## Contratos de dados
- `jornada_faixa`: `tenant_id`, `profissional_id`, `dia_semana` (0–6), `inicio`, `fim` (horário local `time`, minutos inteiros). Recorrente: **não** guarda instante UTC.
- `intervalo_recorrente`: `dia_semana`, `inicio`, `fim` (contido numa faixa da jornada do mesmo dia).
- `folga`: `data` (date local; dia inteiro). `ausencia`: `data_inicio`, `data_fim` (inclusivos), `motivo` (férias e ausência têm o mesmo efeito; diferem pelo motivo/tipo). `bloqueio`: `data`, `hora_inicio`, `hora_fim`, `motivo` opcional.
- Instantes concretos (criação/alteração) em UTC; regras de data/hora em horário local resolvido no fuso da barbearia (0002).
- Saída R6: `{ data, fuso, janelas: [{ inicio, fim }] }` em horário local com data (ISO sem deslocamento) — formato final no OpenAPI; premissa: horário local + fuso, não UTC, para evitar ambiguidade em DST.
- Motivo livre é texto do administrador (pode conter dado pessoal): não logar, não auditar o conteúdo. Retenção: regras passadas permanecem legíveis.

## Integrações
Contratos internos: `profissionais` (existência e escopo do profissional), barbearia (fuso, via contrato interno da 0002), guarda e auditoria da 0005. Função de domínio `calcularDisponibilidadeConfigurada(regras, data, fuso)` pura e reutilizável pela Fase 2. Sem retry; falhas são de validação ou banco (erro padrão).

## Decisões e premissas
- Decisão (2026-12-22): folgas, férias e ausências são dia inteiro; bloqueio por horas; férias e ausência com mesmo efeito; exceções sobre horários agendados só avisam (0014 R15) — sem requisito aqui.
- Premissa (reversível): sem granularidade mínima; minutos inteiros. Premissa: um bloqueio/janela pode atravessar a faixa só dentro do mesmo dia (sem horários que cruzam meia-noite).
- Premissa: DST testado com fuso que o possui (ex.: `America/New_York`, `Europe/Lisbon` ou `America/Santiago`), pois `America/Sao_Paulo` não tem horário de verão desde 2019; hora inexistente é ignorada e hora repetida considera a janela local uma única vez (regra a fixar na fatia 3 com os testes). Impacto: precisão em fusos com DST; baixa relevância no Brasil.
- Premissa: biblioteca de datas com suporte IANA (candidata: `Temporal` ou `date-fns-tz`/`luxon`) — dependência relevante, justificar; nenhuma escolha gravada sem confirmação.
- ADR a escrever: representação de horários recorrentes (local + fuso) e contrato de disponibilidade configurada para a Fase 2 (ligado ao ADR 0009).

## Abordagem
1. Escrever a função de domínio de disponibilidade com TDD (matriz jornada × intervalo × folga × férias × bloqueio × fuso).
2. Modelar tabelas, migrations e RLS.
3. Casos de uso de CRUD de cada regra com validações (sobreposição, contenção, período invertido).
4. Endpoints `/v1/profissionais/{id}/jornada`, `.../intervalos`, `.../folgas`, `.../ausencias`, `.../bloqueios`, `.../disponibilidade-configurada`; guarda de papéis.
5. Telas web (jornada, intervalos, exceções, semana).
6. Testes de integração e E2E; atualizar `DATA.md`, `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: jornada de um dia (CRUD mínimo) + disponibilidade devolvendo a faixa, com RLS e guarda | R1 (parcial), R6, R8, R9 | Unitário da função pura; integração: configurar e consultar; E2E API: admin configura, cliente consulta, cliente cria → 403; isolamento A×B | pendente |
| 2 | Validação da jornada (sobreposição, faixa invertida) e intervalos dentro da jornada | R1, R2 | Unitário (TDD) e integração: casos 09–12/11–14 e intervalo fora | pendente |
| 3 | Combinação completa com folgas, férias/ausências, bloqueios e divisão de janelas | R3, R4, R5, R6 | Unitário: matriz de combinações dos critérios (09–18 menos 12–13; bloqueio no meio divide; folga e férias zeram) | pendente |
| 4 | Fuso IANA e horário de verão | R11 | Unitário: datas de transição em fuso com DST; integração: fuso da barbearia lido do núcleo | pendente |
| 5 | Edição e remoção com recálculo; passadas legíveis | R7 | Integração: regra removida ignorada em data futura; regra passada consultável | pendente |
| 6 | Telas web: jornada, exceções e visão semanal | R10 | E2E Playwright web: configurar jornada, criar bloqueio, conferir semana; vazio orienta configurar | pendente |
| 7 | Documentação e ADR | — | Revisão de `API.md`/`DATA.md` e do ADR | pendente |

## Arquivos previstos
- `apps/api/src/modules/profissionais/{domain,application,infrastructure,presentation}/horarios/` — domínio puro em `domain`
- `apps/api/drizzle/*`; `apps/web/app/(admin)/profissionais/[id]/horarios/`; `packages/cliente-api` regenerado
- `apps/api/test/horarios/*`, `e2e/horarios.*`; `.docs/DATA.md`, `.docs/API.md`, `.adrs/*`

## Testes
- Unitário (TDD, sem banco): função de disponibilidade e validações.
- Integração: RLS, papéis, fuso vindo da barbearia, CRUD e recálculo.
- E2E (Playwright, API e web): configurar jornada, bloqueio, semana.
- Manual: conferir visualmente a semana; mudar o fuso da barbearia em ambiente de teste e reconferir.

## Riscos e rollback
- Risco: erros de fuso/DST → domínio puro e testes de transição. Risco: modelo difícil de evoluir para a Fase 2 → contrato isolado em função reutilizável.
- Risco: dependência de biblioteca de datas → justificar no plano de implementação.
- Reverter: migrations com `down`; função de domínio independente; nenhum agendamento depende dela ainda.

## Critério de pronto
- [ ] Critérios de aceite R1–R11 e os 6 da spec verificados com evidência.
- [ ] Gates 1–3 de `QA.md` passando; isolamento na suíte.
- [ ] `DATA.md` e `API.md` atualizados; ADR de horários escrito (proposto; aceito pelo responsável).
- [ ] Sem dados pessoais em logs (motivos não logados).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Sim até a 0001 concluir | Bruno Lucildo |
| Granularidade mínima de horário | agenda (Fase 2) | Não (minutos inteiros) | Bruno Lucildo |
| Biblioteca de datas/fuso | dependência | Não (justificar) | Bruno Lucildo |
| Horário da barbearia como limite global da jornada | modelo | Não (fora do escopo) | Bruno Lucildo |
