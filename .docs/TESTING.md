# TESTING — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, os testes do repositório.
> **Status:** alvo; executor e convenções do esqueleto implementados (spec 0001) como premissa não confirmada (ADR 0016)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Princípio

Quanto mais alto o teste, mais componentes reais. Banco, RLS e restrição de exclusão **não** são simulados nos testes de integração.

## 2. Pirâmide aprovada (R5A, 2026-12-22)

| Nível | O que prova | Ambiente |
| --- | --- | --- |
| Unitário (camada `domain`) | regras de agenda, comissão e assinatura | sem banco nem rede |
| Integração da API | casos de uso, RLS, restrição de exclusão, idempotência | **PostgreSQL real em contêiner** |
| E2E (poucos, fluxos críticos) | fluxos completos de web e API | **Playwright** (regra fixa do fluxo) |
| Componente (mobile) | telas do app | por ora, o teste automatizado do app (mais o E2E do cliente em modo `corpo` contra a API) |

- **TDD** nas regras de domínio (cálculos e disponibilidade); nos demais, testes depois do código.
- **Meta de cobertura:** numérica, só em `domain` e `application`. Valor **A DEFINIR**.
- **O que não testar:** nada específico (nenhuma exclusão registrada).

## 3. E2E

- **Playwright** para a web e para a API HTTP.
- **Exceção registrada pelo responsável:** o app mobile nativo não é coberto pelo Playwright; por ora é testado apenas com testes de componente, e o E2E mobile será decidido na Fase 4.

## 4. Como o ambiente de teste é montado

- Fakes versus reais: banco **real**. Gateway (Mercado Pago), Supabase Storage e Expo Push: **A DEFINIR** (fake, sandbox ou dublê). **E-mail (decidido, spec 0004, ADR 0024):** adaptador de captura em arquivo (`EMAIL_CAPTURA_DIR`, ignorado pelo Git) nos testes e E2E, lido por `e2e/api/auxiliar-email.ts`; o adaptador Resend é testado só com `fetch` simulado (`resend-enviador-email.spec.ts`); nenhum envio real em teste automático e o envio real **não foi testado**.
- Dados: nunca dados reais de pessoas (`RULES.md`); os testes usam valores sentinela fictícios.

### 4.1 Executor e convenções (implementado)

- **Executor:** Vitest 5 com `unplugin-swc` (para os metadados de decorators do NestJS), em `apps/api` (`vitest.config.ts` e `vitest.integration.config.ts`). A web usa Vitest (`pnpm test`) só para lógica pura (`componentes/dinheiro.spec.ts`); a web ainda não tem testes de componente; o app usa Jest (`jest-expo`) com React Native Testing Library (§4.9).
- **Nomes:** `*.spec.ts` roda sem Docker (`pnpm test`), inclusive os testes de app com `@nestjs/testing` e `supertest` (`*.app.spec.ts`). `*.integration.spec.ts` **exige Docker** e só roda em `pnpm test:integration`. Os arquivos ficam ao lado do código testado.
- **Banco nos testes de integração:** `testcontainers` / `@testcontainers/postgresql` sobem um contêiner **próprio** `postgres:18-alpine` por arquivo e o derrubam ao final; o banco do `docker-compose.yml` não é usado (ADR 0019). Todo arquivo usa o helper único `subirAmbienteBanco()` de `apps/api/test/ambiente-banco.ts` (§4.3); nenhum teste cria contêiner ou papéis por conta própria. Timeouts: 60 s por teste e 120 s por hook; arquivos em série.
- **E2E:** Playwright (chromium) em `e2e/api` e `e2e/web`, configuração em `playwright.config.ts`. Portas fixas em `e2e/portas.ts` (API 3100, API com banco fora 3101, porta sem servidor 3102, web 3200). Pré-requisito: `pnpm db:up` e migrations aplicadas; `pnpm test:e2e` faz o build antes (a URL da API é embutida no build da web).
- **Contrato:** `pnpm verificar:contrato` altera o OpenAPI, regenera o cliente e exige que o typecheck da web e o do app falhem; depois restaura e exige que passe. Responde ao item da seção 6.

### 4.2 Relógio injetável (porta `Relogio`) — implementado na spec 0003

