# AGENTS.md — Corteo

> Índice e regras para agentes de código e pessoas. Detalhes vivem em `.docs/`. Se o código divergir da documentação, o código vence; atualize `.docs/` na mesma mudança.

## 1. O que é o projeto

**Corteo** é uma plataforma de gestão para barbearias: agendamento online, profissionais, serviços, planos de assinatura, financeiro e estimativa de comissão. É composta por uma **web administrativa**, um **app mobile único** (Android e iOS, para clientes e barbeiros) e uma **API** em monólito modular, **multi-tenant** (várias barbearias isoladas).

- **Tipo:** projeto de portfolio, sem uso profissional, sem prazo, desenvolvido por uma pessoa, só com planos gratuitos.
- **Responsável:** Bruno Lucildo.
- **Estado atual:** documentação aprovada; **esqueleto da spec 0001 implementado** (monorepo pnpm, API NestJS com `GET /v1/saude`, web Next.js mínima, cliente OpenAPI gerado, Docker Compose, Husky, CI e E2E). Dos módulos, só `identidade-acesso`, `servicos`, `profissionais`, `clientes` e `agendamentos` (núcleo e horários disponíveis) foram implementados (os demais seguem pendentes); o app mobile existe como esqueleto (spec 0010: cadastro, login, entrada por código e início por papel; ADR 0032), com checklist executado em emulador Android (iOS não verificado). Remoto: `https://github.com/brunolucildo/corteo.git`, branch `main`. Spec 0002 implementada: núcleo da barbearia, RLS, dois papéis de banco, executor transacional e CLI. Spec 0003 implementada: cadastro, login, sessões, limite de tentativas e telas web de autenticação (módulo `identidade-acesso`). Spec 0004 implementada: recuperação de senha por e-mail (porta `EnviadorEmail`, captura em arquivo, adaptador Resend por HTTP sem envio real testado, telas web). Spec 0005 implementada: vínculos e papéis, `X-Barbearia` com guardas que negam por padrão, entrada por código, gestão de acessos, auditoria de acesso, CLI do primeiro administrador e telas web de barbearias e acessos. Spec 0006 implementada: categorias e serviços (módulo `servicos`), convenção de listagem, dinheiro em centavos e telas web do catálogo. Spec 0007 implementada: profissionais (módulo `profissionais`), conta associada como barbeiro, serviços executados e telas web. Spec 0008 implementada: jornada, intervalos, folgas, férias, ausências, bloqueios e disponibilidade configurada no fuso da barbearia (módulo `profissionais`, telas web; ADR 0030). Spec 0009 implementada: cadastro de clientes (módulo `clientes`), cadastro automático de quem entra por código, CPF mascarado, CLI de reconciliação e telas web (ADR 0031). Spec 0011 implementada: núcleo do agendamento na API (criar, cancelar, consultar e listar; restrição de exclusão, idempotência, tabela de eventos; módulo `agendamentos`, sem telas; ADR 0033). Spec 0012 implementada: consulta de horários disponíveis, "qualquer profissional", janela do cliente e intervalo de início no serviço (com o campo na web; sem telas de agendamento; ADR 0034). Spec 0013 implementada: eventos da agenda em tempo real (`GET /v1/eventos`, módulo transversal `tempo-real`, cliente SSE em `packages/cliente-api` e indicador na web e no app; ADR 0035). Spec 0014 implementada (aguarda PR e revisão): agenda administrativa na web (`/area/agenda`: dia, semana, mês, criar, editar, cancelar, bloquear, histórico em cliente e profissional, ao vivo), edição de agendamento e leituras da agenda na API, aviso de agendamentos afetados por exceções (ADR 0036). Spec 0015 implementada (aguarda PR e revisão): agendamento pelo cliente no app (`data` opcional e `campo` nos 422 da consulta de horários; ADR 0037; verificado em emulador Android, iOS não). Ferramentas, versões, o modelo de papéis e a autenticação são premissas não confirmadas (ADRs 0016 a 0037, `proposto`).

## 2. Leia antes de trabalhar

