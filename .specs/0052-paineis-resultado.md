# 0052 — Resultado do período

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** paineis-resultado
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0027, 0030, 0045 e 0047; `.docs/BUSINESS.md` §6.5

## 1. Escopo

### Dentro do escopo

- Painel na web, por período e por unidade (ou todas), com o **resultado do período**: **receitas** menos **despesas** e **comissões**.
- Receitas abertas por origem: mensalidades, atendimentos avulsos e vendas de produtos.
- Despesas abertas por categoria; comissões do período (fechadas e estimadas).
- Navegação do total para a lista que o compõe.

### Fora do escopo

- Séries históricas e comparativos → 0053.
- Indicadores de operação e de clientes → 0054.
- Relatórios financeiros da Fase 3 (faturamento, MRR) → 0027, reutilizados aqui.
- Imposto, depreciação e contabilidade formal → fora do produto.
- Exportação para arquivo → backlog.

## 2. Contexto

O resultado é uma **visão simples de lucro**, não uma contabilidade. Usa **somente o que o sistema conhece**: entradas e saídas do **caixa** (0045), **despesas** (0047), **comissões** (0030) e **mensalidades** (0022). Cada parcela do resultado diz **de onde veio**.

A **base** do painel precisa ser explícita: este painel usa o **regime de caixa** (o que entrou e saiu no período, por data de lançamento), e a **comissão** entra pelo **mês da estimativa ou do fechamento**. Dinheiro de serviços avulsos só aparece **se o recebimento foi registrado** (0046); a tela avisa quando há pendências de recebimento no período, pois elas **subestimam** a receita.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; somente administrador; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O dono vê, de forma simples, se a barbearia (ou a filial) deu resultado no mês |
| Resultado esperado | Resultado correto, com a origem de cada número |
| Métrica de sucesso | A soma das partes do painel coincide com o resultado exibido e com as listas de origem |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O painel mostra, para o período e a unidade escolhidos, receitas totais, despesas totais, comissões e resultado (receitas menos despesas menos comissões) | Must | Given receitas 10.000, despesas 4.000 e comissões 2.000, When consulta, Then o resultado é 4.000 |
| R2 | As receitas são abertas em mensalidades, atendimentos avulsos recebidos e vendas de produtos, todas a partir de lançamentos do caixa pela origem (mensalidade, atendimento, venda de produto), líquidas dos ajustes ligados ao lançamento de origem (um estorno de venda reduz a receita de vendas; não é despesa) | Must | Given os três tipos, When abre as receitas, Then cada um mostra o seu total; Given uma venda estornada por ajuste, When consulta, Then a receita de vendas já desconta o ajuste |
| R3 | As despesas são abertas por categoria, considerando as despesas Pagas (saída de origem despesa no caixa) no período, líquidas de ajustes | Must | Given duas categorias, When consulta, Then cada uma mostra o seu total |
| R4 | As comissões do período usam a estimativa do mês ou o valor do fechamento (0030), identificando qual; o período e a unidade das comissões seguem a decisão da seção 11 (meses inteiros; comissão da unidade = soma dos barbeiros da unidade no mês) | Must | Given mês fechado, When consulta, Then usa o valor congelado e indica "fechado" |
| R5 | Mensalidades entram na unidade padrão e vendas e atendimentos na sua unidade; a escolha "todas" soma tudo | Must | Given duas unidades, When escolhe "todas", Then a soma coincide com a das duas |
| R6 | O painel avisa quando há pendências de recebimento (0046) no período, mostrando quantidade e valor a receber (itens avulsos, a preço de tabela) dos atendimentos sem recebimento; as pendências baixadas pelo administrador com motivo (0046 R10) não contam no aviso nem no valor | Must | Given três pendências, When abre o painel, Then vê o aviso com o valor; Given uma das três baixada com motivo, When abre o painel, Then o aviso mostra duas pendências e o valor das duas; Given todas baixadas, Then não há aviso |
| R7 | Cada total permite abrir a lista que o compõe (caixa, despesas, vendas, comissões) com o mesmo filtro | Should | Given o total de despesas, When clica, Then abre a lista de despesas do período |
| R8 | Somente administradores acessam; dados isolados por barbearia com RLS | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R9 | Rótulos explicam a base do cálculo (regime de caixa e comissão), as limitações e que "receitas" aqui não é o faturamento de mensalidades da 0027 (data de confirmação do pagamento) nem o painel da 0053; estados vazio, carregando e erro | Should | Given período sem dados, When abre, Then vê zeros e a explicação |

## 5. Fluxos e estados