As regras de agenda dependem de data e hora; nenhum código de negócio deve chamar `Date.now()` ou `new Date()` diretamente. Contrato implementado na spec 0003 (premissa não confirmada):

- Porta `Relogio` em `apps/api/src/shared/relogio.ts`, com um único método `agora(): Date` (instante UTC); o domínio recebe `agora: Date` por parâmetro.
- Implementação de produção `RelogioSistema` em `apps/api/src/infrastructure/relogio-sistema.ts`, injetada pelo NestJS.
- Implementação de teste `RelogioFixo` (instante fixo, com `definir` e `avancarMs`) em `apps/api/test/relogio-fixo.ts`, usada nos testes unitários, de app e de integração (ex.: expiração do bloqueio de 15 min e da sessão de 30 dias).
- `iat`/`exp` do JWT, expirações de sessão e janela do limite usam o relógio, nunca o `now()` do banco.
- O fuso da barbearia é aplicado por quem consome o instante, nunca pelo relógio (datas em UTC, `ARCHITECTURE.md` §6).

### 4.2.1 Dublês, helpers e testes de identidade (spec 0003, implementado)

- **Dublês em `apps/api/test/`:** `RelogioFixo`, `RepositorioContaMemoria` e `RepositorioSessaoMemoria` (`repositorios-memoria.ts`), `LimiteMemoria` (`limite-memoria.ts`), `TokenAcessoFalso` e `GeradorRefreshFalso` (`identidade-dubles.ts`). Servem aos testes de app (`*.app.spec.ts`, sem Docker); a integração usa PostgreSQL real.
- **Testes de app:** `src/modules/identidade-acesso/autenticacao.app.spec.ts` cobre cadastro, login, guarda, renovação, sair e sessões, limite, CORS e vazamento em logs (e-mail, senha, token, cookie, IP e agente bruto ausentes do stdout nos fluxos de cadastro, login, renovação, sair, listar e encerrar sessões, e limite).
- **Integração** (`identidade.integration.spec.ts`, `limite-requisicoes.integration.spec.ts`): privilégios por coluna e catálogo das tabelas globais; cadastros simultâneos; Argon2 fora da transação; R5 (razão entre medianas ≤ 1,5 em 20 amostras); duas renovações simultâneas (uma passa, a outra é reuso); efeito antes do `401`; **isolamento de contas** (toda consulta de sessão filtra por `conta_id`, duas contas); 40 reservas paralelas deixam passar exatamente 5; chave só HMAC; expiração do bloqueio com `RelogioFixo`; banco indisponível (503). Rodam no job `complementar`, fora do gate.
- **E2E de API** (`e2e/api/autenticacao.spec.ts`, `sessoes.spec.ts`, `limite.spec.ts`; Playwright): cadastro, login (modo cookie e `corpo`), renovação, reuso encerra a sessão, renovação sem `Origin` válido recusada, sair, sessões, sessão alheia 404, bloqueio 429 e login com banco fora (503). Helpers em `e2e/api/auxiliar-autenticacao.ts` (`emailUnico`, `ipUnico`, `CSRF`, `entrar`, `renovar`, `sair`, `criarSessao`): e-mail e IP fictícios únicos por teste, e o `Set-Cookie` é lido e reenviado à mão (o `Secure` não é desligado). O E2E liga `TRUST_PROXY=1` e escolhe a origem por `X-Forwarded-For`.
- **E2E de web** (`e2e/web/autenticacao.spec.ts`, `auxiliar-web.ts`): cadastro, entrar, área, recarregar, sair, erros por campo, bloqueio 429 com o tempo, duas abas, sessões e estado de erro.
- **Segredos nos testes:** valores fictícios em `ci.yml` e no `env` do `playwright.config.ts`.

### 4.3 Ambiente de banco, isolamento e catálogo (spec 0002, implementado)

