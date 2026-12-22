# 0001 — Esqueleto da plataforma

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** plataforma-esqueleto
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; ADRs 0001, 0002, 0003, 0007, 0010, 0011; `.docs/ARCHITECTURE.md`, `DEVELOPMENT.md`, `QA.md`, `TESTING.md`, `API.md`, `OBSERVABILITY.md`

## 1. Escopo

### Dentro do escopo

- Monorepo pnpm com `apps/api` (NestJS), `apps/web` (Next.js) e `packages/*` (ADR 0010).
- API com uma rota de saúde que consulta o PostgreSQL, subindo com Docker Compose local.
- Acesso a dados com Drizzle e a primeira migration (ADR 0007).
- OpenAPI gerado pela API e cliente tipado gerado, consumido pela web (ADR 0011).
- Web mínima que mostra o estado da API chamando o cliente gerado.
- Formato de erro padrão e logs estruturados sem dados pessoais.
- Scripts de lint, formatação, checagem de tipos, build, testes e E2E; Husky com lint-staged; CI com os gates de merge.
- Registro dos comandos reais em `.docs/QA.md` e `.docs/DEVELOPMENT.md`.

### Fora do escopo

- Estrutura do app mobile → 0010.
- Barbearia, `tenant_id` e RLS → 0002.
- Contas, login e sessões → 0003.
- Qualquer módulo de negócio (cadastros) → 0006, 0007, 0009.
- Hospedagem, ambiente de demonstração, segredos por ambiente e backup → backlog (spec de infraestrutura).
- Verificação automática das regras de dependência como gate de merge: decidido fora do gate (`.docs/QA.md` §3); a ferramenta pode ser escolhida aqui, rodando fora do merge.

## 2. Contexto

O repositório só tem documentação. Nenhum comando de QA existe, e `implement-me` para em qualquer gate sem comando. Esta spec é o **esqueleto ambulante**: a menor fatia que atravessa web → API → banco e prova a arquitetura, criando os comandos que todas as specs seguintes usam.

Decisões compartilhadas do épico: stack dos ADRs 0001 a 0015; identificadores em português sem acento e vocabulário técnico em inglês; TDD no domínio; E2E sempre com Playwright (web e API); gates de commit (lint e formatação) e de merge (lint, tipos, build e E2E).

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Pessoa que desenvolve o projeto (e agentes de código) |
| Decisão ou ação que muda | Passa a existir um repositório que instala, sobe, testa e compila com comandos reais |
| Resultado esperado | Fluxo web → API → banco funcionando, com os gates de QA executáveis localmente e no CI |
| Métrica de sucesso | Os três gates de merge passam no CI numa branch limpa; a página da web mostra "API e banco disponíveis" |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** `docker compose up` → aplicar migrations → subir API e web → abrir a web → ver "API e banco disponíveis".
- **Vazio:** não se aplica (sem dados de negócio).
- **Carregando:** a web mostra estado de carregamento enquanto consulta a saúde.
- **Erro:** API fora do ar ou banco indisponível → a web mostra mensagem de erro sem detalhes internos; a API responde 503 no formato padrão.
- **Sucesso parcial:** API no ar e banco fora → 503 com indicação de qual componente falhou (sem expor strings de conexão).
- **Cancelamento/retry:** a web oferece "Tentar novamente".

## 6. Acceptance Criteria

- [ ] Given um clone limpo e Docker, When segue `DEVELOPMENT.md`, Then a web mostra "API e banco disponíveis".
- [ ] Given o banco parado, When a web consulta a saúde, Then exibe erro legível e a API devolveu 503 no formato padrão.
- [ ] Given um arquivo com erro de lint em stage, When faz `git commit`, Then o hook bloqueia.
- [ ] Given um PR, When o CI roda, Then lint, tipos, build e E2E executam e reportam.
- [ ] Given a suíte E2E, When roda, Then cobre a rota de saúde (API) e a página inicial (web) com Playwright.
- [ ] Given qualquer log gerado nos testes, When inspecionado, Then não contém e-mail, telefone, CPF, senha ou token.

## 7. O que fazer

1. Criar a estrutura do monorepo, a configuração de TypeScript e os scripts de raiz.
2. Criar a API NestJS com a estrutura de módulos e camadas de `ARCHITECTURE.md`, filtro de erros e log estruturado. A rota de saúde não pertence a nenhum dos 9 módulos de negócio; o local dela é definido no plano, conforme `ARCHITECTURE.md`.
3. Configurar Drizzle, Docker Compose e a primeira migration.
4. Configurar geração do OpenAPI e do cliente tipado em `packages/`.
5. Criar a web mínima e consumir o cliente.
6. Configurar lint, formatação, Husky, lint-staged, Vitest ou equivalente, Playwright e o CI (escolhas registradas em ADR após confirmação do responsável).
7. Atualizar `QA.md`, `DEVELOPMENT.md` e, se preciso, `INFRASTRUCTURE.md` com o que passou a existir.

## 8. O que não fazer

- Não criar módulo de negócio, tabela de negócio nem tela além da de saúde.
- Não inventar versão ou ferramenta sem confirmação do responsável.
- Não colocar segredo, `.env` real ou credencial no repositório; só `.env.example`.
- Não logar dado pessoal.
- Não transformar testes unitários, de integração ou a verificação de dependências em gate de merge (decisão registrada).

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Risco | Escolher ferramentas (cliente OpenAPI, CI, runner de testes, lint) por palpite | Cada escolha vira ADR confirmado pelo responsável antes de ser gravada |
| Risco | Esqueleto grande demais para uma execução | Manter a web com uma única página; módulos de negócio ficam para as specs seguintes |
| Risco | Gates de merge sem testes de integração (risco já registrado em `QA.md`) | Os testes existem e rodam localmente; reavaliar quando houver CI |
| Dependência | Docker disponível na máquina de desenvolvimento e no CI | Registrado como pré-requisito em `QA.md` |

## 10. Resultado

- **Comando/verificação:** os scripts de lint, tipos, build, testes e E2E rodando localmente e no CI.
- **Evidência esperada:** saída verde dos gates; PR com o CI aprovado.
- **Comportamento observável:** a página da web mostra "API e banco disponíveis" e passa a mostrar erro quando o banco para.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): prefixo `/v1` e erro `application/problem+json` | contratos de toda a API | — | Bruno Lucildo |
| Versões de Node.js, pnpm, Docker e demais pré-requisitos | reprodutibilidade | Não (o plano pergunta antes de gravar) | Bruno Lucildo |
| Ferramentas: geração do cliente OpenAPI, runner de testes, lint/format, verificação de dependências | `package.json`, CI | Não (ADR no plano, com confirmação) | Bruno Lucildo |
| Decidido (2026-12-22): CI com GitHub Actions; condições do plano gratuito (minutos, limites) a conferir antes de depender dele | gates de merge | Não | Bruno Lucildo |
| Nomes dos scripts de raiz | `QA.md` | Não | Bruno Lucildo |
| Decidido (2026-12-22): o mecanismo de limite (5 falhas em 15 minutos, bloqueio de 15) nasce na 0003 e a paginação (página e tamanho; padrão 20, máximo 100) na 0006 | contratos da API | — | Bruno Lucildo |
| Decidido (2026-12-22): tabelas e colunas em português sem acento e `snake_case`; `tenant_id` mantém o nome documentado | migrations de todas as specs | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | Critérios de R3 e R7 tornados verificáveis; módulo "plataforma" inexistente removido (a rota de saúde fica fora dos 9 módulos) | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