| Se você vai… | Leia |
| --- | --- |
| entender o produto e as regras de negócio | `.docs/BUSINESS.md` |
| mexer em estrutura, módulos, camadas ou stack | `.docs/ARCHITECTURE.md` e `.adrs/` |
| escrever código | `.docs/DEVELOPMENT.md` |
| tocar em dados, migrations ou multi-tenancy | `.docs/DATA.md` |
| criar ou alterar endpoints | `.docs/API.md` |
| mexer em autenticação, permissões ou dados pessoais | `.docs/SECURITY.md` e `.docs/COMPLIANCE.md` |
| integrar Mercado Pago, e-mail, arquivos ou push | `.docs/INTEGRATIONS.md` |
| validar, testar ou abrir PR | `.docs/QA.md` e `.docs/TESTING.md` |
| logs, erros ou operação | `.docs/OBSERVABILITY.md` e `.docs/INFRASTRUCTURE.md` |
| mexer em interface | `.docs/DESIGN.md`, `.docs/DESIGN_SYSTEM.md` e `.docs/BRAND.md` |
| planejar ordem de entrega | `.docs/ROADMAP.md` |
| qualquer tarefa de desenvolvimento | `.docs/RULES.md` (fluxo obrigatório) |

## 3. Comandos

Pré-requisitos e passo a passo: `.docs/DEVELOPMENT.md` §0 e `.docs/QA.md`. Comandos da raiz (Node 24, pnpm 12):

| Comando | Para quê |
| --- | --- |
| `pnpm install` | instala dependências e hooks |
| `pnpm db:up` / `pnpm db:down` | sobe / derruba o PostgreSQL 18 (Docker Compose) |
| `pnpm db:papeis` | cria/atualiza os papéis `corteo_app` e `corteo_admin` (idempotente; exige `.env` e `db:up`; antes das migrations) |
| `pnpm db:migrate` | aplica as migrations com o `DATABASE_ADMIN_URL` (exige `.env`, `db:up` e `db:papeis`) |
| `pnpm --filter @corteo/api run barbearia:criar --nome <nome> --fuso <IANA> [--codigo <8 caracteres>]` | cria uma barbearia (papel administrativo; faz o build antes) |
| `pnpm --filter @corteo/api run vinculo:criar-administrador --email <e-mail> --codigo <código>` | vincula uma conta existente como administrador (papel administrativo; faz o build antes) |
| `pnpm --filter @corteo/api run cliente:reconciliar` | cria o cadastro que faltar para vínculos de cliente (papel administrativo; idempotente; faz o build antes) |
| `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build` | gate 2 (CI) |
| `pnpm test:e2e` | gate 3 (Playwright; exige `db:up`, `db:papeis` e migrations) |
| `pnpm test`, `pnpm test:integration` (Docker), `pnpm deps:verificar`, `pnpm test:all` | fora do gate de merge |
| `pnpm format`, `pnpm cliente:gerar`, `pnpm verificar:contrato` | utilitários |

Gate 1 é o lint-staged no pre-commit. Não invente comandos: se um gate não tem comando, é pendência bloqueante.

## 4. Regras não negociáveis

1. **O plano manda.** O desenvolvimento segue o plano em `.plans/`; sem plano com status `pronto para implementar` não há código.
2. **Pendência bloqueante para todo o desenvolvimento.** Pare, pergunte e só retome com resposta explícita, mesmo na iteração contínua. As paradas são as listadas em `.docs/RULES.md`, seção 8; o responsável não definiu paradas extras.
3. **Sem atribuição de IA em commits e PRs:** nada de "Feito pelo Claude", "Generated with ..." nem `Co-Authored-By` de IA.
4. **Testes E2E sempre com Playwright** (web e API). Exceção registrada pelo responsável: o app mobile nativo só tem testes de componente por ora; o E2E mobile será decidido na Fase 4.
5. **Não suponha.** Item `A DEFINIR` nos documentos não se resolve por palpite: pergunte ao dono indicado.
6. **Multi-tenant sempre:** toda tabela de negócio tem `tenant_id` e RLS; nenhuma consulta ignora o tenant (ADR 0004).
7. **Dados pessoais:** nunca em logs, nunca dados reais de pessoas em teste ou exemplo; LGPD obrigatória (`.docs/COMPLIANCE.md`).
8. **Segredos:** nunca commite `.env`, chave, token ou credencial.
9. **Idioma:** documentos e commits em pt-BR; identificadores de código em português sem acento; vocabulário técnico em inglês (`.docs/DEVELOPMENT.md`).
10. **Condições de provedores** (planos gratuitos, limites, exigências de conta) estão "a conferir": não as trate como fato.

### Git

