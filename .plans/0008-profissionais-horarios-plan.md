# Plano — Horários dos profissionais

- **Status:** implementado (aguarda PR e revisão)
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
> **Superado em parte** pela "Reconciliação com o Advisor" (2026-12-23): o modelo implementado (minutos inteiros, `jornada_intervalo`, `tipo` da ausência) e a saída com `inicioEm`/`fimEm` estão lá e em `DATA.md` §11 e `API.md`.

- `jornada_faixa`: `tenant_id`, `profissional_id`, `dia_semana` (0–6), `inicio`, `fim` (horário local `time`, minutos inteiros). Recorrente: **não** guarda instante UTC.
- `intervalo_recorrente`: `dia_semana`, `inicio`, `fim` (contido numa faixa da jornada do mesmo dia).
- `folga`: `data` (date local; dia inteiro). `ausencia`: `data_inicio`, `data_fim` (inclusivos), `motivo` (férias e ausência têm o mesmo efeito; diferem pelo motivo/tipo). `bloqueio`: `data`, `hora_inicio`, `hora_fim`, `motivo` opcional.
- Instantes concretos (criação/alteração) em UTC; regras de data/hora em horário local resolvido no fuso da barbearia (0002).
- Saída R6: `{ data, fuso, janelas: [{ inicio, fim }] }` em horário local com data (ISO sem deslocamento) — formato final no OpenAPI; premissa: horário local + fuso, não UTC, para evitar ambiguidade em DST.
- Motivo livre é texto do administrador (pode conter dado pessoal): não logar, não auditar o conteúdo. Retenção: regras passadas permanecem legíveis.

## Integrações
Contratos internos: `profissionais` (existência e escopo do profissional), barbearia (fuso, via contrato interno da 0002), guarda e auditoria da 0005. Função de domínio `calcularDisponibilidadeConfigurada(regras, data, fuso)` pura e reutilizável pela Fase 2. Sem retry; falhas são de validação ou banco (erro padrão).

## Decisões e premissas
> **Superado em parte** pela "Reconciliação com o Advisor" (2026-12-23): não há biblioteca de datas (só `Intl`); o horário de verão segue P10; o ADR é o 0030.

- Decisão (2026-12-22): folgas, férias e ausências são dia inteiro; bloqueio por horas; férias e ausência com mesmo efeito; exceções sobre horários agendados só avisam (0014 R15) — sem requisito aqui.
- Premissa (reversível): sem granularidade mínima; minutos inteiros. Premissa: um bloqueio/janela pode atravessar a faixa só dentro do mesmo dia (sem horários que cruzam meia-noite).
- Premissa: DST testado com fuso que o possui (ex.: `America/New_York`, `Europe/Lisbon` ou `America/Santiago`), pois `America/Sao_Paulo` não tem horário de verão desde 2019; hora inexistente é ignorada e hora repetida considera a janela local uma única vez (regra a fixar na fatia 3 com os testes). Impacto: precisão em fusos com DST; baixa relevância no Brasil.
- Premissa: biblioteca de datas com suporte IANA (candidata: `Temporal` ou `date-fns-tz`/`luxon`) — dependência relevante, justificar; nenhuma escolha gravada sem confirmação.
- ADR a escrever: representação de horários recorrentes (local + fuso) e contrato de disponibilidade configurada para a Fase 2 (ligado ao ADR 0009).

## Abordagem
> **Superado em parte** pela "Reconciliação com o Advisor" (2026-12-23): não há rota `/intervalos` (vão no `PATCH jornada/{diaSemana}`).

1. Escrever a função de domínio de disponibilidade com TDD (matriz jornada × intervalo × folga × férias × bloqueio × fuso).
2. Modelar tabelas, migrations e RLS.
3. Casos de uso de CRUD de cada regra com validações (sobreposição, contenção, período invertido).
4. Endpoints `/v1/profissionais/{id}/jornada`, `.../intervalos`, `.../folgas`, `.../ausencias`, `.../bloqueios`, `.../disponibilidade-configurada`; guarda de papéis.
5. Telas web (jornada, intervalos, exceções, semana).
6. Testes de integração e E2E; atualizar `DATA.md`, `API.md`.

## Reconciliação com o Advisor (2026-12-23)
Sem pendência bloqueante. **Prevalece** sobre as demais seções (inclusive rotas, caminhos, "down" e fatias antigas).

### Premissas não confirmadas (citar no PR)
- P1 jornada **não é versionada**: alterar um dia substitui o anterior, e data passada usa a jornada atual; exceções passadas seguem listáveis e nada expira.
- P2 remover exceção é DELETE físico, com confirmação. P3 ausência tem `tipo` (`ferias`|`ausencia`); `motivo` obrigatório em `ausencia`, opcional em `ferias`.
- P4 `motivo` 1 a 200, só o administrador lê, nunca em log/erro/disponibilidade; web orienta "Não informe dados de saúde".
- P5 minutos inteiros; `fim` aceita 24:00; nada cruza meia-noite. P6 faixas adjacentes permitidas; intervalo cabe na união das contíguas e não sobrepõe outro intervalo.
- P7 bloqueios e ausências podem se sobrepor, ficar fora da jornada e no passado; folga repetida 409. P8 sem auditoria. P9 admin configura também inativo; demais: inativo 404.
- P10 horário de verão: hora local vira o primeiro instante em que o relógio local é >= ela (inexistente avança; repetida usa a primeira; janela vazia some). P11 tetos: 10 faixas e 10 intervalos por dia; datas 2000-01-01 a 2100-12-31.

