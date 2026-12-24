# QA — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, os scripts e o CI do repositório.
> **Status:** esqueleto implementado (spec 0001); comandos abaixo executados em 2026-12-22
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> As ferramentas e versões desta página são **premissas não confirmadas** até os ADRs 0016 a 0020 serem aceitos. Se um comando divergir do repositório, vale o `package.json` raiz.

## 1. Baseline

Medido em 2026-12-22 (Windows 11, Node 24.20.0): esqueleto da spec 0001, atualizado em 2026-12-23, com o código da spec 0014:

| Suíte | Comando | Resultado |
| --- | --- | --- |
| Unitário e de app (sem Docker) | `pnpm test` | 1039 testes (852 em `apps/api`, 53 em `apps/web`, 61 em `packages/cliente-api` e 73 em `apps/mobile`), todos passando (spec 0014) |
| Integração (exige Docker) | `pnpm test:integration` | 515 testes, todos passando (spec 0014) |
| E2E Playwright (chromium) | `pnpm test:e2e` | 234 testes (API, web e cliente em modo `corpo`), todos passando (spec 0014) |

Cobertura e tempo de CI não foram medidos. `QUALITY.md` não existe e deve nascer quando houver a primeira medição de cobertura.

## 2. Pré-requisitos

| Item | Versão usada | Observação |
| --- | --- | --- |
| Node.js | 24.20.0 (`engines`: `>=24`; `engineStrict` em `pnpm-workspace.yaml`) | |
| pnpm | 12.18.0 (campo `packageManager`) | |
| Docker | 29.10.1 | necessário para `db:up`, integração e E2E |
| PostgreSQL | 18, pela imagem `postgres:18-alpine` do `docker-compose.yml` | não instale localmente |
| Playwright | `@playwright/test` ^1.66.1, navegador chromium | `pnpm exec playwright install chromium` |

Ferramentas e versões: ADR 0016 (`proposto`).

## 3. Gates obrigatórios (na ordem em que rodam)

| # | Gate | Quando | Comando | O que prova | Origem |
| --- | --- | --- | --- | --- | --- |
| 1 | Lint e formatação nos arquivos em stage | antes de commitar (Husky `pre-commit` → `pnpm exec lint-staged`) | automático no `git commit` | padrão de código | R5A e R7A3 |
| 2 | Lint, formatação, tipos e build | antes de mesclar (CI) | `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` | o projeto compila sem erros de tipo | R5B |
| 3 | E2E com Playwright | antes de mesclar (CI) | `pnpm test:e2e` (exige `pnpm db:up`, `pnpm db:papeis` e migrations aplicadas) | fluxos críticos de web e API | R5A e R5B |

`pnpm test:e2e` gera o cliente, faz o build da API e da web e roda o Playwright, que sobe a API, uma segunda API com banco inalcançável e a web (`playwright.config.ts`).

**Fora do gate de merge** (decisão G4, 2026-12-22):

| Comando | O que roda | Docker |
| --- | --- | --- |
| `pnpm test` | testes unitários e de app (`*.spec.ts`, exceto os de integração) | não |
| `pnpm test:integration` | testes `*.integration.spec.ts`, com PostgreSQL real em contêiner próprio | sim |
| `pnpm deps:verificar` | regras de dependência de `ARCHITECTURE.md` §5.2 (dependency-cruiser) | não |
| `pnpm deps:verificar:prova` | prova que a verificação detecta violação | não |
| `pnpm verificar:contrato` | prova que mudar o OpenAPI quebra o typecheck da web e do app | não |
| `pnpm test:all` | `test`, `test:integration` e `test:e2e` em sequência, parando na primeira falha | sim |

**Convenção:** arquivo `*.integration.spec.ts` = exige Docker; só roda em `pnpm test:integration`. `*.spec.ts` comum roda sem Docker.

**Decisão do responsável (G4, 2026-12-22):** o gate de merge é **somente** os três acima.

> **Risco registrado:** sem esses testes no gate, regras de domínio, a RLS e a restrição de exclusão da agenda só são protegidas se alguém rodar a suíte. Reavaliar agora que o CI existe.
> **Risco da spec 0002:** os testes que provam o isolamento entre barbearias (`TESTING.md` §4.3) rodam em `pnpm test:integration`, no job `complementar` (`continue-on-error`), **fora do gate de merge**. Um PR que quebre a RLS ainda pode ser mesclado com os três gates verdes; o responsável deve conferir o job `complementar` antes de mesclar. Decisão de promovê-lo ao gate: do responsável.
> **Risco da spec 0003:** os testes de **concorrência** (duas renovações simultâneas, cadastros simultâneos, 40 reservas paralelas do limite) e de **isolamento entre contas** (sessões filtradas por `conta_id`, sessão alheia 404) também rodam em `pnpm test:integration`, no job `complementar`, **fora do gate**; o E2E do gate cobre os mesmos fluxos pela API e pela web, mas sem as corridas. Confira o job `complementar` antes de mesclar. Os valores medidos por suíte estão na tabela acima (medidos então: 183 unitários e de app, 104 integração, 56 E2E).