- **Helper de ambiente** (`apps/api/test/ambiente-banco.ts`, `subirAmbienteBanco(opcoes?)`): sobe o contêiner; provisiona os papéis com a mesma função do `pnpm db:papeis` (`provisionarPapeis`), com senhas aleatórias; aplica as migrations como `corteo_admin` (`migrar: false` pula isto; `preparar` roda como superusuário antes dos papéis); devolve `urlSuper`, `urlApp` (`corteo_app`), `urlAdmin` (`corteo_admin`), `poolAdmin` e `parar()`. A conexão da aplicação é sempre a do papel `corteo_app`; o superusuário só prepara cenário.
- **Verificação de isolamento** (`apps/api/test/verificar-isolamento.ts`): `medirVazamento(executor, barbeariaId, tabela)` conta linhas de outras barbearias visíveis no escopo de uma barbearia e linhas visíveis sem barbearia; `houveVazamento` é verdadeiro se qualquer contagem for maior que zero. É a base da **prova de sensibilidade**: o teste desabilita a RLS e exige que a verificação detecte o vazamento (se a RLS for removida, a prova falha).
- **Verificação de catálogo** (`apps/api/test/verificar-catalogo.ts`, `auditarCatalogo`): toda tabela de `public` com `tenant_id` precisa de `ENABLE`, `FORCE` e ao menos uma política; tabelas sem `tenant_id` só podem estar em `TABELAS_SEM_TENANT` (`barbearia` e as tabelas globais de identidade). Só a política padrão é aceita, salvo `leitura_dos_proprios_vinculos` em `vinculo` (permissiva, só `SELECT`, só `corteo_app`, por `app.conta_id`). Tabela de negócio nova sem RLS quebra o teste.
- **Catálogo dos testes de integração do isolamento** (todos com PostgreSQL real, `*.integration.spec.ts`):

| Arquivo | O que prova |
| --- | --- |
| `src/infrastructure/papeis-banco.integration.spec.ts` | atributos dos papéis; `corteo_app` não assume `corteo_admin`; transferência do schema `drizzle`; `barbearia` só leitura e `CHECK` do código; função `habilitar_isolamento_por_barbearia` (efeito, recusas, não executável pela aplicação); idempotência e troca de senha |
| `src/infrastructure/executor-transacional.integration.spec.ts` | leitura isolada por barbearia; "sem tenant" em conexão nova e reutilizada; configuração não vaza após falha; UUID inválido recusado; falha fechada com `BYPASSRLS`/superusuário; prova de sensibilidade; sonda de saúde; `SET row_security = off` não abre a leitura |
| `src/infrastructure/isolamento-escrita.integration.spec.ts` | `INSERT`, `UPDATE` (inclusive troca de `tenant_id`) e `DELETE` cruzados; tentativas de contornar a RLS (`SET ROLE corteo_admin`, `TRUNCATE`, `GRANT`, `SET row_security = off`); catálogo |
| `src/infrastructure/executor-concorrencia.integration.spec.ts` | pool de 2 conexões com ~50 transações intercaladas de dois tenants, incluindo rollback; configuração não persiste após commit nem rollback; falha de rollback descarta a conexão |
| `src/nucleo/barbearia/infrastructure/barbearia.integration.spec.ts` | criação e consulta por código; duplicidade; inativa e inexistente indistinguíveis; aplicação só lê; `CHECK` do código |
| `src/cli/criar-barbearia.integration.spec.ts` | CLI: criação, duplicidade sem efeito colateral, entrada inválida sem tocar o banco, sem `DATABASE_ADMIN_URL`, banco indisponível sem vazar URL ou senha, `--ajuda` |

- **Convenção para tabelas de negócio novas:** a spec que cria a tabela chama `habilitar_isolamento_por_barbearia` na migration, e a verificação de catálogo e um teste de leitura/escrita cruzada com dois tenants entram na mesma spec.
- **Gate:** esses testes rodam em `pnpm test:integration`, no job `complementar` do CI, **fora do gate de merge** (risco em `QA.md` §3).

### 4.4 Vínculos, guardas e auditoria (spec 0005, implementado)

- **Marcação de rotas** (`apps/api/test/verificar-marcacoes.ts`, usado por `src/shared/autenticacao/marcacoes.app.spec.ts`): toda rota tem exatamente uma marcação entre `@Publica()`, `@SemBarbearia()` e `@Papeis(...)`, somando handler e classe; controllers fictícios provam que a falta e o excesso são acusados.
- **Sem Docker:** testes de domínio (último administrador), de casos de uso e de app (`src/modules/identidade-acesso/*.app.spec.ts`), guarda, paginação e publicador de eventos.
- **Integração:** `catalogo-vinculo` (exceção de política), `vinculo-isolamento` (leitura por conta e privilégios), `criar-administrador` (CLI), `leitura-vinculos-proprios`, `entrada-por-codigo` (simultâneas, evento, limite), `alteracao-acesso` (corrida entre administradores) e `vinculo-barbeiro-auditoria`.
- **E2E:** `e2e/api/{acessos,vinculos,entrada-codigo,alteracao-acessos,auditoria-acessos}.spec.ts` e `e2e/web/barbearias.spec.ts`. A preparação (`e2e/web/auxiliar-barbearias.ts` e os specs de API) cria barbearia e administrador pelas CLIs compiladas de `apps/api/dist/cli/`, com `DATABASE_ADMIN_URL` no ambiente.

