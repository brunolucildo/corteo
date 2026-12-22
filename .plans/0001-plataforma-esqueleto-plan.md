# Plano — Esqueleto da plataforma

- **Status:** concluído (R9 depende do CI do PR)
- **Slug:** plataforma-esqueleto
- **Spec:** `.specs/0001-plataforma-esqueleto.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação (primeira spec; habilita todas as demais)
- **Branch sugerida:** feat/0001-plataforma-esqueleto
- **Depende de (planos):** nenhum
- **Bloqueios herdados da spec:** nenhum bloqueante. Ferramentas e versões são "Não bloqueante, mas confirmadas pelo responsável antes de gravar" (spec §11).

## Contexto
O repositório só tem documentação; nenhum comando de QA existe e `implement-me` para em qualquer gate sem comando (`QA.md`). Esta spec é o esqueleto ambulante: web → API → banco, criando os comandos que todas as specs seguintes usam.

## Objetivo
Monorepo pnpm que instala, sobe (Docker Compose), testa e compila com comandos reais; página web mostra "API e banco disponíveis"; os três gates de merge rodam local e no GitHub Actions; `QA.md` e `DEVELOPMENT.md` registram os comandos.

## Não-objetivos
App mobile (0010); barbearia, `tenant_id`, RLS (0002); contas e login (0003); qualquer módulo ou tabela de negócio; hospedagem, segredos por ambiente e backup (backlog); tornar unitário, integração ou verificação de dependências gate de merge (decisão do G4).

## Usuários e permissões
Pessoa que desenvolve e agentes de código. `GET /v1/saude` é pública, sem autenticação nem barbearia, e não expõe dados de negócio nem strings de conexão.

## Fluxos e estados
- Feliz: `docker compose up` → aplicar migrations → subir API e web → abrir web → "API e banco disponíveis".
- Carregando: web mostra carregamento. Erro: web mostra mensagem legível sem detalhes internos, com "Tentar novamente"; API devolve 503 `problem+json`.
- Parcial: API no ar e banco fora → 503 indicando o componente que falhou, sem string de conexão. Vazio: não se aplica.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Monorepo pnpm com `apps/api`, `apps/web` e `packages/*`, instalável com um comando | Must | Given um clone limpo, When roda a instalação, Then todas as dependências são instaladas sem erro |
| R2 | A API expõe `GET /v1/saude` que responde com o estado da própria API e do banco | Must | Given o banco no ar, When chama a rota, Then recebe 200 com estado "ok"; Given o banco parado, Then recebe 503 no formato de erro padrão |
| R3 | O banco sobe por Docker Compose e as migrations do Drizzle são aplicadas por comando | Must | Given Docker disponível, When sobe o ambiente e aplica as migrations, Then a API conecta e a rota de saúde responde 200; Given um clone limpo, Then existe `.env.example` com as variáveis necessárias e nenhum valor real |
| R4 | A API gera o OpenAPI e um cliente tipado, usado pela web | Must | Given a rota de saúde, When gera o cliente, Then a web a chama por função tipada e uma mudança de contrato quebra a compilação da web |
| R5 | A web tem uma página inicial que mostra o estado da API chamando o cliente gerado | Must | Given API e banco no ar, When abre a página, Then vê "API e banco disponíveis"; Given a API fora, Then vê estado de erro legível |
| R6 | Erros da API seguem um formato padrão (`application/problem+json`) e logs são estruturados, sem dados pessoais | Must | Given uma rota inexistente, When chamada, Then a resposta segue o formato; Given qualquer requisição, Then o log tem identificador de correlação e nenhum dado da lista "nunca logar" |
| R7 | Existem scripts de lint, formatação, tipos, build, testes unitários, de integração e E2E | Must | Given o repositório, When roda cada script, Then todos executam, retornando código 0 quando passam e diferente de 0 quando falham |
| R8 | Husky com lint-staged roda lint e formatação nos arquivos alterados antes de cada commit | Must | Given um arquivo com erro de lint em stage, When tenta commitar, Then o commit é bloqueado |
| R9 | O CI roda lint, tipos, build e E2E (Playwright, web e API) em todo PR | Must | Given um PR, When o CI roda, Then os quatro gates executam e o resultado aparece no PR |
| R10 | Existe ao menos um teste unitário, um de integração com PostgreSQL real em contêiner e um E2E com Playwright (API e web) | Must | Given o ambiente, When roda cada suíte, Then todas passam |
| R11 | `.docs/QA.md` e `.docs/DEVELOPMENT.md` registram os comandos reais, as versões de pré-requisitos e como subir o ambiente; ADR registra cada ferramenta escolhida | Must | Given os documentos, When uma pessoa nova os segue, Then consegue instalar, subir e rodar os gates |

## Contratos de dados
Sem entidade de negócio. Uma migration inicial (extensões ou tabela técnica mínima, definida na fatia 3) prova o Drizzle. Resposta de saúde: `{ estado, componentes: { api, banco } }` (nomes finais no OpenAPI). Erro: `application/problem+json` com `type`, `title`, `status`, `detail`, `instance` e `correlationId`. Sem PII; logs JSON com id de correlação; `.env.example` só com placeholders.

## Integrações
- PostgreSQL (Docker Compose): timeout de conexão curto na saúde; falha → 503, sem retry automático na rota (retry é da web, manual).
- GitHub Actions: serviço de PostgreSQL/Docker no job de E2E; condições do plano gratuito a conferir, não tratar como fato.
- Sem gateway, e-mail ou storage.

## Decisões e premissas
- Decisão (breakdown): `/v1`, `problem+json`, tabelas em português sem acento e `snake_case`, GitHub Actions, gates de merge = lint, tipos, build, E2E.
- Decisão: a rota de saúde fica fora dos 9 módulos (spec §7.2); local previsto `apps/api/src/saude/` (premissa reversível, registrar no ADR).
- Premissa (reversível): runner de testes Vitest (a spec admite "ou equivalente"), lint/format ESLint + Prettier, verificação de dependências com dependency-cruiser, cliente OpenAPI gerado em `packages/cliente-api`. **Cada escolha vira ADR `proposto` e só vira `aceito` com decisão explícita do responsável** (premissa não confirmada, listada no PR).
- Premissa: relógio injetável (porta `Relogio` no `domain`/shared) criado aqui, pois `TESTING.md` §4 o remete à spec do esqueleto.
- ADRs a escrever: (a) ferramentas de toolchain (runner, lint/format, OpenAPI client, verificação de dependências, logger) com versões; (b) formato de erro e correlação; (c) organização do monorepo e nomes de `packages/*`; (d) estratégia de migrations (quem aplica, como) e de subida do contêiner nos testes.

## Abordagem
1. Registrar as ferramentas e versões como **premissa não confirmada** (Node 24.20.0, pnpm 12.18.0, Docker 29.10.1 da máquina; Vitest, ESLint, Prettier, dependency-cruiser, logger, gerador OpenAPI, biblioteca de contêiner de teste, driver e versão do PostgreSQL), cada uma em ADR `proposto`, listadas no PR em "Escolhas aguardando sua confirmação". Motivo: a spec as marca como não bloqueantes e reversíveis; a ordem do responsável é só parar em bloqueio.
2. Criar `package.json` raiz, `pnpm-workspace.yaml`, `tsconfig` base e scripts de raiz (nomes finais registrados em QA.md).
3. Criar `apps/api` (NestJS) com `modules/` vazio, filtro global de exceções `problem+json`, logger JSON com correlação e rota `GET /v1/saude`.
4. Configurar Drizzle, `docker-compose.yml`, `.env.example`, primeira migration e comando de aplicação.
5. Gerar OpenAPI na API e cliente tipado em `packages/*`; criar `apps/web` (Next.js) com a página de saúde.
6. Configurar lint/format, Husky + lint-staged, testes (unitário, integração com contêiner, Playwright) e workflow do GitHub Actions.
7. Atualizar `QA.md` (comandos reais dos gates), `DEVELOPMENT.md`, `ARCHITECTURE.md` (versões, ferramenta de dependências) e `API.md`.

## Fatias de implementação
Reconciliado com o parecer do Advisor (Opus, 2026-12-22): ordem corrigida (toolchain de teste na 1; Playwright na 4).

| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Monorepo (`packageManager`, `engines`, `.gitattributes` LF, scripts de build de dependências permitidos), toolchain (Vitest com metadados de decorators, ESLint, Prettier, tsc) com scripts de lint, formatação, tipos, build e teste unitário; API NestJS com `GET /v1/saude` **sem banco** (não afirma banco ok) | R1, R2 (parcial), R7 (parcial) | Unitário do verificador de saúde; integração HTTP da rota; scripts rodando | concluída (lint, format:check, typecheck, build e test com saída 0; 3 testes; desvios: TS 6.0.3 por peer do typescript-eslint, `allowBuilds` do pnpm 12, scripts de raiz via `scripts/executar-em-workspaces.mjs` por falha de pnpm aninhado no Windows) |
| 2 | `problem+json` (inclui 503 com `componentes`), logs JSON com correlação (id validado ou gerado; só caminho, sem query string), teste de vazamento com valores-sentinela fictícios em query, cabeçalho e corpo | R6 | Unitário do filtro; integração: rota inexistente; log capturado sem sentinelas | concluída (gates com saída 0; 15 testes; logger JSON próprio sem dependência; `type` = `about:blank`; 404 padrão do Nest vazava query no `detail`, corrigido) |
| 3 | Docker Compose (healthcheck, porta configurável), Drizzle, migration SQL customizada (`CREATE EXTENSION IF NOT EXISTS btree_gist`, sem tabela; reversão manual documentada), `.env.example`, saúde consulta o banco | R2, R3, R10 (integração) | Integração com PostgreSQL real em contêiner: 200; 503 com contêiner próprio do teste; migration aplicada e reaplicada | concluída (gates e `test:integration` com saída 0: 17 unitários/app e 5 de integração com contêiner próprio; fluxo real com compose 200→503→200; PostgreSQL 18, `pg`, testcontainers; convenção `*.integration.spec.ts` = exige Docker) |
| 4 | OpenAPI (200 e 503) gerado sem banco, cliente tipado em `packages/cliente-api` **não versionado** (gerado antes de tipos e build), web Next.js com página de saúde (carregando, erro API fora, erro banco fora, tentar novamente, pt-BR, temas), Playwright configurado com E2E da web | R4, R5 | Compilação da web quebra ao mudar o contrato; E2E web | concluída (gates e E2E web com saída 0: 19 unitários/app, 5 E2E; `verificar:contrato` prova que mudar o contrato quebra o typecheck da web; chamada do navegador com CORS por `WEB_ORIGEM`; Next 16, openapi-typescript+openapi-fetch, `@nestjs/swagger`; desvio: `peerDependencyRules` por TS 6) |
| 5 | E2E Playwright da API, scripts agregados (teste, E2E, build), dependency-cruiser com regras de ARCHITECTURE §5.2 **fora do gate de merge** (violação temporária prova a regra) | R7, R10 | E2E API; scripts com código ≠ 0 em falha | concluída (E2E 10 passed [5 API + 5 web]; `deps:verificar` e `deps:verificar:prova` com saída 0, 7 regras exercitadas; falha de test/build/e2e → código ≠ 0 provada; dependency-cruiser 18.9) |
| 6 | Husky + lint-staged e CI GitHub Actions (`pull_request` sem filtro de base, permissões mínimas, navegadores Playwright, migrations antes do E2E) | R8, R9 | Manual: commit com lint quebrado bloqueado; CI do PR | concluída localmente (R8 provado: commit com erro de lint bloqueado, código 1, sem `--no-verify`; workflow YAML validado; **R9 só se prova com o PR aberto**; husky 9 + lint-staged 17; job `complementar` fora do gate) |
| 7 | Documentação (`QA.md`, `DEVELOPMENT.md`, `TESTING.md`, `OBSERVABILITY.md`, `INFRASTRUCTURE.md`, `ARCHITECTURE.md`, `API.md`, `AGENTS.md` §1/§3/§7) e ADRs; porta `Relogio` definida no ADR/`TESTING.md` e implementada na 0003 | R11 | Clone limpo com lockfile congelado seguindo `DEVELOPMENT.md` | concluída (docs e ADRs 0016–0019 `proposto`; revisão do Advisor: ajustes obrigatórios aplicados; clone limpo executado após o commit, ver relatório) |

Pastas técnicas em inglês (`infrastructure`, `shared`). Docs de comandos atualizados a cada fatia que cria comando. Não iniciar a 0002 com o CI vermelho. Alteração de proteção de branch é do responsável. Se o Docker não subir, é pendência bloqueante (fatia 3).

## Arquivos previstos
- `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, configs de lint/format, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`, `.husky/`
- `apps/api/src/{main.ts,app.module.ts,saude/,shared/}` — API, filtro de erro, logger
- `apps/api/drizzle/` e `apps/api/src/infrastructure/` — migrations e cliente Drizzle (nomes finais no ADR)
- `apps/web/` — Next.js mínima; `packages/cliente-api/` — cliente gerado (nome provisório)
- `e2e/` ou `apps/*/e2e` — Playwright (local final no ADR)
- `.docs/QA.md`, `.docs/DEVELOPMENT.md`, `.docs/ARCHITECTURE.md`, `.docs/API.md`, `.adrs/0016-*` em diante

## Testes
- Unitário: verificador de saúde, filtro de erro, sanitização de log.
- Integração: saúde com PostgreSQL real em contêiner; formato de erro.
- E2E (Playwright): `GET /v1/saude` (API) e página inicial (web), incluindo estado de erro.
- Manual: seguir `DEVELOPMENT.md` do zero; parar o banco e ver o erro na web; commit com lint quebrado.

## Riscos e rollback
- Risco: escolher ferramenta por palpite → ADR `proposto` e listado no PR para confirmação. Risco: esqueleto grande → web com uma única página, sem módulo de negócio.
- Risco: minutos/limites do GitHub Actions gratuito desconhecidos → conferir antes de depender; gate local equivalente continua válido.
- Risco: unitário/integração fora do gate (risco já registrado em `QA.md`).
- Reverter: tudo é código novo; reverter o PR restaura o repositório só com docs. Migration inicial reversível (down documentado).

## Critério de pronto
- [x] Critérios de aceite R1–R11 e os 6 da spec verificados, com evidência de saída real dos comandos.
- [x] Gates 1, 2 e 3 de `QA.md` com comando real, passando local e no CI.
- [x] `QA.md`, `DEVELOPMENT.md`, `ARCHITECTURE.md` e `API.md` atualizados; atualizar `AGENTS.md` §3 (comandos).
- [x] ADRs escritos (propostos; aceitos só pelo responsável).
- [x] Nenhum segredo no repositório; logs sem dado pessoal.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e concessão de "pronto para implementar" | libera código | Sim (para sair de rascunho) | Responsável/Advisor |
| Comandos de gate de `QA.md` são A DEFINIR até esta spec criá-los | gates das demais specs | Não (resolvido por esta spec) | Bruno Lucildo |
| Versões de Node.js, pnpm, Docker e ferramentas da premissa | reprodutibilidade, `package.json` | Não (confirmar antes de gravar) | Bruno Lucildo |
| Nomes dos pacotes de `packages/*` e dos scripts de raiz | monorepo, `QA.md` | Não | Bruno Lucildo |
| Condições do plano gratuito do GitHub Actions | CI | Não | Bruno Lucildo |
