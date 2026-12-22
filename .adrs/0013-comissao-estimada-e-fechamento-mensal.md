# 0013 — Comissão estimada e fechamento mensal

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O responsável quer mostrar a administrador e a barbeiro a estimativa de recebimento do mês. O sistema não conhece o pagamento de serviços avulsos (só assinaturas são cobradas pelo app). No contexto inicial, comissões estavam na Fase 5.

## Decisão
- A comissão entra **junto com a Fase 3**.
- Ao concluir um atendimento, entra na estimativa do barbeiro **preço fixo do serviço × percentual**. O percentual é **por barbeiro**, com **exceção por serviço**.
- Em atendimentos por **plano**, a mensalidade é **rateada entre os barbeiros pelo número de atendimentos concluídos no mês**, e cada um recebe seu percentual sobre a sua parte.
- No fim do mês, o administrador pode marcar o período como **"pago"** (fechamento).

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Fase 5, como no contexto inicial | menos escopo no MVP | adia o que o responsável descreveu | decisão do responsável |
| Percentual só por barbeiro | mais simples | sem exceção por serviço | decisão do responsável |
| Valor por uso (mensalidade ÷ usos incluídos) | cálculo direto | exige plano com limite de usos | decisão do responsável |

## Consequências
- Positivas: o cálculo depende só de dados que o sistema conhece.
- Negativas: a estimativa pode divergir do que realmente foi pago.
- Impacto em código, operação e time: módulo `financeiro` ouve o evento "atendimento concluído"; pendências de arredondamento, plano sem limite e atendimentos após o fechamento em `BUSINESS.md` 6.5.
