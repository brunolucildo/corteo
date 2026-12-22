# 0009 — Restrição de exclusão no PostgreSQL contra conflito de agenda

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O contexto §5.1 exige "proteção contra agendamentos simultâneos conflitantes".

## Decisão
Garantir a não sobreposição de agendamentos **por profissional** com uma **restrição de exclusão** no PostgreSQL, dentro de transação.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Lock na aplicação (advisory lock) | funciona | a garantia fica no código | menor garantia |

## Consequências
- Positivas: o banco recusa sobreposição mesmo com requisições simultâneas.
- Negativas: SQL manual na migration do Drizzle; o caso "qualquer profissional disponível" precisa de tratamento na aplicação (a definir na spec).
- Impacto em código, operação e time: bloqueia a spec de agendamento até o modelo de intervalos estar definido.
