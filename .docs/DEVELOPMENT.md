# DEVELOPMENT — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** esqueleto implementado (spec 0001); estrutura e comandos executados em 2026-12-22
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 0. Instalação e subida (passo a passo)

Pré-requisitos e versões: `QA.md` §2 (Node 24.20.0, pnpm 12.18.0, Docker 29.10.1). Ferramentas e versões são **premissas não confirmadas** (ADRs 0016 a 0020, `proposto`).

1. `pnpm install` (no CI: `pnpm install --frozen-lockfile`). O `prepare` instala os hooks do Husky.
2. Crie o `.env` a partir do modelo e troque os placeholders (`POSTGRES_PASSWORD` e as senhas dentro de `DATABASE_URL` (papel `corteo_app`) e `DATABASE_ADMIN_URL` (papel `corteo_admin`); as senhas dos dois papéis são escolhidas por você). Defina também `JWT_SEGREDO` e `LIMITE_SEGREDO` (mínimo de 32 bytes cada, aleatórios; a API não sobe sem eles). `TRUST_PROXY` (opcional) vem desligado: ligue só atrás de proxy conhecido, pois define de onde vem o IP usado no limite de tentativas. O `.env` é ignorado pelo Git: nunca o commite.
   - Bash: `cp .env.example .env`; PowerShell: `Copy-Item .env.example .env`.
3. `pnpm db:up` sobe o PostgreSQL 18 (Docker Compose) e espera ficar saudável; `pnpm db:down` o derruba (o volume `corteo_pgdata` permanece).
4. `pnpm db:papeis` cria/atualiza os papéis de banco `corteo_app` e `corteo_admin` (idempotente; conecta como o superusuário `POSTGRES_*`; deve vir **antes** das migrations). Depois, `pnpm db:migrate` aplica as migrations (drizzle-kit) com o `DATABASE_ADMIN_URL`. Um `.env` criado antes da spec 0002 tem só `DATABASE_URL` do superusuário: refaça-o a partir de `.env.example`. Em volume criado antes da spec 0002, o `db:papeis` transfere o schema `drizzle` ao papel administrativo (sem apagar o volume).
5. API: `pnpm --filter @corteo/api run build` e depois `pnpm --filter @corteo/api run start` (lê `PORT`, `WEB_ORIGEM`, `DATABASE_URL`, `JWT_SEGREDO`, `LIMITE_SEGREDO` e `TRUST_PROXY` do `.env` da raiz; porta padrão 3000; exige Node `>=24.7`, `engines` da API; sem os dois segredos a API não sobe). **E-mail (spec 0004):** `EMAIL_ADAPTADOR` (`captura` ou `resend`), `EMAIL_CAPTURA_DIR` e `WEB_ORIGEM` também são obrigatórias; um `.env` criado antes da spec 0004 precisa acrescentá-las (modelo em `.env.example`: `EMAIL_ADAPTADOR=captura`, `EMAIL_CAPTURA_DIR=.email-captura`). Com `captura`, nada é enviado: os e-mails aparecem como arquivos JSON no diretório. Teste: `GET http://localhost:3000/v1/saude`.
   - Criar barbearia (papel administrativo): `pnpm --filter @corteo/api run barbearia:criar --nome "<nome>" --fuso America/Sao_Paulo [--codigo <8 caracteres>]`; faz o build antes, imprime o código de entrada e sai com 0 (criada), 1 (erro de banco ou configuração), 2 (entrada inválida) ou 3 (código duplicado).
   - Vincular o primeiro administrador (papel administrativo; a conta precisa já estar cadastrada): `pnpm --filter @corteo/api run vinculo:criar-administrador --email <e-mail> --codigo <código da barbearia>`; faz o build antes, imprime o id da barbearia (nunca o e-mail) e sai com 0 (criado), 1 (erro de banco ou configuração), 2 (entrada inválida), 3 (a conta já tem vínculo; nada muda) ou 4 (conta não encontrada, ou barbearia não encontrada ou inativa).
6. Web: `pnpm --filter @corteo/web run dev` (porta 3001). O Next **não** lê o `.env` da raiz; a URL da API vem de `NEXT_PUBLIC_API_URL` do ambiente do processo e, se ausente, é `http://localhost:3000`.
7. Antes de abrir PR, rode os gates de `QA.md` §3.

