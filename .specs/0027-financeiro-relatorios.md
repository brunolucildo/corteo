# 0027 — Relatórios financeiros

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** financeiro-relatorios
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0019, 0023 e 0026; `.docs/BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- Relatórios na web (administrador), por **período** (mês ou intervalo):
  - **faturamento mensal** (mensalidades recebidas);
  - **receita por plano**;
  - **receita por serviço** e **por profissional** (valor dos atendimentos concluídos);
  - **MRR** (receita recorrente mensal);
  - **assinaturas ativas** e **canceladas** no período;
  - **inadimplência** e **valores pendentes**.
- Comparação com o período anterior e navegação para as listagens detalhadas.

### Fora do escopo

- Consulta e operação de cobranças e inadimplentes → 0026.
- Indicadores do dashboard → 0028.
- Estimativa de comissão → 0029 e 0030.
- Exportação em arquivo → backlog.
- Despesas, caixa e lucro → Fase 5.

## 2. Contexto

Os relatórios reúnem dados que o sistema **conhece**: mensalidades de assinatura (cobranças pagas) e atendimentos concluídos com o preço do momento da criação. O sistema **não conhece** pagamento de serviço avulso, então "receita por serviço" e "por profissional" são o **valor dos serviços dos atendimentos concluídos**, e não dinheiro recebido; a tela precisa dizer isso.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; leitura sem alterar dados; CPF e dados pessoais fora dos relatórios agregados.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | Decidir preços, planos e equipe com base em números do mês |
| Resultado esperado | Números corretos, com a origem de cada um explicada |
| Métrica de sucesso | Os totais do relatório coincidem com a soma das listagens detalhadas |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** abrir relatórios → escolher o período → ler os totais → abrir o detalhe de um total.
- **Vazio:** período sem dados mostra zeros e a explicação.
- **Carregando:** esqueletos por bloco; cada relatório carrega de forma independente.
- **Erro:** período inválido (422), sem permissão (403), falha de rede com "Tentar novamente".
- **Sucesso parcial:** um bloco pode falhar sem derrubar os demais.
- **Cancelamento/retry:** consultas são idempotentes e sem efeito colateral.

## 6. Acceptance Criteria

- [ ] Given pagamentos conhecidos, When consulta o faturamento do mês, Then o total é a soma exata.
- [ ] Given atendimentos concluídos, When consulta por serviço e por profissional, Then os dois totais coincidem entre si.
- [ ] Given assinaturas em estados variados, When consulta o MRR, Then só as Ativas entram.
- [ ] Given um serviço com preço alterado depois, When consulta o mês anterior, Then usa o preço do momento do agendamento.
- [ ] Given dois tenants, When cada um consulta, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API) com dados semeados, When roda, Then cobre cada relatório e o filtro de período.

## 7. O que fazer

1. Criar as consultas agregadas do módulo `financeiro` com índices (ou visões) para período, plano, serviço e profissional, obtendo dados de outros módulos pelos contratos públicos (`ARCHITECTURE.md` §5.4).
2. Criar os endpoints (`/v1/financeiro/relatorios/...`) e atualizar `API.md`.
3. Criar as telas de relatórios na web, com período, comparação e links para as listagens.
4. Escrever testes de integração com dados semeados e E2E.

## 8. O que não fazer

- Não chamar valor de atendimento de "dinheiro recebido".
- Não incluir despesas, caixa nem lucro.
- Não alterar dados.
- Não expor dados pessoais em agregados.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0026 (listagens), 0023 (assinaturas) e 0019 (atendimentos concluídos) | Executar depois delas |
| Risco | Interpretar valor de atendimento como receita real | Rótulos e explicação na tela |
| Risco | Consultas pesadas | Índices e período limitado; medir antes de materializar |

## 10. Resultado

- **Comando/verificação:** testes de integração com dados semeados e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes com totais conferidos à mão.
- **Comportamento observável:** o administrador vê os relatórios do período, com comparação e detalhe.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Premissa: faturamento considera a data de confirmação do pagamento, não a de vencimento | números | Não | Bruno Lucildo |
| Premissa: a receita por serviço e por profissional inclui os atendimentos feitos por plano, a preço de tabela | números | Não | Bruno Lucildo |
| Premissa: MRR é calculado na data atual, sem série histórica | escopo | Não | Bruno Lucildo |
| Decidido (2026-12-22): inadimplente é o cliente com cobrança Vencida **além da tolerância** (`BUSINESS.md` §3) | relatórios de inadimplência | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R1: inclui pagamento manual; R3: data do atendimento define o período; R5: "data de referência" trocada por "data da consulta" (alinha com a premissa); R6: data do cancelamento; R9: comparação só onde há base histórica; §7: contratos públicos; pergunta sobre inadimplência | Contradição R5 versus premissa do MRR, R9 inviável para MRR sem série, períodos ambíguos e divergência com `BUSINESS.md` |
| 2026-12-22 | Definição de inadimplente decidida (além da tolerância) | Decisão do responsável no quiz de perguntas bloqueantes |
