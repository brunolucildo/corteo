# 0027 — Dinheiro em inteiro de centavos

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A spec 0006 é a primeira com valor monetário (preço do serviço), e a mesma representação valerá para cobranças, planos e comissão. O responsável decidiu em 2026-12-22 (quiz da Fase 1) que dinheiro é inteiro de centavos em BRL; este ADR registra como isso se aplica no banco, no contrato e na web.

## Decisão
1. **Banco:** coluna `integer` com o sufixo `_centavos` (ex.: `preco_centavos`), com `CHECK` de sinal. Nada de `float`, `numeric` ou `money`.
2. **Contrato:** número inteiro em JSON, com o sufixo `Centavos` (ex.: `precoCentavos`). A API não converte texto nem arredonda: decimal, texto ou fora da faixa é `400`.
3. **Moeda:** sempre BRL; não há coluna de moeda.
4. **Web:** só a borda converte, em `apps/web/componentes/dinheiro.ts`: o texto em reais vira centavos sem passar por ponto flutuante (`lerReais`) e a exibição usa `Intl.NumberFormat` (`formatarReais`).
5. **Preço do serviço:** de 0 a 10.000.000 centavos (premissa não confirmada: zero é aceito e o teto é R$ 100.000,00).

A regra de **arredondamento** (comissão e rateio) **não** é decidida aqui: segue A DEFINIR para a Fase 3.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| `numeric(12,2)` | legível em reais no banco | chega como texto no `pg`; conversões em cada camada | inteiro é exato e simples |
| Ponto flutuante | nenhum | erro de representação em somas | proibido pela spec |
| Tipo `money` do PostgreSQL | formatação pronta | depende do locale do servidor | portabilidade |

## Consequências
- Positivas: somas exatas; um só formato de ponta a ponta.
- Negativas: `integer` limita uma coluna a cerca de R$ 21 milhões (totais agregados podem exigir `bigint`); todo cliente precisa formatar; percentuais exigirão a regra de arredondamento.
- Impacto: migration `0009`; `API.md`, `DATA.md` §5 e §9; specs da Fase 3.
