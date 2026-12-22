# 0008 — pg-boss para jobs agendados

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
É preciso executar rotinas duráveis: lembretes, cobranças, inadimplência e expiração de créditos. O contexto inicial diz "Redis, quando necessário", e o orçamento é só gratuito.

## Decisão
Usar **pg-boss**, fila de jobs no próprio PostgreSQL.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| BullMQ com Redis | padrão comum no ecossistema Node | exige um Redis gratuito | escolha do responsável |
| Agendador em memória | mais simples | perde tarefas em reinício | não durável |

## Consequências
- Positivas: sem serviço extra; jobs no mesmo banco.
- Negativas: carga adicional no PostgreSQL.
- Impacto em código, operação e time: Redis fica A DEFINIR (`ARCHITECTURE.md`).
