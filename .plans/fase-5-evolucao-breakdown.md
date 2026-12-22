# Breakdown — Fase 5: Evolução

- **Épico:** fase-5-evolucao
- **Data:** 2026-12-22
- **Status:** specs criadas (12 em rascunho; nenhuma pergunta bloqueante em aberto)
- **Prompt original:** "Fase 5 — Evolução: gestão de comissões, controle de caixa, gestão de despesas, estoque e produtos, programa de fidelidade, múltiplas unidades, painéis avançados" (contexto inicial §8). Por decisão de 2026-12-22, a **gestão de comissões foi para a Fase 3** (`.docs/ROADMAP.md`, ADR 0013); "múltiplas unidades" estava A DEFINIR no ROADMAP.

## 1. Objetivo

Ampliar a gestão da barbearia: filiais (unidades), caixa, despesas, estoque e venda de produtos, programa de fidelidade e painéis de resultado, evolução e operação. **Fora do MVP.** Depende das Fases 1 a 4 (em especial caixa e painéis dependem das Fases 2 e 3).

## 2. Decisões compartilhadas

| Decisão | Valor | Origem |
| --- | --- | --- |
| Decisões das Fases 1 a 4 | `/v1`, `problem+json`, `X-Barbearia`, paginação, dinheiro em centavos, RLS por transação, auditoria, três papéis fixos, eventos por tabela e job, SSE, logs sem dados pessoais | mapas anteriores |
| Unidades | **unidade é um nível dentro da barbearia** (um tenant, várias filiais); o isolamento por barbearia não muda; **administrador vê e gere todas as unidades; barbeiros ficam em uma unidade**; sem papel de administrador de unidade | usuário, 2026-12-22 |
| Escopo por unidade | da **unidade**: profissionais e agenda, caixa, despesas e estoque; da **barbearia** (premissa): clientes, serviços, planos, assinaturas, cobranças e comissões | premissa a confirmar |
| Caixa | por unidade e dia, com abertura e fechamento; entradas de **mensalidade automáticas** e de **atendimento por lançamento manual** ao concluir, com forma de pagamento; o app não processa pagamento | usuário, 2026-12-22 |
| Despesas | categorias, vencimento, situação (a pagar ou paga) e **recorrência mensal**; pagar gera saída no caixa | usuário, 2026-12-22 |
| Estoque e produtos | cadastro, entradas, saídas, ajustes e estoque mínimo por unidade; **venda de produto registrada no caixa**; sem comissão sobre produto; sem baixa por serviço | usuário, 2026-12-22 |
| Fidelidade | **cartão de carimbos**: todo atendimento Concluído (avulso ou por plano) conta; a cada N, uma recompensa que é **um serviço gratuito** definido pelo administrador; resgate ao agendar | usuário, 2026-12-22 |
| Painéis avançados | resultado do período (receitas menos despesas e comissões), séries históricas e comparativos, operação (ocupação, ociosidade, cancelamentos e ausências) e clientes (novos, recorrentes, inativos, retenção) | usuário, 2026-12-22 |
| Histórico de MRR | só existe a partir de uma fotografia mensal gravada por job | premissa |
| Granularidade | 12 specs, dois acima do teto de 10 do skill | decisão deste mapa |

## 3. Specs (ordem de implementação)

