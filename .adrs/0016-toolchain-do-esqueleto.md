# 0016 — Toolchain do esqueleto (testes, lint, tipos, contrato, dependências, logger)

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
A spec 0001 criou o esqueleto do monorepo e deixou as escolhas de ferramenta como não bloqueantes e reversíveis (`A DEFINIR` em `QA.md`, `TESTING.md`, `OBSERVABILITY.md`, `ARCHITECTURE.md` e `API.md`). Elas foram feitas como **premissa não confirmada**; este ADR as registra com versões efetivamente instaladas. Só passa a `aceito` com a decisão explícita do responsável.

## Decisão
Adotar, no esqueleto, o conjunto abaixo (versões de `package.json` e do ambiente em 2026-12-22):

| Área | Escolha |
| --- | --- |
| Ambiente | Node 24.20.0, pnpm 12.18.0 (`packageManager`), Docker 29.10.1 |
| Banco local e de teste | PostgreSQL 18 (`postgres:18-alpine`), driver `pg` 8 |
| Testes unitário e de integração | Vitest 5 com `unplugin-swc` (metadados de decorators do NestJS) |
| Contêiner de teste | `testcontainers` e `@testcontainers/postgresql` 12 |
| E2E | Playwright (chromium) |
| Lint e formatação | ESLint 10 (flat config) com `typescript-eslint` 8 e Prettier 3 |
| TypeScript | 6.0.3 (`~6.0.3`), por exigência de peer do `typescript-eslint` |
| Hooks | Husky 9 com lint-staged 17 |
| Regras de dependência | dependency-cruiser 18 (`.dependency-cruiser.cjs`) |
| Logger | logger JSON próprio (`LoggerJson`), sem biblioteca |
| Contrato | `@nestjs/swagger` 12 (gera `openapi.json`), `openapi-typescript` 7 e `openapi-fetch` 0.17 (cliente em `packages/cliente-api`) |
| Gerenciador | pnpm 12 com `allowBuilds` explícito em `pnpm-workspace.yaml` |

**Política supply-chain.** O pnpm 12 aplica idade mínima de lançamento às dependências. Para pacotes recém-publicados que o projeto precisou instalar, o pnpm gerou `minimumReleaseAgeExclude` em `pnpm-workspace.yaml`, com versões exatas: `@nestjs/common@12.7.6`, `@nestjs/core@12.7.6`, `@nestjs/platform-express@12.7.6`, `@nestjs/testing@12.7.6` e `@nestjs/swagger@12.2.0`. Essas exceções são pontuais e devem ser **removidas** quando as versões ganharem idade suficiente; nenhuma nova exceção entra sem registro aqui. `allowBuilds` autoriza só `@swc/core`; `esbuild`, `protobufjs`, `ssh2`, `cpu-features` e `@scarf/scarf` ficam desligados de propósito. Há ainda `peerDependencyRules` permitindo `typescript` 6 para `openapi-typescript` (que declara `^5`; só gera tipos).

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Jest | muito difundido | ESM e TypeScript mais pesados; mais configuração | Vitest roda ESM nativamente e é mais rápido |
| Vitest sem SWC (esbuild) | menos dependência | não emite `emitDecoratorMetadata`, quebra a injeção do NestJS | SWC resolve os metadados |
| Biome em vez de ESLint + Prettier | uma ferramenta só | menos regras e ecossistema de TypeScript | preferência por ecossistema estável |
| TypeScript 5.x | compatível com `openapi-typescript` | o peer do `typescript-eslint` pediu 6 | evitar override de peer no lint |
| pino/winston para log | recursos prontos | dependência extra; aceita objetos arbitrários (risco de dado pessoal) | o logger próprio só aceita escalares explícitos |
| Nx, Turborepo | cache e orquestração | complexidade para 3 pacotes | pnpm workspaces bastam (ADR 0010) |
| eslint-plugin-boundaries | integrado ao lint | menos relatório de ciclos e prova | dependency-cruiser cobre ciclos e camadas |
| Mock/SQLite em vez de testcontainers | mais rápido | não prova PostgreSQL real (RLS, exclusão) | `TESTING.md` §1 exige banco real |

## Consequências
- Positivas: reprodutibilidade (versões registradas e `packageManager` fixo); lint e tipos idênticos no commit e no CI; supply-chain com exceções explícitas e auditáveis.
- Negativas: TypeScript 6 e pnpm 12 são recentes; ferramentas podem exigir overrides de peer; `minimumReleaseAgeExclude` precisa de limpeza posterior; o logger próprio é pequeno e terá de crescer (níveis, redação).
- Impacto em código, operação e time: scripts de raiz via `scripts/*.mjs` (ADR 0018); `engineStrict` em `pnpm-workspace.yaml` exige Node >= 24; trocar qualquer ferramenta acima é reversível, mas exige atualizar `QA.md` e o CI.