### 4.5 Catálogo de serviços (spec 0006, implementado)

- **Unitário:** `modules/servicos/domain/{servico,texto}.spec.ts`, `shared/listagem.spec.ts` e, na web, `componentes/dinheiro.spec.ts`.
- **App (sem Docker):** `modules/servicos/servicos.app.spec.ts`, `servicos-alteracao.app.spec.ts` e `servicos-listagem.app.spec.ts`, com repositórios fictícios.
- **Integração:** `modules/servicos/infrastructure/servicos{,-alteracao,-ativacao,-listagem}.integration.spec.ts`: catálogo e vazamento entre barbearias, FK composta, privilégios, unicidade, travas entre categoria e serviço, busca e ordenação.
- **E2E:** `e2e/api/servicos.spec.ts` e `e2e/web/servicos.spec.ts`.

### 4.6 Profissionais (spec 0007, implementado)

- **Unitário:** `modules/profissionais/domain/profissional.spec.ts`, `modules/identidade-acesso/application/{garantir,desativar}-vinculo-barbeiro.spec.ts` e, na web, `componentes/dados-profissional.spec.ts`.
- **App (sem Docker):** `modules/profissionais/profissionais.app.spec.ts`.
- **Integração:** `modules/profissionais/infrastructure/profissionais{,-alteracao,-conta,-listagem,-servicos}.integration.spec.ts`; `vinculo-barbeiro-auditoria` (§4.4) passou a exercitar os contratos novos. As implementações reais dos contratos entre módulos são montadas por `apps/api/test/contrato-identidade.ts` e `contrato-servicos.ts`.
- **E2E:** `e2e/api/profissionais.spec.ts`, `e2e/api/profissionais-vinculo.spec.ts` e `e2e/web/profissionais.spec.ts`.

### 4.7 Horários dos profissionais (spec 0008, implementado)

- **Unitário (TDD):** `modules/profissionais/domain/horarios/{disponibilidade,jornada,excecoes}.spec.ts`, `shared/fuso.spec.ts` (America/New_York, America/Santiago e America/Sao_Paulo) e, na web, `componentes/horarios.spec.ts`.
- **App (sem Docker):** `modules/profissionais/horarios.app.spec.ts`: papéis, `404` único, `400` por campo, `no-store` e motivo fora de resposta e de log.
- **Integração:** `modules/profissionais/infrastructure/horarios/horarios.integration.spec.ts`: catálogo, grants, FK, `CHECK`, A×B, concorrência, `periodo` perto da meia-noite UTC com relógio fixo e datas de transição.
- **E2E:** `e2e/api/profissionais-horarios.spec.ts` e `e2e/web/profissionais-horarios.spec.ts`, incluindo o navegador em outro fuso.

### 4.8 Clientes (spec 0009, implementado)

- **Unitário:** `modules/clientes/domain/{cliente,cpf,telefone,nome-de-conta}.spec.ts`, `shared/email.spec.ts` e, na web, `componentes/dados-cliente.spec.ts`. CPFs **gerados** (`apps/api/test/cpf-ficticio.ts`).
- **App (sem Docker):** `modules/clientes/presentation/clientes.app.spec.ts`: papéis, `no-store`, `contaId`, `400`/`404`/`409`, máscara e PII fora de respostas e logs.
- **Integração:** `modules/clientes/infrastructure/clientes.integration.spec.ts` (RLS, grants, FK, `CHECK`, CPF, fuso, auditoria, listagem, consumidor) e `cli/reconciliar-clientes.integration.spec.ts` (migration `0013` sobre base existente e CLI).
- **E2E:** `e2e/api/clientes.spec.ts` e `e2e/web/clientes.spec.ts`.