> **CI (`.github/workflows/ci.yml`):** o job `gate` roda lint, `format:check`, `typecheck`, `build`, `db:papeis`, `db:migrate` e `test:e2e` com PostgreSQL como serviço (`DATABASE_URL` do papel `corteo_app` e `DATABASE_ADMIN_URL` do papel `corteo_admin`, fictícias); o job `complementar` (`continue-on-error`, informativo, **não deve ser exigido** na proteção de branch) roda `deps:verificar`, `test` e `test:integration`. Detalhes em `INFRASTRUCTURE.md`. A prova de que o CI funciona só existe com o PR aberto; condições do plano gratuito do GitHub Actions continuam a conferir.

## 4. Como subir o ambiente

Passo a passo completo em `DEVELOPMENT.md` §0. Resumo:

```
pnpm install
cp .env.example .env      # troque os placeholders
pnpm db:up                # PostgreSQL 18 via Docker Compose
pnpm db:papeis            # papéis corteo_app e corteo_admin (antes das migrations)
pnpm db:migrate           # como corteo_admin (DATABASE_ADMIN_URL)
pnpm --filter @corteo/api run build && pnpm --filter @corteo/api run start
pnpm --filter @corteo/web run dev
```

Ordem obrigatória: `db:up` → `db:papeis` → `db:migrate`. Um `.env` criado antes da spec 0002 precisa ser refeito a partir de `.env.example` (nova `DATABASE_ADMIN_URL`; `DATABASE_URL` passa a usar `corteo_app`). Para criar uma barbearia: `pnpm --filter @corteo/api run barbearia:criar --nome <nome> --fuso <IANA>`. Para o primeiro administrador (a conta precisa já estar cadastrada): `pnpm --filter @corteo/api run vinculo:criar-administrador --email <e-mail> --codigo <código>`. O app mobile roda com `pnpm --filter @corteo/mobile run android` (`DEVELOPMENT.md` §0.0).

## 5. Checklist manual

*Origem: modelo — aprovado no G4. Só os itens que se aplicam a este tipo de projeto (web, app mobile e API).*

**Web (administração e acesso do cliente)**
- [ ] Responsividade nas larguras principais.
- [ ] Navegação por teclado e foco visível; contraste (alvo WCAG AA).
- [ ] Tema claro e tema escuro.
- [ ] Estados: vazio, carregando e erro.
- [ ] Console do navegador sem erros.

**App mobile (cliente e barbeiro)**
- [ ] Android e iOS (aparelho ou emulador), em telas pequenas e grandes.
- [ ] Tema claro e escuro; estados vazio, carregando e erro.
- [ ] Permissão e recebimento de notificação push (Fase 2 em diante).
- [ ] Roteiro específico da spec, no plano (0010: `.plans/0010-app-esqueleto-login-plan.md` §6). **Ainda não executado; iOS não verificado (sem macOS).**
- [ ] Agendamento pelo cliente (0015): roteiro do plano executado no emulador Android (TalkBack e iOS não verificados; evidência no plano).
- [ ] Tempo real (0013): stream em partes, ao vivo, rede cortada e devolvida, segundo plano executados no emulador Android; retorno do segundo plano, reinício da API e iOS pendentes (evidência no plano).

**API**
- [ ] Resposta de erro no formato definido em `API.md`.
- [ ] Rota protegida recusa chamada sem sessão e sem permissão.
- [ ] Uma barbearia não enxerga dados de outra (coberto por `pnpm test:integration`, `TESTING.md` §4.3; rode-o antes de mesclar).

## 6. Dívidas de QA conhecidas

- E2E do app mobile nativo não é coberto pelo Playwright; apenas testes de componente por ora (decisão revisável na Fase 4).
- Meta numérica de cobertura em `domain` e `application` existe, mas o valor é A DEFINIR.

## 7. Template de evidência

```markdown
## Evidência — <spec/slug>
- Data:
- Ambiente (local / demonstração):
- Passos executados:
- Resultado observado:
- Capturas ou logs (sem dados pessoais):
```

## 8. Template de bug

```markdown
## Bug — <título>
- Onde (web / mobile / api):
- Passos para reproduzir:
- Esperado:
- Observado:
- Evidência (sem dados pessoais):
- Barbearia (tenant) afetada, se aplicável:
```

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Gate de commit: lint e formatação | decidido | R5A, 2026-12-22 | fluxo de commit | — |
| Gate de merge: lint, tipos, build | decidido | R5B, 2026-12-22 | CI | — |
| Gate de merge: E2E Playwright | decidido (reconfirmado) | R5A e G4 do bloco 2, 2026-12-22 | CI | — |
| Unitários, integração e verificação de dependências **fora** do gate de merge | decidido (com risco registrado) | G4 do bloco 2, 2026-12-22 | qualidade do domínio | — |
| Comandos de todos os gates | decidido (implementado na spec 0001; ver §3) | R5A e spec 0001 | `implement-me` | — |
| Ferramenta de CI: GitHub Actions | decidido (condições do plano gratuito a conferir) | quiz da Fase 1, 2026-12-22 | gates | — |
| Desenho do pipeline (job `gate` e job `complementar`) | premissa não confirmada (ADR 0016) | spec 0001 | merge | Bruno Lucildo |
| Docker Compose no desenvolvimento local | sugestão aprovada | R3b, 2026-12-22 | ambiente | — |
| Pré-requisitos e versões (§2) | premissa não confirmada (ADR 0016) | spec 0001 | onboarding | Bruno Lucildo |
| Convenção `*.integration.spec.ts` = exige Docker | premissa não confirmada (ADR 0019) | spec 0001 | scripts | Bruno Lucildo |
