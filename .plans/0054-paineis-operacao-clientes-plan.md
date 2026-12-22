# Plano — Painéis de operação e de clientes

- **Status:** rascunho
- **Slug:** paineis-operacao-clientes
- **Spec:** `.specs/0054-paineis-operacao-clientes.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0054-paineis-operacao-clientes
- **Depende de (planos):** `.plans/0044-unidades-agendamento-plan.md` (unidade do agendamento, R11) e `.plans/0043-unidades-cadastro-plan.md` (histórico de unidade do profissional, R4); planos das specs 0014 (agenda e jornada/bloqueios), 0019 (status), 0023 (histórico de estados da assinatura, R10) e 0028 (dashboard).
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante em aberto (definições novo/recorrente disjuntas decididas em 2026-12-22; demais definições são premissas não bloqueantes).

## Contexto
Estes painéis respondem onde a agenda perde dinheiro e quem está sumindo. Os dados já existem (agenda, status, assinaturas): a spec só consulta e agrega, com definições fixas (ocupação, ocioso, novo, recorrente, inativo, retenção). Usuário: administrador. Estado atual: nada implementado.

## Objetivo
Painel de operação (ocupação, horários ociosos, cancelamentos e ausências por profissional, por período e unidade) e painel de clientes (novos, recorrentes, inativos e retenção de assinantes) em que cada indicador coincide com a lista que o compõe.

## Não-objetivos
- Resultado financeiro (0052); séries e comparativos (0053); indicadores do dashboard (0028).
- Campanhas de reativação, mensagens a inativos, previsão de demanda, exportação.
- Filtro de unidade no painel de clientes (é da barbearia).

## Usuários e permissões
Somente administrador (403 para os demais). RLS por barbearia (ADR 0004). Listas nominais (inativos) mostram nome e data do último atendimento, sem CPF nem contatos; clientes anonimizados não entram nas listas nominais; nada de PII em agregados nem em log.

## Fluxos e estados
- **Feliz:** escolher período (e unidade, só na operação) → ler ocupação e lacunas → abrir a lista de inativos ou de agendamentos Cliente ausente.
- **Vazio:** período sem dados mostra zeros e as definições. **Carregando:** esqueleto por bloco. **Erro:** período inválido (422), 403, falha de rede com nova tentativa; blocos independentes; consultas idempotentes.
- **Retenção sem Ativas no início:** "não se aplica".

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O painel de operação mostra a ocupação da agenda por profissional e total, no período e na unidade escolhidos | Must | Given 4 h agendadas em 8 h disponíveis, When consulta, Then a ocupação é 50% |
| R2 | A jornada disponível desconta folgas, férias, ausências e bloqueios; agendamentos Cancelados não contam como ocupados | Must | Given um bloqueio de 2 h, When consulta, Then o disponível diminui em 2 h |
| R3 | Os horários ociosos são listados por dia e profissional, com o total de horas vazias | Must | Given um dia com lacunas, When abre, Then vê os intervalos vazios |
| R4 | Cancelamentos e ausências (Cliente ausente) são contados por profissional e por dia da semana, com a taxa sobre os agendamentos do período | Must | Given 2 ausências em 20 agendamentos, When consulta, Then a taxa de ausências é 10% |
| R5 | O painel de clientes mostra novos, recorrentes e inativos no período, com os critérios exibidos na tela; novos e recorrentes são grupos disjuntos: **novo** é o cliente cujo primeiro atendimento Concluído ocorre no período; **recorrente** é o que já tinha Concluído antes do período e voltou (tem Concluído) no período; **inativo** segue a definição do contexto | Must | Given um cliente com primeiro Concluído no período, When consulta, Then conta como novo e não como recorrente, mesmo com dois Concluídos no período; Given um cliente com Concluído antes do período e outro dentro dele, Then conta como recorrente e não como novo; Given um cliente com Concluído só antes do período e nenhum dentro, Then não é novo nem recorrente; Given os dois grupos, When soma, Then nenhum cliente aparece em ambos |
| R6 | A lista de clientes inativos mostra nome e último atendimento, sem CPF nem contatos, e permite abrir o detalhe do cliente | Must | Given um inativo, When abre a lista, Then vê nome e data, sem CPF |
| R7 | A retenção de assinantes mostra assinaturas mantidas, canceladas e suspensas no período (entre as Ativas no início) e a taxa de retenção | Must | Given 10 Ativas no início e 9 delas ainda Ativas no fim (1 cancelada), When consulta, Then a retenção é 90% e há 1 cancelada; Given nenhuma Ativa no início, Then a taxa é "não se aplica" |
| R8 | Cada indicador permite abrir a lista que o compõe com o mesmo filtro | Should | Given o indicador de ausências, When clica, Then abre os agendamentos Cliente ausente do período |
| R9 | Somente administradores acessam; dados isolados por barbearia com RLS; unidade respeitada quando escolhida no painel de operação | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R10 | Estados vazio, carregando e erro; rótulos explicam cada definição; acessibilidade AA | Should | Given período sem dados, When abre, Then vê zeros e as definições |

## Contratos de dados
- Sem tabela nova obrigatória (só consulta e agregação); constante de sistema `DIAS_INATIVIDADE = 60`.
- **Ocupação** (domínio puro): minutos de agendamentos não cancelados (duração e tempo adicional do momento da criação) **dentro** da jornada disponível ÷ minutos da jornada disponível (menos folgas, férias, ausências e bloqueios); unidade do profissional vale por dia (histórico 0043 R4); nunca passa de 100%.
- **Ocioso:** jornada disponível sem agendamento, por dia e profissional (intervalos).
- **Novo / recorrente / inativo / retenção:** conforme a spec (disjuntos; inativo = sem Concluído há mais de 60 dias até o fim do período ou hoje, com Concluído anterior; retenção = Ativas no início ainda Ativas no fim, pelo histórico de estados 0023 R10).
- Índices a avaliar: agendamentos por `(tenant_id, profissional_id, inicio)` e por `(tenant_id, cliente_id, status, concluido_em)`; volumes A DEFINIR (`DATA.md`).

## Integrações
- Contratos públicos de leitura: `agendamentos` (agenda, status, duração), `profissionais` (jornada, folgas, bloqueios, unidade por dia), `clientes` (nome, anonimização) e `assinaturas` (histórico de estados). Nenhum módulo importa camada interna de outro (ADR 0003).
- Sem job nem serviço externo.

## Decisões e premissas
- Decisão (spec, 2026-12-22): novo e recorrente disjuntos; escopo de indicadores.
- Premissa (spec): inativo = 60 dias (constante); ocupação pela jornada configurada, não a efetivamente trabalhada; retenção compara início e fim do período; minutos fora da jornada não entram na ocupação.
- Premissa: cálculo de jornada disponível expandido em memória por dia (domínio puro, testável) a partir de dados lidos por contrato; se o desempenho pedir, mover para SQL. Reversível.
- Premissa: operação em `agendamentos` (`paineis`) e clientes/retenção em `clientes` (`paineis`) lendo `assinaturas` por contrato; a divisão fica reversível (alternativa: tudo em `financeiro`, descartada por não ser financeiro).
- ADR a escrever: nenhum obrigatório; registrar a definição dos indicadores em `BUSINESS.md` na mesma mudança. Só criar ADR se for adotada leitura materializada.

## Abordagem
1. Domínio (TDD): cálculo de jornada disponível líquida, ocupação, intervalos ociosos, taxas e classificação de cliente (novo, recorrente, inativo) e retenção.
2. Consultas de leitura por contrato público, com período em fuso da barbearia e unidade por dia.
3. Casos de uso `ObterPainelOperacao` e `ObterPainelClientes`; controllers `GET /v1/paineis/operacao` e `/v1/paineis/clientes` (e listas de origem com o mesmo filtro).
4. Listas de origem: agendamentos Cliente ausente/cancelados, horários ociosos, clientes inativos (nome e último atendimento).
5. Telas web com definições nos rótulos; `API.md` e `BUSINESS.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: ocupação por profissional e total (jornada simples) | R1, R9 | Unitário: 4 h em 8 h → 50%; nunca > 100%. Integração (PostgreSQL real): consulta por unidade; barbeiro 403; RLS. E2E API | pendente |
| 2 | Jornada líquida e horários ociosos | R2, R3 | Unitário: bloqueio de 2 h reduz o disponível em 2 h; Cancelado não ocupa; minutos fora da jornada ignorados. Integração: lista de intervalos vazios por dia e profissional com total de horas; transferência de profissional muda a unidade por dia | pendente |
| 3 | Cancelamentos e ausências | R4, R8 | Integração: 2 ausências em 20 → 10%; contagem por profissional e dia da semana; lista de origem com o mesmo filtro | pendente |
| 4 | Clientes novos, recorrentes e inativos | R5, R6 | Unitário: primeiro Concluído no período → só novo (mesmo com dois no período); Concluído antes e dentro → recorrente; só antes → nenhum; disjuntos. Integração: lista de inativos só com nome e data, sem CPF; anonimizado fora da lista | pendente |
| 5 | Retenção de assinantes | R7 | Integração: 10 Ativas no início e 9 no fim → 90% e 1 cancelada; sem Ativas no início → "não se aplica"; assinatura nova no período fora do cálculo | pendente |
| 6 | Telas web com definições, vazios e blocos independentes | R10, R8 | E2E Playwright (web): período sem dados (zeros e definições); indicadores batem com as listas; abrir lista de inativos e detalhe do cliente; falha de um bloco; AA, teclado; console limpo | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{domain,application,infrastructure,presentation}/paineis/*` — operação.
- `apps/api/src/modules/clientes/{domain,application,infrastructure,presentation}/paineis/*` — clientes e retenção (contrato de `assinaturas`).
- Contratos públicos de leitura nos módulos consultados; migration opcional de índices.
- `apps/web/**` — telas; `.docs/API.md`, `.docs/BUSINESS.md`.

## Testes
- Unitário: jornada, ocupação, intervalos, classificação de clientes, retenção.
- Integração (PostgreSQL real): fuso e período, unidade por dia, anonimização, RLS, volume razoável de dados.
- E2E (Playwright, web e API): painéis e listas.
- Manual: checklist web de `QA.md` §5. Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: desempenho do cálculo de jornada em períodos longos. Mitigação: limitar o período máximo (a definir no plano de implementação), índices e medição.
- Risco: indicador divergir da lista. Mitigação: mesma função de filtro para número e lista, com teste.
- Risco: vazar PII em listas. Mitigação: DTO restrito e teste de resposta.
- Rollback: somente leitura, sem tabelas novas obrigatórias; remover rotas e telas.

## Critério de pronto
- [ ] Todos os Must (R1 a R7, R9) com teste verde; R8 e R10 verificados.
- [ ] Cada indicador coincide com a lista que o compõe (teste).
- [ ] Teste de isolamento entre tenants e de ausência de PII nas listas passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] `API.md` e `BUSINESS.md` atualizados; checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Período máximo consultável nos painéis (limite de desempenho) | R1 a R7 | Não | Bruno Lucildo |
| Divisão do código entre `agendamentos` e `clientes` (submódulos `paineis`) | estrutura | Não | Bruno Lucildo |
