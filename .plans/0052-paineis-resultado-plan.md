# Plano — Painel de resultado do período

- **Status:** rascunho
- **Slug:** paineis-resultado
- **Spec:** `.specs/0052-paineis-resultado.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0052-paineis-resultado
- **Depende de (planos):** `.plans/0045-caixa-controle-plan.md` (lançamentos por origem e ajustes), `.plans/0047-despesas-gestao-plan.md` (despesas Pagas e categorias), `.plans/0046-caixa-recebimento-atendimento-plan.md` (pendências e baixas, para o aviso), planos das specs 0027 (relatórios financeiros), 0030 (comissão: estimativa e fechamento mensal) e 0043 (unidades e histórico do profissional, R4).
- **Bloqueios herdados da spec:** nenhum em aberto (as perguntas bloqueantes foram decididas em 2026-12-22: meses inteiros; comissão da unidade = soma dos barbeiros da unidade no mês; "todas" soma tudo). A spec ainda cita "pergunta bloqueante" em R4: texto desatualizado, ver inconsistências.

## Contexto
O dono quer saber, de forma simples, se a barbearia (ou a filial) deu resultado no mês: receitas menos despesas e comissões, só com o que o sistema conhece. Base: regime de caixa; a comissão entra pelo mês da estimativa ou do fechamento. Usuário: administrador. Estado atual: nada implementado.

## Objetivo
Painel web de leitura, por meses inteiros e unidade (ou todas), com receitas por origem, despesas por categoria, comissões (fechada ou estimada), resultado e aviso de pendências de recebimento, em que a soma das partes coincide com o total e com as listas de origem.

## Não-objetivos
- Séries históricas e comparativos (0053); operação e clientes (0054); faturamento de mensalidades da 0027 (outra base).
- Imposto, contabilidade, custo de mercadoria vendida, exportação, rateio de despesas gerais, deduplicação de comissão lançada como despesa.

## Usuários e permissões
Somente administrador (403 para os demais). RLS por barbearia (ADR 0004). Somente leitura; sem dado pessoal nos agregados.

## Fluxos e estados
- **Feliz:** escolher meses inteiros e a unidade → ler resultado → abrir a lista de uma parcela (caixa, despesas, vendas, comissões).
- **Vazio:** período sem dados mostra zeros e a explicação da base. **Carregando:** esqueleto por bloco. **Erro:** período inválido (422), 403, falha de rede com nova tentativa; um bloco falha sem derrubar os demais; consultas idempotentes.
- **Aviso:** pendências de recebimento no período (quantidade e valor a preço de tabela dos itens avulsos), sem as baixadas.
- **Comissão:** mês fechado usa o valor congelado e indica "fechado"; senão estimativa, identificada.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O painel mostra, para o período e a unidade escolhidos, receitas totais, despesas totais, comissões e resultado (receitas menos despesas menos comissões) | Must | Given receitas 10.000, despesas 4.000 e comissões 2.000, When consulta, Then o resultado é 4.000 |
| R2 | As receitas são abertas em mensalidades, atendimentos avulsos recebidos e vendas de produtos, todas a partir de lançamentos do caixa pela origem (mensalidade, atendimento, venda de produto), líquidas dos ajustes ligados ao lançamento de origem (um estorno de venda reduz a receita de vendas; não é despesa) | Must | Given os três tipos, When abre as receitas, Then cada um mostra o seu total; Given uma venda estornada por ajuste, When consulta, Then a receita de vendas já desconta o ajuste |
| R3 | As despesas são abertas por categoria, considerando as despesas Pagas (saída de origem despesa no caixa) no período, líquidas de ajustes | Must | Given duas categorias, When consulta, Then cada uma mostra o seu total |
| R4 | As comissões do período usam a estimativa do mês ou o valor do fechamento (0030), identificando qual; o período e a unidade das comissões dependem da pergunta bloqueante da seção 11 | Must | Given mês fechado, When consulta, Then usa o valor congelado e indica "fechado" |
| R5 | Mensalidades entram na unidade padrão e vendas e atendimentos na sua unidade; a escolha "todas" soma tudo | Must | Given duas unidades, When escolhe "todas", Then a soma coincide com a das duas |
| R6 | O painel avisa quando há pendências de recebimento (0046) no período, mostrando quantidade e valor a receber (itens avulsos, a preço de tabela) dos atendimentos sem recebimento; as pendências baixadas pelo administrador com motivo (0046 R10) não contam no aviso nem no valor | Must | Given três pendências, When abre o painel, Then vê o aviso com o valor; Given uma das três baixada com motivo, When abre o painel, Then o aviso mostra duas pendências e o valor das duas; Given todas baixadas, Then não há aviso |
| R7 | Cada total permite abrir a lista que o compõe (caixa, despesas, vendas, comissões) com o mesmo filtro | Should | Given o total de despesas, When clica, Then abre a lista de despesas do período |
| R8 | Somente administradores acessam; dados isolados por barbearia com RLS | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R9 | Rótulos explicam a base do cálculo (regime de caixa e comissão), as limitações e que "receitas" aqui não é o faturamento de mensalidades da 0027 (data de confirmação do pagamento) nem o painel da 0053; estados vazio, carregando e erro | Should | Given período sem dados, When abre, Then vê zeros e a explicação |

## Contratos de dados
- Sem tabela nova obrigatória: consultas agregadas sobre `lancamento_caixa` (origem, unidade, data no fuso, ajustes ligados), `despesa` (Paga, categoria), comissões (0030) e pendências (0046). Possível índice por `(tenant_id, unidade_id, data)` nos lançamentos (decidido na migration deste plano após medir).
- Resposta (DTO, centavos inteiros): `periodo`, `unidade`, `receitas {mensalidades, atendimentos, vendas, outras_entradas}`, `despesas {por_categoria[], outras_saidas}`, `comissoes {valor, base: fechado|estimado}`, `resultado`, `pendencias {quantidade, valor_a_receber}`.
- Retenção: leitura de dados já retidos; nada de PII.

## Integrações
- Contratos públicos de leitura de `financeiro` (caixa, despesas, comissão) e de `agendamentos`/`profissionais` (histórico de unidade do profissional, 0043 R4, para somar a comissão da unidade). Nenhum serviço externo; sem job.
- Falha de um bloco (ex.: comissão) devolve o bloco como erro isolado e os demais seguem.

## Decisões e premissas
- Decisão (spec, 2026-12-22): meses inteiros; comissão da unidade = soma dos barbeiros da unidade no mês; "todas" soma tudo.
- Premissa (spec): regime de caixa; comissão pelo mês da estimativa ou do fechamento; sem custo de produto; ajustes líquidos na origem do lançamento ajustado; comissão paga como despesa entra duas vezes (rotulado).
- Premissa do plano para a pergunta aberta da spec (origem manual no caixa): linhas "outras entradas" e "outras saídas" no resultado, para que a soma das partes feche. Reversível; confirmar.
- Premissa: mensalidades na unidade padrão (0045 R3); "todas" = soma exata das unidades (teste de fechamento).
- Premissa: consultas SQL agregadas no banco, sem snapshot; módulo `financeiro` (submódulo `paineis`).
- ADR a escrever: "Painéis de leitura: agregação sob demanda sobre o caixa (regime de caixa), sem tabela derivada, e regra de comissão por unidade" (dinheiro).

## Abordagem
1. Domínio (TDD): composição do resultado e regra de líquido de ajustes por origem; validação de meses inteiros.
2. Consultas agregadas por origem (com ajustes), por categoria e pendências; resolver a comissão da unidade pelo histórico de unidade dos barbeiros.
3. Caso de uso `ObterResultadoPeriodo` com blocos independentes e DTO; controller `GET /v1/paineis/resultado`.
4. Links de origem: reutilizar filtros das listas existentes (caixa, despesas, vendas, comissões).
5. Tela web com rótulos da base e do aviso; `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: resultado de um mês e uma unidade com receitas (origens) menos despesas menos comissões | R1, R2, R3, R8 | Unitário: composição (10.000 − 4.000 − 2.000 = 4.000). Integração (PostgreSQL real): lançamentos por origem, ajuste de venda estornada reduz a receita de vendas, despesas por categoria; barbeiro 403; RLS. E2E API | pendente |
| 2 | Comissão fechada ou estimada e por unidade | R4, R5 | Integração: mês fechado usa valor congelado e "fechado"; estimado identificado; comissão da unidade soma só os barbeiros da unidade no mês (com transferência); "todas" = soma das unidades; mensalidades na unidade padrão | pendente |
| 3 | Aviso de pendências de recebimento | R6 | Integração: três pendências → aviso com quantidade e valor; uma baixada → duas; todas baixadas → sem aviso; itens por plano não contam | pendente |
| 4 | Linhas "outras entradas/saídas" e fechamento da soma | R2, R1 | Integração: lançamento manual entra em "outras"; soma das partes = resultado = soma das listas | pendente |
| 5 | Tela web com rótulos, vazio, erro por bloco e navegação para as listas | R7, R9 | E2E Playwright (web): período sem dados (zeros e explicação), resultado correto, clicar em despesas abre a lista filtrada, falha simulada de um bloco; teclado e contraste; console limpo | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{application,infrastructure,presentation}/paineis/resultado/*` — caso de uso, consultas, controller; `domain` só para a composição.
- Migration Drizzle opcional (índices); `apps/web/**` — painel; `.docs/API.md`; `.docs/BUSINESS.md` (definição de resultado, se a premissa for confirmada).

## Testes
- Unitário: composição do resultado.
- Integração (PostgreSQL real): consultas por origem, ajustes, período em meses inteiros e fuso, comissão por unidade, RLS.
- E2E (Playwright, web e API): fluxo do painel.
- Manual: checklist web de `QA.md` §5 (tema escuro, responsividade). Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: número divergente de outras telas (0027 e 0053 usam outra base). Mitigação: rótulos e testes de fechamento da soma.
- Risco: desempenho da agregação. Mitigação: índices e medição; volumes A DEFINIR (`DATA.md`).
- Risco: comissão por unidade incorreta com transferência de barbeiro. Mitigação: teste com histórico (0043 R4).
- Rollback: painel somente leitura, sem tabela de dados; remover rota e tela sem perda de dados.

## Critério de pronto
- [ ] Todos os Must (R1 a R6, R8) com teste verde; R7 e R9 verificados.
- [ ] A soma das partes coincide com o resultado e com as listas de origem (teste).
- [ ] Teste de isolamento entre tenants passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] `API.md` atualizado; ADR criado; checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Lançamentos manuais do caixa: linhas "outras entradas/saídas" (sugestão da spec; adotada como premissa) | R2, soma das partes | Não | Bruno Lucildo |
| Submódulo `paineis` em `financeiro` | estrutura | Não | Bruno Lucildo |
