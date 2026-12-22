# 0014 — Anonimização no pedido de exclusão (LGPD)

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
A LGPD é obrigatória desde o início. O contexto §5.3 diz que o cancelamento de assinatura não apaga o histórico, e o produto mantém histórico financeiro.

## Decisão
Quando o titular pedir exclusão, **anonimizar** os dados pessoais e **manter** os registros de histórico e financeiro.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Exclusão total | simples de explicar | conflita com manter histórico financeiro | escolha do responsável |

## Consequências
- Positivas: preserva o histórico sem identificar a pessoa.
- Negativas: o modelo precisa separar dados pessoais de registros históricos.
- Impacto em código, operação e time: prazos de retenção e base legal A DEFINIR (`COMPLIANCE.md`); validar com profissional jurídico.