| Ordem | Spec | Capacidade | Depende de | Paralelo com | Tamanho | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 0043 | `unidades-cadastro` | Unidades dentro da barbearia, unidade padrão, profissional por unidade e unidade ativa (habilitadora) | 0002, 0005, 0007 | — | G | rascunho |
| 0044 | `unidades-agendamento` | Escolha de unidade no agendamento, disponibilidade e agendas por unidade | 0012, 0014, 0015, 0018, 0043 | 0045, 0048, 0050 | G | rascunho |
| 0045 | `caixa-controle` | Caixa por unidade e dia, lançamentos, mensalidades automáticas, fechamento e ajuste (habilitadora) | 0022, 0043 | 0044, 0048, 0050 | G | rascunho |
| 0046 | `caixa-recebimento-atendimento` | Registro do recebimento do atendimento (app do barbeiro e web) e pendências | 0014, 0018, 0019, 0045 | 0047, 0048 | M | rascunho |
| 0047 | `despesas-gestao` | Categorias, despesas, recorrência mensal e pagamento com saída no caixa | 0043, 0045 | 0046, 0048 | M | rascunho |
| 0048 | `produtos-estoque` | Produtos, movimentações, saldo por unidade e alerta de estoque mínimo | 0043 | 0044, 0045, 0046, 0047 | M | rascunho |
| 0049 | `produtos-venda` | Venda de produto no balcão com baixa de estoque e entrada no caixa | 0045, 0048 | 0050 | M | rascunho |
| 0050 | `fidelidade-carimbos` | Programa de carimbos: regra, acúmulo por evento e cartão do cliente (web) | 0006, 0019 | 0044 a 0049 | M | rascunho |
| 0051 | `fidelidade-resgate` | Cartão no app e resgate da recompensa ao agendar | 0014, 0015, 0050 | 0052 | M | rascunho |
| 0052 | `paineis-resultado` | Resultado do período: receitas menos despesas e comissões | 0027, 0030, 0045, 0047 | 0051 | M | rascunho |
| 0053 | `paineis-historicos` | Séries mensais, comparativos e comparativo entre unidades, com fotografia mensal | 0027, 0028, 0043 | 0054 | M | rascunho |
| 0054 | `paineis-operacao-clientes` | Ocupação, ociosidade, cancelamentos e ausências, clientes e retenção | 0014, 0019, 0023, 0028, 0044 | 0053 | M | rascunho |

Execução sempre sequencial pela iteração contínua "sequência do mapa"; "Paralelo com" só indica o que não depende entre si.

**Tamanho:** o mapa tem 12 specs, dois acima do teto de 10 do skill; o corte por tema (unidades, caixa, despesas, estoque e venda, fidelidade, painéis) mantém decisão e risco próprios em cada spec. Passam de cerca de 8 requisitos Must: 0045 (9) e 0046 (8, no limite) e as demais entre 7 e 9, boa parte por requisitos transversais. A 0054 reúne dois painéis e a 0043 e a 0044 tocam muitas telas; o `refine-spec` pode dividi-las.

## 4. Dependências

```mermaid
graph TD
  F14[Fases 1 a 4] --> S0043
  S0043 --> S0044
  S0043 --> S0045
  S0043 --> S0048
  S0045 --> S0046
  S0045 --> S0047
  S0043 --> S0047
  S0045 --> S0049
  S0048 --> S0049
  F14 --> S0050
  S0050 --> S0051
  S0045 --> S0052
  S0047 --> S0052
  F14 --> S0053
  S0043 --> S0053
  S0044 --> S0054
  F14 --> S0054
```

## 5. Rastreabilidade do prompt

| Item do prompt (ROADMAP e contexto §8) | Spec |
| --- | --- |
| Múltiplas unidades | 0043 (cadastro) e 0044 (agendamento por unidade) |
| Controle de caixa | 0045 (estrutura) e 0046 (recebimento do atendimento) |
| Gestão de despesas | 0047 |
| Estoque e produtos | 0048 (estoque) e 0049 (venda) |
| Programa de fidelidade | 0050 (regra e carimbos) e 0051 (cartão e resgate no app) |
| Painéis avançados | 0052 (resultado), 0053 (históricos) e 0054 (operação e clientes) |
| Gestão de comissões | já entregue na Fase 3 (0029 e 0030); consumida em 0052 |

## 6. Backlog (candidatas não criadas)

