# 0018 — Organização do monorepo

- **Status:** proposto
- **Data:** 2026-12-22
- **Nota (2026-12-23):** `apps/mobile` foi antecipado para a Fase 1 (spec 0010, ADR 0032); o trecho abaixo sobre a Fase 4 está superado.

## Contexto
O ADR 0010 decidiu monorepo pnpm, com os nomes dos pacotes `A DEFINIR`. A spec 0001 criou o esqueleto e precisou escolher nomes e locais. Registrado como **premissa não confirmada**.

## Decisão
- `apps/api` (`@corteo/api`, NestJS) e `apps/web` (`@corteo/web`, Next.js); `apps/mobile` fica para a Fase 4.
- `packages/cliente-api` (`@corteo/cliente-api`): cliente tipado gerado do OpenAPI da API. Os arquivos gerados (`apps/api/openapi.json` e `packages/cliente-api/src/gerado/`) **não são versionados**; são recriados por `pnpm cliente:gerar` (parte de `typecheck`, `build` e `test:e2e`).
- `e2e/` na **raiz**, com `playwright.config.ts` na raiz: os testes cobrem API e web juntas e não pertencem a um app só.
- Pastas técnicas em inglês (`shared`, `infrastructure`), em linha com o vocabulário técnico de `DEVELOPMENT.md` §2. `apps/api/src/saude/` (a rota de saúde) fica fora dos nove módulos; `apps/api/src/modules/` fica vazio até a spec 0003.
- **ESM** em todo o monorepo (`"type": "module"`, imports com extensão `.js` na API).
- Scripts de raiz executados por `scripts/*.mjs` com o mesmo pnpm que iniciou o processo, sem shell, para funcionar no Windows com pnpm instalado via npm.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Commitar o OpenAPI e o cliente gerados | revisão de diff do contrato | diffs grandes; risco de ficar desatualizado | gerar sempre no build e provar a coerência em `verificar:contrato` |
| E2E dentro de `apps/web` | menos pastas | API e web misturadas | testes cruzam os dois apps |
| `packages/contratos` ou `shared` | nome genérico | mistura contrato e cliente | `cliente-api` diz o que é |
| CommonJS | compatível com mais libs | convive mal com ESM de Next, Vitest e outras | ESM é o padrão atual |
| Scripts de raiz com `pnpm -r` direto | menos arquivos | `pnpm` aninhado pelo shell falha no Windows | `scripts/*.mjs` |

## Consequências
- Positivas: fronteiras claras; contrato único (API → OpenAPI → cliente) que quebra a compilação da web quando muda (`pnpm verificar:contrato`).
- Negativas: o cliente gerado precisa existir antes do typecheck (já embutido nos scripts); `typescript-eslint` e Next exigem cuidado com ESM.
- Impacto em código, operação e time: novos pacotes entram em `packages/*`; a spec do mobile (Fase 4) precisa adaptar Expo ao workspace (consequência negativa já listada no ADR 0010).