Se a API subir sem banco, ela responde, mas `GET /v1/saude` devolve 503 (comportamento esperado).

## 0.0 App mobile (spec 0010)

Desenvolvimento pelo Expo Go; não é preciso compilar o app. Para o emulador Android (ainda **não executado** neste projeto):

1. Instale o Android Studio com SDK, Platform-Tools e um AVD com Google Play.
2. Defina `ANDROID_HOME` com a pasta do SDK (ex.: `D:\Android\Sdk`; qualquer pasta serve) e ponha `platform-tools` no `PATH`. `adb devices` deve listar o emulador.
3. Suba banco e API (passos acima) e rode `pnpm cliente:gerar` uma vez.
4. `pnpm --filter @corteo/mobile run android` (o Expo CLI instala o Expo Go no emulador).

| Comando | Para quê |
| --- | --- |
| `pnpm --filter @corteo/mobile run start` | sobe o Metro |
| `pnpm --filter @corteo/mobile run android` | sobe o Metro e abre no Android |
| `pnpm --filter @corteo/mobile run test` | testes de componente e unitários (Jest) |
| `pnpm --filter @corteo/mobile run build` | `expo export` dos bundles Android e iOS (não exige SDK nem macOS; faz parte de `pnpm build`) |

**Endereço da API:** `apps/mobile/.env` (modelo em `apps/mobile/.env.example`; o Expo não lê o `.env` da raiz). Sem `EXPO_PUBLIC_API_URL`, em desenvolvimento vale `http://10.0.2.2:3000` no Android e `http://localhost:3000` no iOS. Se o emulador não alcançar a API: `adb reverse tcp:3000 tcp:3000` e `EXPO_PUBLIC_API_URL=http://localhost:3000`. Tudo que começa com `EXPO_PUBLIC_` é público.

**Android 17 (API 37) com Expo Go:** se o app mostrar "Sem conexão com o servidor" com a API no ar, conceda a permissão de rede local: `adb shell pm grant host.exp.exponent android.permission.ACCESS_LOCAL_NETWORK`.

## 0.1 Estrutura real do monorepo

```
apps/
  api/                NestJS (@corteo/api), ESM
    src/
      main.ts, app.module.ts
      modules/        `identidade-acesso/` (spec 0003), `servicos/` (spec 0006), `profissionais/` (spec 0007) e `clientes/` (spec 0009); os outros cinco módulos de ARCHITECTURE §5.1 virão nas specs seguintes
      nucleo/         núcleo da plataforma fora dos nove módulos (spec 0002): barbearia/{domain,application,infrastructure}
      cli/            CLI com o papel administrativo (criar-barbearia, criar-administrador, reconciliar-clientes, conexao-admin); a API nunca a importa
      saude/          GET /v1/saude (fora dos nove módulos)
      shared/         logger JSON, correlação, filtro problem+json, configurar-app, portas ExecutorTransacional, Relogio e LimiteRequisicoes, configuracao (segredos e TRUST_PROXY), autenticacao/ (guardas globais, @Publica, @SemBarbearia, @Papeis, @ContaAutenticada, @VinculoAutenticado), eventos, paginacao, listagem e corpo-requisicao
      infrastructure/ conexão com o banco (Drizzle + pg), executor transacional, RelogioSistema, LimiteRequisicoesPostgres, publicador de eventos em processo, registro de auditoria, tradução de erro do PostgreSQL, sonda de saúde, esquema/ (barbearia, helper de tenant, identidade, vínculo, auditoria, categoria e serviço)
      openapi/        geração do openapi.json (não versionado)
    scripts/          db-papeis.ts (provisiona os papéis de banco)
    test/             helpers dos testes de integração (ambiente de banco, isolamento, catálogo)
    drizzle/          migrations SQL e REVERSAO.md
  mobile/             Expo (@corteo/mobile): app/ (rotas do Expo Router), src/{api,sessao,telas,componentes,tema}, __tests__/
  web/                Next.js (@corteo/web); app/ (telas de cadastro, entrar, área, sessões, barbearias, acessos, serviços e categorias, termos e privacidade provisórios), componentes/ e sessao/ (provedor e cliente de sessão)
packages/
  cliente-api/        cliente tipado gerado do OpenAPI (src/gerado/ não versionado)
e2e/                  Playwright (api/ e web/); playwright.config.ts na raiz
scripts/              *.mjs usados pelos scripts da raiz
docker-compose.yml    PostgreSQL 18 de desenvolvimento
.github/workflows/    ci.yml
```