### 4.9 App mobile (spec 0010, implementado; ADR 0032)

- **Componente (`apps/mobile/__tests__`, Jest):** telas e estados de sessão, cadastro, código, barbearia e papel, abrindo as rotas reais com `expo-router/testing-library`; `fetch` e cofre simulados (`apoio.ts`, `preparo.ts`); dois toques no envio.
- **Acessibilidade e log:** rótulo e `minHeight` ≥ 48 nos controles; contraste 4,5:1 dos tokens de texto; `console` sem e-mail, nome, senha, código ou token. O teste de tema compila o CSS real com a CLI do Tailwind e informa o tema pelo `colorScheme.set` do NativeWind (cobre só a tela de login).
- **Cliente (`packages/cliente-api/src/*.test.ts`, Vitest):** modo `corpo` e modo cookie com `fetch` falso.
- **E2E (`e2e/api/cliente-modo-corpo.spec.ts`):** o cliente em modo `corpo` contra a API real, sem o app.
- **Limites:** o Jest não calcula layout nem roda o app nativo; execução em aparelho fica no checklist manual (plano 0010 §6).

### 4.10 Agendamentos (spec 0011, implementado; ADR 0033)

- **Unitário:** fim e leitura do pedido, matriz de cancelamento (limites exatos), contenção em janelas (inclusive horário de verão), erro de exclusão, casos de uso e filtros da listagem.
- **App (`agendamentos.app.spec.ts`, sem Docker):** `400`/`403`/`404`/`409`/`422`, chaves da resposta por papel, CORS com `Idempotency-Key` e sentinelas de texto livre em erro e log (inclusive no `500`).
- **Integração (`agendamentos-persistencia` e `agendamentos-regras`; apoio em `apps/api/test/agendamentos-integracao.ts`):** restrição sozinha com SQL direto, criações e cancelamentos simultâneos, idempotência, grants, RLS, FKs entre barbearias, evento e auditoria no commit e no rollback.
- **E2E (`e2e/api/agendamentos.spec.ts`):** criar, conflito, cancelar e permissões; executado com a suíte completa (193 testes).

### 4.11 Horários disponíveis (spec 0012, implementado; ADR 0034)

- **Unitário:** janela do cliente nos limites, grade (âncora, faixas contíguas, maior intervalo, horário de verão), casos de uso da consulta e da escolha.
- **App:** `400` x `422`, permissões por papel, rota não capturada por `:id`, `422` do intervalo de início.
- **Integração:** `agendamentos-disponibilidade` (exceções e ocupações), `agendamentos-qualquer` (corrida, repetição, isolamento), `agendamentos-coerencia` (todo início oferecido é aceito pela criação, inclusive perto da meia-noite e no horário de verão) e `agendamentos-desempenho` (número de consultas, `EXPLAIN` de `ocupacoes` como `corteo_app` e tempo).
- **Cliente:** `422` vira erro de validação (`erros-de-regra.test.ts`).
- **E2E:** consulta, criação com profissional escolhido e com "qualquer" e campo do intervalo na web; datas sempre relativas a hoje.
- **Desempenho medido:** 20 profissionais, passo de 1 minuto, 21 a 23 ms; 13 consultas, sem crescer com os profissionais. O plano de `ocupacoes` depende das estatísticas; o teste não impõe limite apertado de tempo.

### 4.12 Tempo real (spec 0013, implementado; ADR 0035)

- **Unitário:** matriz do filtro, mapeamento (chaves exatas, fuso e meia-noite), conexões com relógio fixo e `pulsar()`; no cliente, leitor de SSE e reconexão com tempo falso.
- **App (`eventos.app.spec.ts`, sem Docker):** `401`/`400`/`403`/`503`, cabeçalhos, log sem dados e corte do cliente que não lê. `supertest` não lê o fluxo: use `test/fluxo-sse.ts`.
- **Integração (`eventos.integration.spec.ts` e `horarios.integration.spec.ts`):** isolamento, papéis, sessão, vínculo e papel revogados, limite, vencimento, desligamento e emissão após o commit.
- **E2E:** `e2e/api/eventos.spec.ts` (o `request` do Playwright não lê o fluxo: usa o cliente de `packages/` em modo `corpo`), `e2e/web/eventos.spec.ts` e `eventos-ciclo.spec.ts` (aba oculta, sair, trocar de barbearia).
- **App mobile:** `__tests__/ao-vivo.test.tsx`, com `fluxoFalso()` (o `Response` do Jest não transmite em partes).

