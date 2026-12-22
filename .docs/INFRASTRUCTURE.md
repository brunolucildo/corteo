# INFRASTRUCTURE — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, a configuração de infraestrutura no repositório.
> **Status:** ambiente local e CI implementados (spec 0001); hospedagem não definida
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Restrições

- **Somente planos gratuitos** (R2, 2026-12-22). Limites e condições mudam: **a conferir** em cada provedor.
- Projeto de portfolio, sem uso profissional, sem prazo, desenvolvido por uma pessoa.

## 2. Ambientes (aprovado em R5B)

| Ambiente | Descrição | Como sobe |
| --- | --- | --- |
| Local | desenvolvimento, com Docker Compose (sugestão aprovada, R3b) | `pnpm db:up` (PostgreSQL 18); passo a passo em `DEVELOPMENT.md` §0 |
| Demonstração | **um** ambiente publicado, para mostrar o portfolio | A DEFINIR |

Não há staging separado.

## 3. Hospedagem

> ⚠ A DEFINIR: hospedagem de web, API e PostgreSQL (adiada para a spec de infraestrutura) — impacto: custo, backup e viabilidade do SSE — dono: Bruno Lucildo

## 4. CI/CD

- O repositório está no **GitHub**, acesso por HTTPS: `https://github.com/brunolucildo/corteo.git`, branch `main` (confirmado em 2026-12-22).
- Os gates de merge (lint, tipos, build e E2E) devem rodar em CI (`QA.md`).

> **Decidido (2026-12-22):** ferramenta de CI é o GitHub Actions (ver `QA.md`).
### Pipeline (`.github/workflows/ci.yml`; premissa não confirmada, ADR 0016)

- **Gatilhos:** `pull_request` (sem filtro de branch base, para PRs encadeados) e `push` em `main`. Permissões mínimas (`contents: read`); `concurrency` cancela execuções antigas da mesma ref; actions fixadas por SHA.
- **Job `gate`** (gate de merge, `QA.md` §3; PostgreSQL 18 como serviço do job, Node 24, pnpm da `packageManager`): `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`, `pnpm db:migrate`, instalação do chromium e `pnpm test:e2e`. Em falha, publica `playwright-report/` e `test-results/` (7 dias).
- **Job `complementar`** (`continue-on-error`, informativo, **fora do gate**; não exija na proteção de branch): `pnpm deps:verificar`, `pnpm test` e `pnpm test:integration` (testcontainers).
- Os valores de banco do CI são fictícios e não secretos. Alterar a proteção de branch é decisão do responsável.

> ⚠ A DEFINIR: condições e limites do plano gratuito do GitHub Actions — a conferir no provedor — dono: Bruno Lucildo
> ⚠ A DEFINIR: estratégia de release e rollback do ambiente de demonstração — impacto: operação — dono: Bruno Lucildo

## 5. Variáveis de ambiente e segredos

Modelo em `.env.example` (copie para `.env`, ignorado pelo Git; nunca commite valores reais):

| Variável | Propósito | Usada por |
| --- | --- | --- |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | credenciais e nome do banco do Compose (`POSTGRES_PASSWORD` é obrigatória, sem padrão) | `docker-compose.yml` |
| `POSTGRES_PORTA` | porta do host do PostgreSQL (padrão 54329, para não colidir com um PostgreSQL local) | `docker-compose.yml` |
| `DATABASE_URL` | URL de conexão; deve refletir as quatro variáveis acima | API, `db:migrate`, E2E |
| `PORT` | porta da API (padrão 3000) | API |
| `WEB_ORIGEM` | única origem liberada no CORS (sem ela, nenhum cabeçalho CORS) | API |
| `NEXT_PUBLIC_API_URL` | URL da API embutida no build da web (padrão `http://localhost:3000`) | web |

O Compose publica o banco só em `127.0.0.1` e usa o volume nomeado `corteo_pgdata`. No CI, os mesmos nomes vêm do `env` do workflow, com valores fictícios.

> ⚠ A DEFINIR: onde ficam os segredos por ambiente (demonstração) — impacto: segurança — dono: Bruno Lucildo

## 6. Serviços externos

Mercado Pago, Resend, Supabase Storage e Expo: ver `INTEGRATIONS.md`.

## 7. Backup e continuidade

O contexto §7 exige rotinas de backup.

> ⚠ A DEFINIR: backup e restauração do PostgreSQL (dependem da hospedagem) — impacto: continuidade e LGPD — dono: Bruno Lucildo

## 8. Distribuição do app mobile

> ⚠ A DEFINIR: como o app é distribuído (lojas, build interno ou Expo); a publicação nas lojas pode envolver contas pagas, a conferir — impacto: Fase 4 — dono: Bruno Lucildo

## 9. Custos conhecidos

Nenhum custo previsto (só planos gratuitos). Contas de desenvolvedor das lojas, se a publicação for escolhida, ficariam fora desse orçamento.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Somente planos gratuitos | decidido | R2, 2026-12-22 | todas as escolhas | — |
| Ambientes: local mais um de demonstração | sugestão aprovada | R5B, 2026-12-22 | operação | — |
| Docker Compose no local | sugestão aprovada | R3b, 2026-12-22 | ambiente | — |
| GitHub, HTTPS, repositório `brunolucildo/corteo` | decidido | R7A1 e G5, 2026-12-22 | CI | — |
| Hospedagem | A DEFINIR (adiada) | R3b | custo e SSE | Bruno Lucildo |
| Pipeline de CI (`gate` e `complementar`) | premissa não confirmada (ADR 0016) | spec 0001 | merge | Bruno Lucildo |
| Release e rollback | A DEFINIR | R7A1 | operação | Bruno Lucildo |
| Lista de variáveis de ambiente (`.env.example`) e Compose com PostgreSQL 18 | premissa não confirmada (ADR 0016 e 0019) | spec 0001 | onboarding | Bruno Lucildo |
| Segredos por ambiente (demonstração) | A DEFINIR | R5B | segurança | Bruno Lucildo |
| Backup | A DEFINIR | contexto §7 | continuidade | Bruno Lucildo |
| Distribuição do app | A DEFINIR | R2 | Fase 4 | Bruno Lucildo |