`pnpm test` roda o Vitest da API (unitários e de app), o da web (lógica pura), o do `cliente-api` e o Jest do app (`apps/mobile/__tests__`). Organização: ADRs 0018 e 0032.

**Windows.** Os scripts de raiz que percorrem os workspaces (`lint`, `typecheck`, `build`, `test`, `db:migrate` etc.) chamam `scripts/*.mjs`, que executam o mesmo pnpm que iniciou o processo, sem shell. Isso evita a falha de `pnpm` aninhado no Windows com pnpm instalado via npm. Execute sempre por `pnpm <script>`, nunca `node scripts/...` direto.

**Pastas técnicas em inglês** (`shared`, `infrastructure`, `modules`, `domain`, `application`, `presentation`); nomes de negócio, arquivos e identificadores em português sem acento.

## 1. Princípios

- Regras de negócio independentes das interfaces web e mobile (contexto inicial §6).
- Clean Architecture, SOLID e DDD no backend (ARCHITECTURE seção 5).
- O código executável vence a documentação; atualize `.docs/` na mesma mudança.

## 2. Idioma

| Escopo | Idioma | Origem |
| --- | --- | --- |
| Documentos | pt-BR | G1 |
| Descrição de commit | pt-BR (type e scope em inglês) | R7A3 |
| Identificadores de código (módulos, variáveis, rotas) | **português, sem acento** | R7A3 |
| Vocabulário técnico (controller, repository, use case, domain, application...) | inglês | sugestão aprovada, R7B |
| Interface | pt-BR | R4c |

> ⚠ A DEFINIR: idioma de nomes de tabelas e colunas do banco, e de campos dos contratos JSON — impacto: migrations e OpenAPI — dono: Bruno Lucildo

## 3. Arquitetura de código

- Backend: `apps/api/src/modules/<modulo>/{domain,application,infrastructure,presentation}`.
- Regras de dependência e de mapeamento: `ARCHITECTURE.md` seções 5.2 e 5.3.
- Um módulo só acessa outro pelo **contrato público**; efeitos colaterais por **eventos de domínio**.
- Toda tabela de negócio tem `tenant_id`; nenhuma consulta pode ignorar o contexto de tenant (ADR 0004). Todo acesso da aplicação ao banco passa por `ExecutorTransacional` (`comBarbearia`/`comConta`/`semBarbearia`); código com sufixo `-admin.ts` e `src/cli/` usam o papel administrativo e a API não os importa (ADR 0020, regras do dependency-cruiser em `ARCHITECTURE.md` §5.5).

## 4. Convenções por tecnologia

Somente o que foi aprovado:

- **TypeScript** em todo o monorepo.
- **Commits:** Conventional Commits; escopos aprovados: `identidade-acesso`, `clientes`, `profissionais`, `servicos`, `agendamentos`, `assinaturas`, `pagamentos`, `financeiro`, `notificacoes`, `web`, `mobile`, `api`, `docs`, `infra`.
- **Hooks:** Husky com lint-staged; gate de commit = lint e formatação.

- **Lint e formatação:** ESLint 10 (flat config em `eslint.config.js`) e Prettier (`.prettierrc.json`); lint-staged no commit (`lint-staged.config.mjs`: ESLint sem `--fix` com zero avisos, Prettier com `--write`). Premissa não confirmada (ADR 0016).
- **Nomes de arquivos:** `kebab-case` em português sem acento, sufixos `.controller.ts`, `.module.ts`, `.dto.ts`, `.spec.ts` e `.integration.spec.ts` (observado no código; sem regra formal).

> Pastas do `mobile`: §0.1 (ADR 0032). ⚠ A DEFINIR: convenções de nomes de `web` além do esqueleto — impacto: consistência — dono: Bruno Lucildo

## 5. Erros, logs e observabilidade no código