| Candidata | Por que ficou de fora | Quem decide |
| --- | --- | --- |
| Administrador de unidade (acesso restrito à filial) | Decidido: o administrador vê todas as unidades | Bruno Lucildo |
| Clientes, serviços e planos por unidade | Premissa: da barbearia, compartilhados | Bruno Lucildo |
| Transferência de estoque entre unidades | Não pedida | Bruno Lucildo |
| Rateio de despesas gerais entre unidades | Não pedido | Bruno Lucildo |
| Baixa de estoque por serviço (ficha técnica) | Decidido: sem consumo por serviço | Bruno Lucildo |
| Comissão sobre produtos vendidos | Decidido: sem comissão sobre produtos | Bruno Lucildo |
| Fornecedores, pedido de compra e nota fiscal de entrada | Não pedidos | Bruno Lucildo |
| Código de barras e leitura por câmera | Não pedido | Bruno Lucildo |
| Pontos por valor, catálogo de recompensas e desconto percentual | Decidido: cartão de carimbos com serviço gratuito | Bruno Lucildo |
| Campanhas, aniversariante, indicação e mensagem a inativos | Não pedidos | Bruno Lucildo |
| Venda de produto no app e pagamento online | O app não processa pagamento | Bruno Lucildo |
| Gorjetas e descontos negociados no balcão | Não pedidos | Bruno Lucildo |
| Conciliação bancária e integração com maquininhas | Não pedidas | Bruno Lucildo |
| Contabilidade, imposto e custo de mercadoria vendida no resultado | Fora do produto | Bruno Lucildo |
| Previsões, metas e alertas nos painéis | Não pedidos | Bruno Lucildo |
| Exportação de relatórios e painéis para arquivo | Não pedida | Bruno Lucildo |
| Notificações ao administrador (estoque mínimo, despesas a vencer) | Sem tipos de notificação do administrador definidos | Bruno Lucildo |
| Reagendar para outra unidade | Não pedido | Bruno Lucildo |

## 7. Perguntas abertas

| Pergunta | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Clientes, serviços, planos e assinaturas serem da barbearia (compartilhados entre unidades) e comissão e cobranças serem da barbearia (premissas das 0043 e 0044) | modelo de dados | Não | Bruno Lucildo |
| Mensalidades entrarem no caixa da unidade padrão (0045) e despesas gerais ficarem na unidade padrão (0047) | caixa e resultado | Não | Bruno Lucildo |
| Cliente inativo após 60 dias; ocupação sobre a jornada configurada; retenção por início e fim do período (premissas da 0054) | definições | Não | Bruno Lucildo |
| Histórico de MRR a partir da primeira fotografia (0053) | dados | Não | Bruno Lucildo |
| Cliente ausente consome a recompensa de fidelidade; recompensa só vale para o serviço configurado (0051) | regra | Não | Bruno Lucildo |

## 8. Ajustes pendentes em specs anteriores

- **0011, 0012, 0014, 0015, 0018 (Fase 2):** passam a considerar a unidade (aditivo, feito na 0044).
- **0007 (Fase 1):** o profissional passa a ter unidade (feito na 0043, com migração retroativa).
- **0019 (Fase 2) e 0024 (Fase 3):** o resgate de fidelidade (0051) segue o mesmo padrão de reserva de "usar plano".
- **0035 (Fase 4):** a anonimização inclui o cartão de fidelidade e as vendas com cliente.
- **`ROADMAP.md`:** o A DEFINIR "unidades versus barbearias" é fechado pela 0043; **`BUSINESS.md`:** registrar a decisão.

## Resultado do refine-spec (2026-12-22)

Specs 0043 a 0054 refinadas (continuam em rascunho). A seção 7 acima está desatualizada: há **3 perguntas bloqueantes**: **0045 R3** (mensalidade com a unidade padrão sem caixa aberto; sugestão: ficar pendente e entrar no próximo caixa), **0052 R1/R4** (comissão em período que não é de meses inteiros e sua atribuição a uma unidade) e **0053 R1/R5** (indicadores comparáveis entre unidades; sugestão: só atendimentos concluídos). Requisitos novos: 0043 R11, 0044 R11, 0048 R11. Divergências: 0024 precisa de ajuste aditivo para plano e recompensa no mesmo agendamento (0051), e a comissão do item resgatado (0030).
