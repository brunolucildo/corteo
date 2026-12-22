# 0007 — Drizzle como ORM

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O backend em NestJS precisa de acesso a dados e migrations. A agenda e a RLS exigem SQL manual.

## Decisão
Usar **Drizzle** como ORM e ferramenta de migrations.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Prisma (recomendação inicial) | mais reconhecido; boa experiência de desenvolvimento | mais abstração | escolha do responsável |
| TypeORM | entidades com decorators | tende a vazar para o domínio | não escolhido |

## Consequências
- Positivas: mais próximo do SQL, útil para restrição de exclusão e RLS.
- Negativas: ecossistema menor que o do Prisma.
- Impacto em código, operação e time: o ORM vive só na `infrastructure` (ADR 0003).
