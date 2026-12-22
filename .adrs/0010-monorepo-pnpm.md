# 0010 — Monorepo com pnpm

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
Três aplicações em TypeScript (web, mobile e API) compartilham contratos.

## Decisão
**Monorepo** com **pnpm workspaces**: `apps/web`, `apps/mobile`, `apps/api` e `packages/*`.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Repositórios separados | independência | contratos duplicados ou publicados à parte | escolha do responsável |

## Consequências
- Positivas: contratos e tipos compartilhados.
- Negativas: o Expo em monorepo pode exigir configuração extra.
- Impacto em código, operação e time: nomes dos pacotes A DEFINIR.