> ⚠ A DEFINIR: dublês de Mercado Pago, Supabase Storage e Expo Push (fake, sandbox ou dublê) — impacto: specs de integração — dono: Bruno Lucildo

## 5. Testes que o projeto exige por decisão

Aprovados pelo responsável em 2026-12-22 (G4 do bloco 2):

- **Isolamento entre tenants:** provar que uma barbearia não lê nem escreve dados de outra (ADR 0004). Implementado na spec 0002 (§4.3).
- **Conflito de agenda:** provar que dois agendamentos simultâneos no mesmo horário não coexistem (ADR 0009). Implementado na spec 0011 (§4.10).
- **Idempotência de pagamento:** o mesmo evento do gateway não é processado duas vezes (`BUSINESS.md` 6.4).

Esses testes são obrigatórios na suíte, mas **não** são gate de merge (`QA.md` seção 3).

## 6. Testes de contrato

O OpenAPI é gerado do código (`@nestjs/swagger`) e o cliente tipado é gerado dele (`openapi-typescript` e `openapi-fetch`); a coerência é provada por `pnpm verificar:contrato` (§4.1) e pelo teste `openapi.app.spec.ts`, que confere os códigos 200 e 503 de `/v1/saude`. `verificar:contrato` repete a prova para o app mobile (spec 0010).

## 7. Como escrever um teste novo

*Origem: modelo — aprovado no G4.*

1. Escolha o nível mais baixo que prova o comportamento.
2. Escreva o teste antes quando for regra de domínio.
3. Use dados fictícios.
4. Rode o teste sozinho e depois a suíte do gate.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Pirâmide, TDD no domínio, Postgres real | decidido | R5A, 2026-12-22 | testes | — |
| E2E sempre com Playwright; mobile só componente por ora | decidido | R7C, 2026-12-22 | testes | — |
| Cobertura numérica em `domain` e `application` | decidido (valor A DEFINIR) | R5A | gate | Bruno Lucildo |
| Sem exclusões de teste | decidido | R5A | cobertura | — |
| Testes obrigatórios de isolamento, de agenda e de idempotência | decidido | G4 do bloco 2, 2026-12-22 | qualidade | — |
| Executor Vitest + unplugin-swc, testcontainers, convenção `*.integration.spec.ts`, Playwright com portas fixas | premissa não confirmada (ADR 0016 e 0019) | spec 0001 | scripts | Bruno Lucildo |
| Helper único de ambiente de banco, prova de sensibilidade, verificação de catálogo e catálogo de testes de isolamento | premissa não confirmada (ADR 0020) | spec 0002 | testes de integração | Bruno Lucildo |
| Porta `Relogio` (`agora()`, `RelogioSistema`, `RelogioFixo`), implementada na spec 0003 | premissa não confirmada | plano da spec 0001 | testes de agenda | Bruno Lucildo |
| Dublês em memória de conta, sessão e limite; helpers de E2E de autenticação; E2E de API e de web da 0003 | premissa não confirmada (ADRs 0021 a 0023) | spec 0003 | testes de identidade | Bruno Lucildo |
| Verificação do contrato (`verificar:contrato`) | premissa não confirmada (ADR 0018) | spec 0001 | web e mobile | Bruno Lucildo |
| Dublê de e-mail: captura em arquivo e `fetch` simulado para o Resend | premissa não confirmada (ADR 0024) | spec 0004 | testes de recuperação | Bruno Lucildo |
| Verificação de marcação de rotas, exceção de catálogo e E2E preparado pelas CLIs | premissa não confirmada (ADR 0025) | spec 0005 | testes de autorização | Bruno Lucildo |
| Vitest na web para lógica pura | premissa não confirmada | spec 0006 | web | Bruno Lucildo |
| Auxiliares de `apps/api/test/` com as implementações reais dos contratos entre módulos | premissa não confirmada (ADR 0029) | spec 0007 | testes de integração | Bruno Lucildo |
| Dublês de integrações (gateway, arquivos, push) | A DEFINIR | R5A | specs de integração | Bruno Lucildo |
