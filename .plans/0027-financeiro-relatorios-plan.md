# Plano — Financeiro: relatórios

- **Status:** rascunho
- **Slug:** financeiro-relatorios
- **Spec:** `.specs/0027-financeiro-relatorios.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0027-financeiro-relatorios
- **Depende de (planos):** `0019-atendimento-status`, `0023-assinaturas-gestao`, `0026-financeiro-recebimentos`
- **Bloqueios herdados da spec:** nenhum direto; herda indiretamente a pergunta bloqueante da 0022 (Mercado Pago): os relatórios leem cobranças Pagas geradas pelo adaptador falso, registro manual ou dados semeados.

## Contexto
Os relatórios reúnem o que o sistema conhece: mensalidades (cobranças Pagas) e atendimentos Concluídos com o preço do momento da criação. O sistema **não conhece** pagamento de serviço avulso: "receita por serviço" e "por profissional" são **valor dos atendimentos concluídos**, não dinheiro recebido, e a tela precisa dizer isso. Os links levam às listagens da 0026 e à agenda.

## Objetivo
O administrador consulta, por período (mês ou intervalo), faturamento, receita por plano, serviço e profissional, MRR, assinaturas ativas e canceladas, inadimplência e pendentes, com comparação ao período anterior e atalhos para o detalhe.

## Não-objetivos
Consulta e operação de cobranças (0026), dashboard (0028), comissão (0029, 0030), exportação em arquivo, série histórica do MRR, despesas, caixa e lucro.

## Usuários e permissões
Somente administrador (barbeiro e cliente: 403). Leitura sem efeito colateral; RLS por `tenant_id`; sem dados pessoais nos agregados.

## Fluxos e estados
- Feliz: abrir relatórios → escolher período → ler totais → abrir o detalhe de um total.
- Vazio: zeros com a explicação. Carregando: esqueletos por bloco, cada relatório independente. Erro: período inválido (422), 403, rede com "Tentar novamente"; um bloco pode falhar sem derrubar os demais.
- Retry: consultas idempotentes.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O faturamento mensal soma as cobranças Pagas (pelo gateway ou registradas manualmente) cuja confirmação ocorreu no mês (fuso da barbearia) | Must | Given pagamentos em dois meses, When consulta um mês, Then soma só os daquele mês |
| R2 | A receita por plano agrupa as cobranças Pagas do período por plano contratado | Must | Given dois planos, When consulta, Then cada plano mostra o seu total e a soma fecha com o faturamento |
| R3 | A receita por serviço soma o preço dos itens dos atendimentos Concluídos no período (data do atendimento, no fuso da barbearia), agrupados por serviço, identificada como "valor dos atendimentos" | Must | Given dois atendimentos concluídos, When consulta, Then os totais usam o preço guardado no agendamento |
| R4 | A receita por profissional soma o valor dos atendimentos Concluídos por profissional no período | Must | Given dois profissionais, When consulta, Then cada um mostra o seu total |
| R5 | O MRR é a soma do valor mensal contratado das assinaturas Ativas na data da consulta (sem série histórica) | Must | Given três assinaturas Ativas e uma Suspensa, When consulta, Then soma só as Ativas |
| R6 | Mostra assinaturas Ativas e Canceladas no período (novas, canceladas e saldo); "cancelada" conta na data em que a assinatura passou a Cancelada (o fim do ciclo, no cancelamento do cliente) | Must | Given um cancelamento no mês, When consulta, Then aparece nas canceladas |
| R7 | Mostra inadimplência (quantidade de clientes e valor vencido) e valores pendentes (cobranças a vencer) | Must | Given cobranças Vencidas e Pendentes, When consulta, Then os totais separam as duas |
| R8 | Cada total permite abrir a listagem que o compõe (0026 ou agenda) com o mesmo filtro | Should | Given o total de vencidas, When clica, Then abre a lista de cobranças vencidas do período |
| R9 | Seleção de período com comparação ao período anterior (variação em valor e em percentual) para os totais que têm base histórica (faturamento, receitas, novas e canceladas); MRR, inadimplência e pendentes valem só na data da consulta e não têm comparação | Should | Given dois meses, When compara, Then mostra a variação do faturamento; Given o MRR, Then não mostra comparação |
| R10 | Somente administradores acessam; dados isolados por barbearia; sem dados pessoais nos agregados | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R11 | Estados vazio, carregando e erro; textos explicam a origem de cada número | Should | Given período sem dados, When consulta, Then vê o estado vazio com a explicação |

## Contratos de dados
- Só leitura; nenhuma tabela de negócio nova. Fontes (por contrato público, sem importar camadas internas): cobranças Pagas com `pago_em` e plano (0022/0023), itens de agendamento Concluído com `preco_centavos` do momento da criação (0011/0019), assinaturas e histórico de estados (0023), inadimplentes (consulta compartilhada com a 0026/0025).
- Respostas: arrays por período/agrupamento com `valor_centavos`, quantidades e `variacao_centavos`/`variacao_percentual` (nulo quando não se aplica). Sem nome de pessoa; barbeiro aparece como profissional (id e nome do profissional, que é dado de equipe, não de cliente).
- Índices: `(tenant_id, pago_em)` em pagamentos; `(tenant_id, concluido_em)` ou data do atendimento + estado em agendamentos; `(tenant_id, estado, atualizado_em)` no histórico de assinatura.
- Sem PII; sem retenção própria.

## Integrações
Nenhuma externa. Interna: leitura via contratos públicos de `pagamentos`, `assinaturas`, `agendamentos`. Falha de um bloco devolve erro só dele (endpoints independentes por relatório).

## Decisões e premissas
- Decisão: inadimplente = Vencida além da tolerância (mesma consulta da 0026).
- Premissas (spec): faturamento pela data de confirmação; receita por serviço e profissional inclui atendimentos por plano a preço de tabela; MRR na data atual, sem série.
- Premissa deste plano: "valor vencido" de R7 usa a definição de inadimplência (apenas além da tolerância), e a quantidade de clientes idem; as Vencidas dentro da tolerância aparecem em linha separada "vencidas dentro da tolerância". **A spec não diz** como tratar essas; é a leitura coerente com a decisão de 2026-12-22. Impacto: números de R7.
- Premissa: assinaturas "novas" contam pela data de ativação (primeiro pagamento), não de criação Pendente. Impacto: R6.
- Premissa: período em fuso da barbearia, intervalo máximo de 24 meses (validação 422). Impacto: desempenho.
- Premissa: sem cache nesta fase; agregações em SQL.

## Abordagem
1. Consultas agregadas como portas de leitura em `financeiro/domain` e implementação em `infrastructure` com SQL parametrizado no tenant (RLS).
2. Um endpoint por relatório em `/v1/financeiro/relatorios/{faturamento|receita-por-plano|receita-por-servico|receita-por-profissional|mrr|assinaturas|inadimplencia}` (nomes finais no OpenAPI).
3. Cálculo de período anterior de mesma duração e variações no caso de uso.
4. Índices por migration; testes com dados semeados.
5. Telas web com seleção de período, comparação, textos de origem e links com filtros.
6. Atualizar `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: faturamento mensal por data de confirmação no fuso da barbearia, só administrador | R1, R10 | Integração (Postgres real) com dados semeados: pagamentos em dois meses, virada de mês no fuso, manual e gateway somam, 403 de barbeiro e cliente, RLS; E2E API Playwright | pendente |
| 2 | Receita por plano (fecha com o faturamento) | R2 | Integração: dois planos, soma = faturamento, plano editado depois mantém o contratado | pendente |
| 3 | Receita por serviço e por profissional (valor dos atendimentos) | R3, R4 | Integração: usa o preço guardado no agendamento (serviço alterado depois não muda), atendimentos por plano a preço de tabela, só Concluídos, fuso | pendente |
| 4 | MRR, assinaturas ativas e canceladas, inadimplência e pendentes | R5, R6, R7 | Integração: 3 Ativas + 1 Suspensa = soma das Ativas; cancelamento do cliente conta no fim do ciclo; vencidas além da tolerância x dentro; Pendentes separadas | pendente |
| 5 | Período, comparação com o período anterior e links de detalhe | R8, R9 | Unitário do período anterior e da variação (nula para MRR, inadimplência e pendentes); integração: variação do faturamento; teste de contrato dos filtros dos links | pendente |
| 6 | Telas web com estados e textos de origem | R11, R8, R9 | E2E Playwright web: escolher período, ver totais e comparação, clicar no total de vencidas e chegar à lista da 0026 filtrada, período sem dados mostra zeros com explicação, falha de um bloco não derruba os demais, acessibilidade AA | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/domain/relatorios/*.ts` — tipos de período, variação, portas de leitura.
- `apps/api/src/modules/financeiro/application/relatorios/*.ts` — um caso de uso por relatório.
- `apps/api/src/modules/financeiro/infrastructure/` — consultas SQL; `presentation/relatorios.controller.ts`.
- `apps/api/src/db/migrations/` — índices; `apps/web` — telas de relatórios; `.docs/API.md`.

## Testes
- Unitário: variação, período anterior, formatação de limites de mês no fuso.
- Integração (Postgres real, dados semeados fictícios): cada relatório, RLS, permissões.
- E2E: Playwright (API e web).
- Manual: checklist web de `QA.md` §5; conferir que os totais batem com a lista da 0026.

## Riscos e rollback
- Risco: desempenho das agregações com muitos dados. Mitigação: índices, limite de período, medir antes de materializar (volumes A DEFINIR).
- Risco: interpretação enganosa de "receita por serviço". Mitigação: rótulo "valor dos atendimentos" e texto de origem (R11).
- Rollback: somente leitura; reverter o PR e os índices.

## Critério de pronto
- [ ] R1 a R11 verificados (R8, R9 e R11 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); checklist manual web.
- [ ] ADR: nenhum previsto; registrar se adotar visão materializada.
- [ ] `API.md` atualizado; nenhum dado pessoal nos agregados nem nos logs.
- [ ] PR sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar | Bruno Lucildo |
| Atendimentos por plano a preço de tabela em receita por serviço e profissional | números | Não (premissa da spec) | Bruno Lucildo |
| Vencidas dentro da tolerância em R7 (leitura deste plano acima) | números | Não | Bruno Lucildo |
| Contagem de "novas" por data de ativação e limite de 24 meses | R6, R9 | Não | Bruno Lucildo |