### Ajustes
- Sem `PUT` (CORS) e sem rota `/intervalos`: faixas e intervalos do dia vão juntos no `PATCH jornada/{diaSemana}`. Web em `app/(area)/area/profissionais/[id]/horarios/`; testes ao lado do código; E2E `e2e/{api,web}/profissionais-horarios.spec.ts`. Nada novo exportado por `profissionais/index.ts`. Sem biblioteca de datas (só `Intl`). Reversão em `REVERSAO.md`.

### Modelo (migration `0011_tabelas_horarios`, journal idx 11, `when` > 1798033504627)
Todas: `id, tenant_id, profissional_id, criado_em`; FK composta `(tenant_id, profissional_id)` para `profissional`; índice tenant; REVOKE ALL PUBLIC; `habilitar_isolamento_por_barbearia`. Minutos em `integer`; `date` com `mode:'string'`; sem tabelas em `TABELAS_SEM_TENANT`; sem restrição de exclusão.
- `jornada_faixa` e `jornada_intervalo`: `dia_semana` 0 (domingo)-6, `inicio_minuto`, `fim_minuto`; CHECK 0 <= inicio < fim <= 1440; índice (tenant, profissional, dia); sem UPDATE.
- `folga(data, atualizado_em)`: unique `folga_data_unique (tenant_id, profissional_id, data)`; UPDATE só (data, atualizado_em).
- `ausencia(tipo, data_inicio, data_fim, motivo null, atualizado_em)`: CHECK tipo, inicio <= fim, ferias ou motivo; índice (tenant, profissional, data_fim); UPDATE só editáveis.
- `bloqueio(data, inicio_minuto, fim_minuto, motivo null, atualizado_em)`: CHECK minutos; índice (tenant, profissional, data); UPDATE só editáveis.

### Fuso, domínio, concorrência
- Núcleo: porta `FusoDaBarbearia` + `ConsultarFusoDaBarbearia.executar(tx, barbeariaId)` exportado por `BarbeariaModule` (porta separada de `LeituraBarbearia`); nunca segunda conexão dentro de `comBarbearia`. `src/shared/fuso.ts` puro: `primeiroInstante(data, minuto, fuso)` e `dataLocal(instante, fuso)`; "hoje" do `Relogio` + fuso.
- `profissionais/domain/horarios/`: `calcularDisponibilidadeConfigurada(regras, data, fuso)`: folga/ausência zera; senão une faixas contíguas, subtrai intervalos e bloqueios, converte em instantes; intervalos `[início, fim)`; validação devolve todos os erros.
- Toda escrita trava o profissional (`RepositorioProfissional.travar`) antes de validar; PATCH valida o estado resultante; jornada apaga e insere o dia na mesma transação (sem mudança, não grava); `23505` da folga lança erro de domínio. ADR deve registrar que a 0011 trava o profissional.

### API (`/v1/profissionais/{id}/…`, `HorariosController`, `no-store`)
- `GET jornada` (admin): `{dias:[{diaSemana, faixas:[{inicio,fim}], intervalos:[]}]}`, sempre 7. `PATCH jornada/{diaSemana} {faixas?, intervalos?}` (admin), substitui a lista enviada, `[]` limpa.
- `GET folgas|ausencias|bloqueios` (admin), paginado, `periodo`=`atuais` (padrão, fim >= hoje, crescente)|`passados`|`todos` (decrescentes). `POST` (201 com o objeto), `PATCH`/`DELETE` `…/{regraId}` (200/204), admin.
- `GET disponibilidade-configurada?data=&dias=` (três papéis): `{fuso, dias:[{data, janelas:[{inicio,fim,inicioEm,fimEm}]}]}`; `inicio/fim` HH:MM local, `*Em` ISO UTC; `data` padrão hoje; `dias` 1 a 7; sem motivo nem causa.
- Erros: 400 por campo (`faixas, intervalos, data, dataInicio, dataFim, inicio, fim, tipo, motivo, periodo, dias`; PATCH sem campo; dia fora de 0-6); 403; 404 único (profissional/regra inexistente, alheio, de outro profissional); 409 em `data`.

### Web
Link "Horários" na lista e na edição; guarda, carga, paginação e aviso de saída existentes; um cartão por dia com salvar próprio, `input type="time"`; `00:00` no fim vira `24:00`; três seções de exceções (folgas, férias/ausências, bloqueios) com criar, editar na linha (PATCH só do que mudou) e remover confirmado, e filtro de período; visão da semana (primeira carga sem `data`, navega de 7 em 7, mostra o fuso, recarrega após gravar); vazio "Sem horário configurado"; datas formatadas sem fuso do navegador.

