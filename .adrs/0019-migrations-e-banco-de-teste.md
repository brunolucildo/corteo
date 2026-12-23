# 0019 — Migrations e contêiner próprio de teste

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
`DEVELOPMENT.md` §6 e `TESTING.md` §4 deixaram `A DEFINIR` quem aplica as migrations e como o banco sobe nos testes. A restrição de exclusão da agenda (ADR 0009) e a RLS (ADR 0004) exigem SQL escrito à mão. Registrado como **premissa não confirmada**.

## Decisão
1. **Aplicação:** `drizzle-kit migrate` (`pnpm db:migrate`, que lê o `DATABASE_URL` do `.env`; a partir da spec 0002 lê o `DATABASE_ADMIN_URL`, ver nota ao final), manual no local e como passo do CI antes do E2E. A API **não** aplica migrations ao subir.
2. **Migration inicial** `0000_extensao_btree_gist`: SQL customizado (`CREATE EXTENSION IF NOT EXISTS btree_gist`), pré-requisito da restrição de exclusão da agenda. O esquema do Drizzle (`apps/api/src/infrastructure/esquema/index.ts`) ainda está vazio.
3. **Reversão manual:** o Drizzle Kit não gera "down"; cada migration tem o SQL de reversão em `apps/api/drizzle/REVERSAO.md`, executado e conferido à mão.
4. **Banco de teste:** o banco de desenvolvimento do `docker-compose.yml` **não** é usado pelos testes de integração. Cada arquivo `*.integration.spec.ts` sobe o **próprio contêiner** PostgreSQL 18 com testcontainers, aplica as migrations nele (migrator do `drizzle-orm`) e o derruba ao final. O E2E, por outro lado, usa o banco do compose (`pnpm db:up`).
5. **Convenção:** `*.integration.spec.ts` = exige Docker e roda só em `pnpm test:integration` (`vitest.integration.config.ts`, sem paralelismo entre arquivos).

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| API aplica migrations no boot | zero passo manual | corrida entre instâncias; mascara erro | aplicar como passo explícito |
| `drizzle-kit push` | rápido | não deixa histórico nem SQL à mão | exigimos migrations versionadas |
| Banco compartilhado entre testes | mais rápido | testes interferem entre si | isolamento por contêiner |
| SQL de reversão automático (down) | menos trabalho manual | o Drizzle Kit não oferece | reversão manual documentada |
| Banco em memória | sem Docker | não prova PostgreSQL real | `TESTING.md` §1 |

## Consequências
- Positivas: testes de integração isolados e fiéis ao PostgreSQL real; migrations rastreáveis.
- Negativas: suíte de integração exige Docker e é mais lenta (subida do contêiner por arquivo); reversão manual pode ser esquecida.
- Impacto em código, operação e time: toda migration nova atualiza `REVERSAO.md`; a aplicação em ambiente de demonstração fica para a spec de infraestrutura (hospedagem `A DEFINIR`).

> **Nota (2026-12-22, spec 0002, sem mudar a decisão):** a ordem de comandos passou a ser `pnpm db:up` → `pnpm db:papeis` → `pnpm db:migrate` (ADR 0020). `db:migrate` usa `DATABASE_ADMIN_URL` (papel `corteo_admin`), e os testes de integração usam o helper único `apps/api/test/ambiente-banco.ts` (contêiner → papéis com senha aleatória → migrations como administrativo → conexão da aplicação), em vez de aplicar as migrations por conta própria.
