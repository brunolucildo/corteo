# Plano — Esqueleto da plataforma

- **Status:** rascunho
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
- Premissa (reversível): runner de testes Vitest (a spec admite "ou equivalente"), lint/format ESLint + Prettier, verificação de dependências com dependency-cruiser, cliente OpenAPI gerado em `packages/cliente-api`. Nenhuma versão é gravada sem confirmação do responsável; **cada escolha vira ADR proposto e só vira `aceito` com decisão explícita**.
- Premissa: relógio injetável (porta `Relogio` no `domain`/shared) criado aqui, pois `TESTING.md` §4 o remete à spec do esqueleto.
- ADRs a escrever: (a) ferramentas de toolchain (runner, lint/format, OpenAPI client, verificação de dependências, logger) com versões; (b) formato de erro e correlação; (c) organização do monorepo e nomes de `packages/*`; (d) estratégia de migrations (quem aplica, como) e de subida do contêiner nos testes.

## Abordagem
1. Confirmar com o responsável versões de Node.js, pnpm e Docker e as ferramentas da premissa acima; gravar em ADR.
2. Criar `package.json` raiz, `pnpm-workspace.yaml`, `tsconfig` base e scripts de raiz (nomes finais registrados em QA.md).
3. Criar `apps/api` (NestJS) com `modules/` vazio, filtro global de exceções `problem+json`, logger JSON com correlação e rota `GET /v1/saude`.
4. Configurar Drizzle, `docker-compose.yml`, `.env.example`, primeira migration e comando de aplicação.
5. Gerar OpenAPI na API e cliente tipado em `packages/*`; criar `apps/web` (Next.js) com a página de saúde.
6. Configurar lint/format, Husky + lint-staged, testes (unitário, integração com contêiner, Playwright) e workflow do GitHub Actions.
7. Atualizar `QA.md` (comandos reais dos gates), `DEVELOPMENT.md`, `ARCHITECTURE.md` (versões, ferramenta de dependências) e `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: monorepo + API NestJS com `/v1/saude` sem banco + script de lint e de tipos locais | R1, R2 (parcial), R7 (parcial) | Unitário do verificador de saúde; integração HTTP da rota; gates de lint e tipos (comando A DEFINIR nesta fatia) | pendente |
| 2 | Erro `problem+json`, logs JSON com correlação e teste de ausência de dado proibido | R6 | Unitário do filtro; integração: rota inexistente → formato; teste que inspeciona o log capturado (sem e-mail/token) | pendente |
| 3 | Docker Compose, Drizzle, migration, saúde consulta o banco (200/503), `.env.example` | R2, R3, R10 (integração) | Integração com PostgreSQL real em contêiner: 200 com banco, 503 com banco parado | pendente |
| 4 | OpenAPI gerado, cliente tipado em `packages/*`, web com página de saúde, carregando, erro e "Tentar novamente" | R4, R5 | Verificação de compilação quebrando ao mudar o contrato; E2E Playwright web (ok e erro com API fora) | pendente |
| 5 | Playwright da API e da web, scripts de teste/E2E/build completos | R7, R10 | E2E Playwright: `GET /v1/saude` e página inicial; script retorna código ≠ 0 em falha | pendente |
| 6 | Husky + lint-staged e CI no GitHub Actions com os gates de merge | R8, R9 | Manual: commit com erro de lint bloqueado; PR de teste com 4 gates executados | pendente |
| 7 | Documentação e ADRs | R11 | Revisão: seguir `DEVELOPMENT.md` num clone limpo e rodar os gates | pendente |

## Arquivos previstos
- `package.json`, `pnpm-workspace.yaml`, `tsconfig.base.json`, configs de lint/format, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml`, `.husky/`
- `apps/api/src/{main.ts,app.module.ts,saude/,compartilhado/}` — API, filtro de erro, logger
- `apps/api/drizzle/` e `apps/api/src/infraestrutura-banco/` — migrations e cliente Drizzle (nomes finais no ADR)
- `apps/web/` — Next.js mínima; `packages/cliente-api/` — cliente gerado (nome provisório)
- `e2e/` ou `apps/*/e2e` — Playwright (local final no ADR)
- `.docs/QA.md`, `.docs/DEVELOPMENT.md`, `.docs/ARCHITECTURE.md`, `.docs/API.md`, `.adrs/0016-*` em diante

## Testes
- Unitário: verificador de saúde, filtro de erro, sanitização de log.
- Integração: saúde com PostgreSQL real em contêiner; formato de erro.
- E2E (Playwright): `GET /v1/saude` (API) e página inicial (web), incluindo estado de erro.
- Manual: seguir `DEVELOPMENT.md` do zero; parar o banco e ver o erro na web; commit com lint quebrado.

## Riscos e rollback
- Risco: escolher ferramenta por palpite → ADR confirmado antes de gravar. Risco: esqueleto grande → web com uma única página, sem módulo de negócio.
- Risco: minutos/limites do GitHub Actions gratuito desconhecidos → conferir antes de depender; gate local equivalente continua válido.
- Risco: unitário/integração fora do gate (risco já registrado em `QA.md`).
- Reverter: tudo é código novo; reverter o PR restaura o repositório só com docs. Migration inicial reversível (down documentado).

## Critério de pronto
- [ ] Critérios de aceite R1–R11 e os 6 da spec verificados, com evidência de saída real dos comandos.
- [ ] Gates 1, 2 e 3 de `QA.md` com comando real, passando local e no CI.
- [ ] `QA.md`, `DEVELOPMENT.md`, `ARCHITECTURE.md` e `API.md` atualizados; atualizar `AGENTS.md` §3 (comandos).
- [ ] ADRs escritos (propostos; aceitos só pelo responsável).
- [ ] Nenhum segredo no repositório; logs sem dado pessoal.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e concessão de "pronto para implementar" | libera código | Sim (para sair de rascunho) | Responsável/Advisor |
| Comandos de gate de `QA.md` são A DEFINIR até esta spec criá-los | gates das demais specs | Não (resolvido por esta spec) | Bruno Lucildo |
| Versões de Node.js, pnpm, Docker e ferramentas da premissa | reprodutibilidade, `package.json` | Não (confirmar antes de gravar) | Bruno Lucildo |
| Nomes dos pacotes de `packages/*` e dos scripts de raiz | monorepo, `QA.md` | Não | Bruno Lucildo |
| Condições do plano gratuito do GitHub Actions | CI | Não | Bruno Lucildo |