### Documentos
ADR 0030 (`proposto`); API, DATA §11, DESIGN §9, COMPLIANCE §3.2, SECURITY, AGENTS, REVERSAO.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Migration 0011, fuso, GET/PATCH jornada (faixas), disponibilidade | R1, R6, R8, R9 | Unit.; catálogo, grants, FK, A×B; app; E2E API | concluída (527 + 30 unit, 334 integração, 137 E2E) |
| 2 | Intervalos no PATCH do dia | R2 | Fora da jornada, sobreposto, contíguas; PATCH simultâneos | concluída (527 + 30 unit, 334 integração, 137 E2E) |
| 3 | Folgas, ausências, bloqueios: criar, listar, combinar | R3-R6 | Matriz; folga em 2027-01-10 (domingo) com jornada de domingo; 409; 403 | concluída (527 + 30 unit, 334 integração, 137 E2E) |
| 4 | Fuso e horário de verão | R11 | America/New_York, America/Santiago, America/Sao_Paulo; "hoje" perto da meia-noite UTC | concluída (527 + 30 unit, 334 integração, 137 E2E) |
| 5 | Editar/remover exceções; periodo | R7 | Removida ignorada; PATCH parcial; alheia 404 | concluída (527 + 30 unit, 334 integração, 137 E2E) |
| 6 | Web | R10 | E2E web, inclusive navegador em outro fuso | concluída (527 + 34 unit, 334 integração, 150 E2E) |
| 7 | ADR 0030, documentos, REVERSAO, revisão | todos | Suíte completa | concluída (ADR 0030 `proposto`, documentos; reversão da 0011 exercitada) |

## Arquivos previstos
> **Superado em parte** pela "Reconciliação com o Advisor" (2026-12-23): a web fica em `apps/web/app/(area)/area/profissionais/[id]/horarios/` e `apps/web/componentes/`; os testes ficam ao lado do código e em `e2e/{api,web}/profissionais-horarios.spec.ts`.

- `apps/api/src/modules/profissionais/{domain,application,infrastructure,presentation}/horarios/` — domínio puro em `domain`
- `apps/api/drizzle/*`; `apps/web/app/(admin)/profissionais/[id]/horarios/`; `packages/cliente-api` regenerado
- `apps/api/test/horarios/*`, `e2e/horarios.*`; `.docs/DATA.md`, `.docs/API.md`, `.adrs/*`

## Testes
- Unitário (TDD, sem banco): função de disponibilidade e validações.
- Integração: RLS, papéis, fuso vindo da barbearia, CRUD e recálculo.
- E2E (Playwright, API e web): configurar jornada, bloqueio, semana.
- Manual: conferir visualmente a semana; mudar o fuso da barbearia em ambiente de teste e reconferir.

## Riscos e rollback
> **Superado em parte** pela "Reconciliação com o Advisor" (2026-12-23): não há biblioteca de datas nem migration `down`; a reversão é manual, em `apps/api/drizzle/REVERSAO.md`.

- Risco: erros de fuso/DST → domínio puro e testes de transição. Risco: modelo difícil de evoluir para a Fase 2 → contrato isolado em função reutilizável.
- Risco: dependência de biblioteca de datas → justificar no plano de implementação.
- Reverter: migrations com `down`; função de domínio independente; nenhum agendamento depende dela ainda.

## Critério de pronto
Siglas: **U** unitário, **A** `horarios.app.spec.ts`, **I** `horarios.integration.spec.ts`, **E** `e2e/{api,web}/profissionais-horarios.spec.ts`.

- [x] Critérios de aceite R1–R11 e os 6 da spec verificados com evidência:
  - R1: U `jornada.spec.ts`; A (400 por campo). R2: U `jornada.spec.ts`; I (intervalos).
  - R3: U `disponibilidade.spec.ts`; I (2027-01-10); E web (folga). R4: U; I (ausência em volta da janela); E web. R5: U; E API e web (bloqueio).
  - R6: U (combinação); A; E API. R7: I (remover e `PATCH`; `periodo`); E web (editar, remover, filtro).
  - R8: A (401, 403, 200 por papel). R9: I (catálogo, A×B, FK); E API (A×B). R10: E web. R11: U `fuso.spec.ts` e `disponibilidade.spec.ts`; I (New York, Santiago).
  - Spec §6: 09–18 com intervalo (U); folga, bloqueio no meio e férias (U, I); duas barbearias (I, E API); E2E de jornada, bloqueio e disponibilidade (E).
- [x] Gates 2 e 3 de `QA.md` passando; isolamento na suíte (527 + 34 unitários e de app, 334 de integração, 150 E2E). O gate 1 roda no commit, ainda não feito; o CI só roda com o PR.
- [x] `DATA.md` e `API.md` atualizados; ADR 0030 escrito (`proposto`; falta o aceite do responsável).
- [x] Sem dados pessoais em logs (A: motivo não vai para log, erro nem disponibilidade).
- [ ] Conferência manual da semana na tela (não registrada).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Confirmar P1 a P11 (em especial P1: jornada não versionada) | histórico de horários | Não (registrar no PR) | Bruno Lucildo |
