# Plano — Painéis históricos e comparativos

- **Status:** rascunho
- **Slug:** paineis-historicos
- **Spec:** `.specs/0053-paineis-historicos.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0053-paineis-historicos
- **Depende de (planos):** planos das specs 0027 (faturamento R1 e MRR R5), 0028 (dashboard e assinaturas ativas), 0043 (unidades) e 0044 (unidade do agendamento, R11); infraestrutura pg-boss (ADR 0008).
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante em aberto (decidido em 2026-12-22: comparativo entre unidades só de atendimentos concluídos e seu valor; MRR, assinaturas ativas e faturamento só no total da barbearia). Dependência nova de biblioteca de gráficos: tratada como pergunta bloqueante só para a fatia de gráficos (RULES §7).

## Contexto
A Fase 3 calculou MRR e assinaturas ativas só no presente. Para mostrar evolução é preciso gravar uma fotografia mensal por job. Faturamento (mensalidades) e atendimentos são recalculáveis do passado. Usuário: administrador. Estado atual: nada implementado.

## Objetivo
Painel de leitura com séries dos últimos 12 meses (faturamento, atendimentos, MRR, assinaturas ativas), comparativos (mês anterior e mesmo mês do ano anterior), comparativo de atendimentos entre unidades e fotografia mensal idempotente, com tabela equivalente acessível a cada gráfico.

## Não-objetivos
- Resultado do período (0052); operação e clientes (0054); previsões, metas, alertas, exportação.
- Reconstruir MRR ou assinaturas de meses anteriores à primeira fotografia (backlog).
- MRR, assinaturas ativas e faturamento por unidade (decidido: só no total).

## Usuários e permissões
Somente administrador (403 para os demais). RLS por barbearia (ADR 0004). O job roda com papel administrativo, uma transação por barbearia, definindo o tenant em cada uma. Leitura; sem dado pessoal.

## Fluxos e estados
- **Feliz:** abrir o painel → séries → comparar com o mês anterior e entre unidades.
- **Mês corrente:** "em andamento", valores calculados na hora (nunca fotografia); comparativo parcial rotulado.
- **Mês sem fotografia:** "sem dado" (nunca zero); divisão por zero: "não se aplica".
- **Vazio:** barbearia nova mostra a explicação de que o histórico se forma com o tempo. **Carregando/erro:** esqueleto por gráfico; falha de um bloco com nova tentativa.
- **Job:** repetido não duplica; com atraso grava o instante real da captura.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Um job grava, na virada do mês (00:00 do dia 1 no fuso de cada barbearia, atribuída ao mês que termina), a fotografia de MRR (definição da 0027 R5) e de assinaturas ativas (por barbearia; por unidade só conforme a pergunta bloqueante da seção 11), de forma idempotente, em transação própria por barbearia, registrando o instante da captura | Must | Given o job rodado duas vezes no mesmo mês, When consulta, Then há uma só fotografia; Given o job executado com atraso, When consulta, Then a fotografia mostra o instante real da captura |
| R2 | A série mensal de faturamento e de atendimentos concluídos é calculada, para os últimos 12 meses, das cobranças Pagas (faturamento de mensalidades, mesma definição da 0027 R1) e dos atendimentos Concluídos (por unidade do agendamento, 0044 R11) | Must | Given 12 meses de dados, When consulta, Then devolve 12 pontos corretos |
| R3 | A série de MRR e de assinaturas ativas usa as fotografias, e meses sem fotografia aparecem como "sem dado" | Must | Given um mês sem snapshot, When consulta, Then aparece "sem dado" e não zero |
| R4 | O comparativo mostra o mês atual contra o anterior e contra o mesmo mês do ano anterior, em valor e em percentual; quando o mês atual está em andamento, o comparativo é rotulado como parcial | Must | Given os dois meses, When compara, Then a variação está correta; Given divisão por zero, Then mostra "não se aplica" |
| R5 | O comparativo entre unidades mostra lado a lado os indicadores que têm unidade (definidos na pergunta bloqueante da seção 11), no mesmo período, com a soma fechando com o total da barbearia | Must | Given duas unidades, When compara, Then cada uma mostra seus números e a soma fecha com o total |
| R6 | O mês corrente é exibido como parcial, identificado como "em andamento", e usa os valores atuais calculados na hora (nunca uma fotografia) | Must | Given o mês atual, When abre a série, Then é marcado como em andamento |
| R7 | Cada gráfico tem tabela equivalente e rótulos acessíveis; não depende só de cor | Must | Given o leitor de tela, When navega, Then lê os valores da tabela |
| R8 | Somente administradores acessam; dados isolados por barbearia com RLS | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R9 | Estados vazio, carregando e erro; barbearia nova mostra a explicação de que o histórico se forma com o tempo | Should | Given barbearia sem fotografia, When abre, Then vê a explicação |

## Contratos de dados
- `fotografia_mensal`: `id`, `tenant_id`, `mes_referencia` (mês que termina, no fuso da barbearia), `mrr_centavos`, `assinaturas_ativas`, `capturado_em` (instante real), `fuso_aplicado`. Único `(tenant_id, mes_referencia)`. Sem unidade (decisão de 2026-12-22). Sem PII.
- Séries de faturamento e atendimentos: calculadas sob demanda (cobranças Pagas por data de confirmação, 0027 R1; atendimentos Concluídos por unidade do agendamento, 0044 R11); 12 pontos.
- DTOs: `serie[{mes, valor|null, estado: fechado|em_andamento|sem_dado}]`, `comparativo{atual, anterior, ano_anterior, variacao_pct|nao_se_aplica, parcial}`, `por_unidade[{unidade, atendimentos, valor}]` com total da barbearia.
- Retenção: fotografias são histórico imutável, não apagadas (`DATA.md`).

## Integrações
- **pg-boss (ADR 0008):** job que dispara na virada do mês de cada barbearia (00:00 do dia 1, fuso da barbearia), upsert idempotente, repetição em falha. Estratégia: job agendado frequente (ex.: horário) que processa as barbearias cujo mês virou e ainda não têm fotografia, tolerando atraso.
- **Contratos públicos:** MRR (0027) e assinaturas ativas (0028) lidos pelo contrato de `assinaturas`; atendimentos por `agendamentos`; unidades por 0043.
- Sem serviço externo.

## Decisões e premissas
- Decisão (spec): comparativo entre unidades só de atendimentos concluídos e valor; fotografia só por barbearia.
- Premissa (spec): histórico começa na primeira fotografia; janela de 12 meses; faturamento desta spec é o da 0027 (data de confirmação), diferente das receitas da 0052 (rotular a diferença).
- Premissa: biblioteca de gráficos — default conservador: gráficos simples em SVG próprio, com tabela equivalente, **sem dependência nova**; adotar biblioteca só com aprovação explícita (acessibilidade, custo, alternativa). Reversível.
- Premissa: submódulo `paineis` em `financeiro`, lendo contratos públicos.
- ADR a escrever: "Fotografia mensal para séries que não são recalculáveis: job idempotente por barbearia e instante de captura" (idempotência de job). ADR de biblioteca de gráficos só se uma for adotada.

## Abordagem
1. Domínio (TDD): cálculo de variação (percentual, "não se aplica"), classificação de meses (fechado, em andamento, sem dado) e regra do mês de referência no fuso.
2. Migration Drizzle de `fotografia_mensal` com RLS e índice único.
3. Job de fotografia (candidatas = barbearias com mês virado sem fotografia), uma transação por barbearia, relógio injetável.
4. Casos de uso e controllers: `GET /v1/paineis/series`, `/comparativos` e `/unidades`; cliente tipado.
5. Tela web com gráficos e tabela equivalente, rótulos e estados; `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: job de fotografia idempotente de MRR e assinaturas ativas de uma barbearia | R1, R8 | Unitário: mês de referência no fuso. Integração (PostgreSQL real, relógio injetável): job duas vezes → uma fotografia; atraso grava o instante real; falha em uma barbearia não afeta outra; RLS | pendente |
| 2 | Séries de faturamento e atendimentos (12 meses) | R2, R6 | Integração: 12 pontos corretos, mesma definição da 0027 R1; atendimentos por unidade do agendamento (transferência de profissional não muda o passado); mês corrente "em andamento" | pendente |
| 3 | Séries de MRR e assinaturas ativas a partir das fotografias | R3, R6 | Integração: mês sem fotografia → "sem dado" (não zero); mês corrente calculado na hora | pendente |
| 4 | Comparativos mês a mês e ano a ano | R4 | Unitário: variação em valor e %, divisão por zero → "não se aplica". Integração: comparativo parcial rotulado | pendente |
| 5 | Comparativo entre unidades (só atendimentos) | R5 | Integração: duas unidades lado a lado e a soma fecha com o total da barbearia | pendente |
| 6 | Tela web com gráficos e tabela equivalente | R7, R9 | E2E Playwright (web): barbearia sem fotografia mostra explicação; séries e tabelas com os mesmos valores; navegação por teclado e leitura da tabela; não depende só de cor; console limpo | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/paineis/historicos/*` — domínio, consultas, job, controllers.
- Migration Drizzle (fotografia e RLS); registro do job pg-boss.
- `apps/web/**` — painel e componentes de gráfico com tabela; `.docs/API.md`; `.docs/BUSINESS.md` (histórico de MRR só a partir da fotografia).

## Testes
- Unitário: variação, classificação de meses, fuso.
- Integração (PostgreSQL real): idempotência do job, isolamento por tenant, séries, soma por unidade.
- E2E (Playwright, web e API): painel e tabela equivalente.
- Manual: checklist web de `QA.md` §5 (contraste AA, tema escuro). Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: job perder a virada do mês (indisponibilidade). Mitigação: candidatas por "mês virado sem fotografia" e registro do instante real.
- Risco: virada em fuso errado. Mitigação: fuso da barbearia e relógio injetável.
- Risco: número divergente da 0052 ou 0027. Mitigação: rótulos e mesma definição reutilizada.
- Rollback: tabela nova e painel de leitura; desabilitar o job e as rotas; fotografias gravadas permanecem inofensivas.

## Critério de pronto
- [ ] Todos os Must (R1 a R8) com teste verde; R9 verificado.
- [ ] Testes de idempotência do job, isolamento entre tenants e soma por unidade passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Gráficos com tabela equivalente e sem depender só de cor (verificado).
- [ ] `API.md` atualizado; ADR criado; checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Adotar biblioteca de gráficos (dependência relevante) ou SVG próprio (default do plano) | fatia 6, bundle e acessibilidade | Sim, só se for adotar biblioteca (confirmação explícita, RULES §7) | Bruno Lucildo |
| Submódulo `paineis` em `financeiro` | estrutura | Não | Bruno Lucildo |