- Logs estruturados com id de correlação; nunca logar senhas, tokens, dados pessoais ou payload completo de webhooks do gateway (`OBSERVABILITY.md`).
- Formato de erro da API: `application/problem+json` com `correlationId` (`API.md` §3, ADR 0017). Logger JSON próprio em `apps/api/src/shared/logger-json.ts`; aceita só campos escalares explícitos (`OBSERVABILITY.md`).

## 6. Dados

- Migrations com **Drizzle**. A restrição de exclusão da agenda e as políticas de RLS exigem SQL escrito à mão na migration (ADR 0009 e ADR 0004).
- Detalhes em `DATA.md`.

- **Aplicação:** `pnpm db:migrate` (drizzle-kit migrate, com `DATABASE_ADMIN_URL`), depois de `pnpm db:papeis`; manual no local e passo do CI antes do E2E; a API não migra no boot. Reversão manual em `apps/api/drizzle/REVERSAO.md` (ADR 0019), inclusive a remoção manual dos papéis. Toda migration de tabela de negócio chama `habilitar_isolamento_por_barbearia` (`DATA.md` §6.2).

> ⚠ A DEFINIR: aplicação das migrations no ambiente de demonstração — impacto: operação — dono: Bruno Lucildo (depende da hospedagem)

## 7. Acessibilidade e responsividade

- **WCAG AA** como alvo; tema escuro na web e no mobile; interface responsiva (R6, `DESIGN.md`).

## 8. Testes (resumo; detalhe em `TESTING.md`)

- TDD nas regras de domínio; integração com PostgreSQL real em contêiner; poucos E2E com Playwright; mobile só com testes de componente por ora.

## 9. Dependências

Não adicione dependência sem justificar o problema, a alternativa e o custo (`RULES.md`, seção 7). Condições e limites de serviços gratuitos devem ser conferidos no provedor, não assumidos.

## 10. Definição de pronto

*Origem: modelo — aprovado no G4.*

- [ ] Critérios de aceite da spec verificados.
- [ ] Gates obrigatórios de `QA.md` passando.
- [ ] Documentos atualizados na mesma mudança.
- [ ] ADR criado, quando a decisão for estrutural.
- [ ] Nenhum A DEFINIR bloqueante aberto.

## 11. Anti-padrões proibidos

Cada item deriva de uma decisão aprovada:

- Regra de negócio em controller (ARCHITECTURE 5.3).
- Importar camada interna de outro módulo (ADR 0003).
- Consulta ou escrita sem contexto de tenant (ADR 0004).
- Resolver conflito de agenda só no código da aplicação, sem a restrição do banco (ADR 0009).
- Processar a mesma notificação do gateway duas vezes (regra de negócio, `BUSINESS.md` 6.4).
- Logar dado pessoal, segredo ou payload completo de webhook.
- Dado real de pessoas em teste, exemplo ou log (`RULES.md`).
- Atribuição de IA em commits e PRs.

## 12. API e idioma

Convenções em `API.md`.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Idiomas (código em português sem acento, commits em pt-BR) | decidido | R7A3, 2026-12-22 | nomes e escopos | — |
| Vocabulário técnico em inglês | sugestão aprovada | R7B, 2026-12-22 | nomes | — |
| Husky + lint-staged; gate de commit = lint e formatação | decidido | R5A e R7A3, 2026-12-22 | fluxo de commit | — |
| WCAG AA e tema escuro | decidido | R6, 2026-12-22 | UI | — |
| Idioma de tabelas, colunas e JSON | A DEFINIR | R7A3 | modelo de dados | Bruno Lucildo |
| Regras de lint e estilo de arquivos (ESLint 10, Prettier, kebab-case) | premissa não confirmada (ADR 0016) | spec 0001 | consistência | Bruno Lucildo |
| Aplicação das migrations: `drizzle-kit migrate`, manual local e no CI | premissa não confirmada (ADR 0019) | spec 0001 | operação | Bruno Lucildo |
| Aplicação das migrations na demonstração | A DEFINIR | R3 | operação | Bruno Lucildo |
| Organização do monorepo e scripts `scripts/*.mjs` (Windows) | premissa não confirmada (ADR 0018) | spec 0001 | estrutura | Bruno Lucildo |
| Papéis `corteo_app`/`corteo_admin`, `db:papeis` e ordem `db:up` → `db:papeis` → `db:migrate` | premissa não confirmada (ADR 0020) | spec 0002 | operação | Bruno Lucildo |