- **Caminho feliz:** escolher o período e a unidade → ler o resultado → abrir uma parcela.
- **Vazio:** período sem dados mostra zeros e a explicação.
- **Carregando:** esqueletos por bloco.
- **Erro:** período inválido (422), sem permissão (403), falha de rede com nova tentativa.
- **Sucesso parcial:** um bloco pode falhar sem derrubar os demais.
- **Cancelamento/retry:** consultas são idempotentes.

## 6. Acceptance Criteria

- [ ] Given dados conhecidos de caixa, despesas e comissões, When consulta o período, Then o resultado é exatamente o esperado.
- [ ] Given a opção "todas as unidades", When soma, Then coincide com a soma das unidades.
- [ ] Given um mês com comissão fechada, When consulta, Then usa o valor congelado.
- [ ] Given pendências de recebimento, When abre o painel, Then o aviso aparece, sem contar as baixadas com motivo.
- [ ] Given uma venda estornada por ajuste, When consulta, Then a receita de vendas é líquida e a soma das partes fecha com o resultado.
- [ ] Given dois tenants, When cada um consulta, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API) com dados semeados, When roda, Then cobre o resultado, as origens e o filtro de unidade.

## 7. O que fazer

1. Criar as consultas agregadas sobre caixa, despesas e comissões com índices por período e unidade.
2. Criar os endpoints (`/v1/paineis/resultado`) e atualizar `API.md`.
3. Criar o painel na web com período, unidade, parcelas, avisos e links.
4. Escrever testes de integração com dados semeados e E2E; registrar a base de cálculo em `BUSINESS.md`.

## 8. O que não fazer

- Não apresentar o resultado como contabilidade ou lucro fiscal.
- Não alterar dados.
- Não misturar regime de caixa com competência sem rotular.
- Não expor dados pessoais.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0027 (relatórios), 0030 (comissão), 0045 (caixa) e 0047 (despesas); consome também dados da 0046 (recebimentos e pendências) e da 0049 (vendas), que vêm antes na ordem do mapa | Executar depois delas |
| Risco | Subestimar a receita por recebimentos não registrados | Aviso de pendências com o valor |
| Risco | Divergência entre comissão estimada e paga | Rótulo "estimada" ou "fechada" |

## 10. Resultado

- **Comando/verificação:** testes de integração com dados semeados e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes com totais conferidos à mão.
- **Comportamento observável:** o administrador vê o resultado do período por unidade, com a origem de cada número.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o painel de resultado mostra receitas menos despesas e comissões | escopo | — | Bruno Lucildo |
| Premissa: regime de caixa (por data de lançamento) e comissão pelo mês da estimativa ou do fechamento | cálculo | Não | Bruno Lucildo |
| Premissa: o custo de produtos vendidos não entra (só a receita da venda e as despesas lançadas) | cálculo | Não | Bruno Lucildo |
| Premissa: o resultado de "todas as unidades" é a soma, sem rateio de despesas gerais | cálculo | Não | Bruno Lucildo |
| Decidido (2026-12-22): o painel usa **períodos de meses inteiros**; a comissão da unidade é a soma dos barbeiros da unidade no mês (histórico da 0043 R4); "todas" soma tudo | cálculo | — | Bruno Lucildo |
| Pergunta: como os lançamentos manuais do caixa (origem manual, 0045) entram nas receitas e nas despesas, já que a abertura da receita tem só três origens. Sugestão: linha "outras entradas" e "outras saídas" no resultado | R2 e soma das partes | Não | Bruno Lucildo |
| Premissa: os ajustes do caixa entram líquidos na origem do lançamento ajustado | cálculo | Não | Bruno Lucildo |
| Decidido (2026-12-22): a pendência de recebimento baixada com motivo (0046 R10) sai do aviso de pendências do painel (R6); a baixa não lança valor, logo não altera as receitas | regra | — | Bruno Lucildo |
| Premissa: se o administrador lançar o pagamento de comissão como despesa (0047), ela entra duas vezes (comissão e despesa); a tela rotula a base e não deduplica | cálculo | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R2 e R3 (origem do lançamento e ajustes líquidos), R4 (referência à pergunta bloqueante de período e unidade das comissões), R6 (valor a receber dos itens avulsos), R9 (rótulo: receitas não são o faturamento da 0027); risco de dependências; critério; perguntas e premissas | Soma das partes não fechava com estorno; comissão mensal versus período e unidade sem regra; ligação com 0046 e 0049 não declarada |
| 2026-12-22 | Pergunta bloqueante de R1 e R4 decidida: meses inteiros e comissão por unidade do barbeiro | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | R6: pendências baixadas (0046 R10) não contam no aviso, com critérios; decisão em §11 | Decisão do responsável no quiz das perguntas abertas |
| 2026-12-22 | Texto de requisito atualizado para refletir a decisão já registrada na seção 11 | Referência a pergunta bloqueante já decidida |