Conventional Commits com descrição em pt-BR; branch padrão `main`, sem commit direto (exceto o commit raiz); toda mudança por branch e PR, que o responsável revisa e mescla; **nunca merge automático**. O push só é permitido para `https://github.com/brunolucildo/corteo.git`. Hooks de pre-commit: Husky com lint-staged.

### Execução assistida por IA

| Item | Valor |
| --- | --- |
| Papéis por modelo | Advisor: Opus (valida e revisa, sem editar código); Dev: Sonnet (implementa); Tester: Haiku (testa, sem tocar em produção) |
| Iteração contínua | em sequência pelo mapa de specs (um PR por spec, em ordem, em branches encadeadas) |
| Limite | 3 ciclos de correção por fatia; depois, 1 consulta ao Advisor e no máximo 1 ciclo extra; se falhar, é pendência bloqueante |

## 5. Fluxo Spec Driven

```
pedido grande ──► breakdown-specs ──► N specs
pedido pequeno ─► create-spec ───────► 1 spec
ideia vaga ─────► feature-concept ───► spec + plano
spec vaga ──────► refine-spec
spec pronta ────► plano em .plans (obrigatório) ─► implement-me <slug> segue as fatias do plano
                  ► código + testes (E2E com Playwright) + gates + ADR + commit-and-push (sem atribuição de IA)
                  ► PR (nunca merge) + relatório; pendência bloqueante para tudo
código fora do padrão ─► refactor-slices
```

**Skills do projeto** (instaladas em `.claude/skills/`): `create-spec`, `refine-spec`, `feature-concept`, `breakdown-specs`, `implement-me`, `commit-and-push` e `refactor-slices` (**bloqueada**: `target-architecture.md` com `ESTADO: BLOQUEADO`, 7 itens pendentes, até haver código e esses itens serem decididos). Skills de terceiros (copiadas sem alterações): `frontend-design` (direção visual de interface) e `web-design-guidelines` (revisão de código de UI contra as Web Interface Guidelines; autor Vercel, versão 1.1.0).

## 6. Mapa de `.docs/`

`BUSINESS`, `ARCHITECTURE`, `DEVELOPMENT`, `DATA`, `API`, `SECURITY`, `COMPLIANCE`, `INTEGRATIONS`, `ROADMAP`, `QA`, `TESTING`, `OBSERVABILITY`, `INFRASTRUCTURE`, `DESIGN`, `DESIGN_SYSTEM`, `BRAND` e `RULES`. Cada documento termina com a tabela "Decisões e premissas", que mostra o que é decidido e o que está `A DEFINIR`, com dono.

## 7. Estrutura do repositório

**Hoje:** `.docs/`, `.adrs/` (ADRs 0001 a 0015 aceitos; 0016 a 0037 propostos), `.plans/`, `.specs/`, `.claude/skills/`, `README.md`, `AGENTS.md`, `CLAUDE.md` e o esqueleto: `apps/api`, `apps/web`, `apps/mobile`, `packages/cliente-api` (gerado), `e2e/`, `scripts/`, `docker-compose.yml`, `.env.example`, `.github/workflows/ci.yml`, `.husky/` e configs de raiz (`eslint.config.js`, `.prettierrc.json`, `.dependency-cruiser.cjs`, `playwright.config.ts`, `pnpm-workspace.yaml`). Na API, além de `shared/` e `infrastructure/`: `nucleo/` (núcleo da plataforma, hoje `barbearia/`), `cli/` (papel administrativo), `scripts/` e `test/` em `apps/api/`.

**Alvo (monorepo pnpm):** `apps/api` (NestJS; módulos em `apps/api/src/modules/`, hoje `identidade-acesso`, `servicos`, `profissionais`, `clientes` e `agendamentos`), `apps/web` (Next.js), `apps/mobile` (Expo; spec 0010), `packages/*` (hoje só `cliente-api`).

Módulos do backend: `identidade-acesso`, `clientes`, `profissionais`, `servicos`, `agendamentos`, `assinaturas`, `pagamentos`, `financeiro`, `notificacoes`. Camadas de cada módulo: `domain`, `application`, `infrastructure`, `presentation`.

## 8. Como pedir ajuda

Em dúvida, pare e pergunte ao responsável com opções e uma recomendação. Antes de qualquer ação destrutiva, de adicionar dependência relevante ou de mudar uma decisão dos ADRs, peça confirmação explícita.
