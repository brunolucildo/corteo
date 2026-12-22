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
| Componente (mobile) | telas do app | por ora, **único** teste automatizado do mobile |

- **TDD** nas regras de domínio (cálculos e disponibilidade); nos demais, testes depois do código.
- **Meta de cobertura:** numérica, só em `domain` e `application`. Valor **A DEFINIR**.
- **O que não testar:** nada específico (nenhuma exclusão registrada).

## 3. E2E

- **Playwright** para a web e para a API HTTP.
- **Exceção registrada pelo responsável:** o app mobile nativo não é coberto pelo Playwright; por ora é testado apenas com testes de componente, e o E2E mobile será decidido na Fase 4.

## 4. Como o ambiente de teste é montado

- Fakes versus reais: banco **real**. Gateway (Mercado Pago), e-mail (Resend), Supabase Storage e Expo Push: **A DEFINIR** (fake, sandbox ou dublê).
- Dados: nunca dados reais de pessoas (`RULES.md`); os testes usam valores sentinela fictícios.

### 4.1 Executor e convenções (implementado)

- **Executor:** Vitest 5 com `unplugin-swc` (para os metadados de decorators do NestJS), em `apps/api` (`vitest.config.ts` e `vitest.integration.config.ts`). A web e o mobile ainda não têm testes de componente.
- **Nomes:** `*.spec.ts` roda sem Docker (`pnpm test`), inclusive os testes de app com `@nestjs/testing` e `supertest` (`*.app.spec.ts`). `*.integration.spec.ts` **exige Docker** e só roda em `pnpm test:integration`. Os arquivos ficam ao lado do código testado.
- **Banco nos testes de integração:** `testcontainers` / `@testcontainers/postgresql` sobem um contêiner **próprio** `postgres:18-alpine` por arquivo, aplicam as migrations (migrator do `drizzle-orm`) e o derrubam ao final; o banco do `docker-compose.yml` não é usado (ADR 0019). Timeouts: 60 s por teste e 120 s por hook; arquivos em série.
- **E2E:** Playwright (chromium) em `e2e/api` e `e2e/web`, configuração em `playwright.config.ts`. Portas fixas em `e2e/portas.ts` (API 3100, API com banco fora 3101, porta sem servidor 3102, web 3200). Pré-requisito: `pnpm db:up` e migrations aplicadas; `pnpm test:e2e` faz o build antes (a URL da API é embutida no build da web).
- **Contrato:** `pnpm verificar:contrato` altera o OpenAPI, regenera o cliente e exige que o typecheck da web falhe; depois restaura e exige que passe. Responde ao item da seção 6.

### 4.2 Relógio injetável (porta `Relogio`) — definido aqui, a implementar na spec 0003

As regras de agenda dependem de data e hora; nenhum código de negócio deve chamar `Date.now()` ou `new Date()` diretamente. Contrato proposto (premissa não confirmada; **ainda não existe no código**, a spec 0003 o implementa):

- Porta `Relogio` na camada `domain` (ou `shared`), com um único método `agora(): Date` (instante UTC).
- Implementação de produção `RelogioSistema` em `infrastructure`, injetada pelo NestJS.
- Implementação de teste `RelogioFixo` (instante fixo, avançável), usada nos testes unitários e de integração.
- O fuso da barbearia é aplicado por quem consome o instante, nunca pelo relógio (datas em UTC, `ARCHITECTURE.md` §6).

> ⚠ A DEFINIR: dublês de Mercado Pago, e-mail, Supabase Storage e Expo Push (fake, sandbox ou dublê) — impacto: specs de integração — dono: Bruno Lucildo

## 5. Testes que o projeto exige por decisão

Aprovados pelo responsável em 2026-12-22 (G4 do bloco 2):

- **Isolamento entre tenants:** provar que uma barbearia não lê nem escreve dados de outra (ADR 0004).
- **Conflito de agenda:** provar que dois agendamentos simultâneos no mesmo horário não coexistem (ADR 0009).
- **Idempotência de pagamento:** o mesmo evento do gateway não é processado duas vezes (`BUSINESS.md` 6.4).

Esses testes são obrigatórios na suíte, mas **não** são gate de merge (`QA.md` seção 3).

## 6. Testes de contrato

O OpenAPI é gerado do código (`@nestjs/swagger`) e o cliente tipado é gerado dele (`openapi-typescript` e `openapi-fetch`); a coerência é provada por `pnpm verificar:contrato` (§4.1) e pelo teste `openapi.app.spec.ts`, que confere os códigos 200 e 503 de `/v1/saude`. Quando houver o app mobile, repetir a prova para ele.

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
| Porta `Relogio` (`agora()`, `RelogioSistema`, `RelogioFixo`) | premissa não confirmada; a implementar na spec 0003 | plano da spec 0001 | testes de agenda | Bruno Lucildo |
| Verificação do contrato (`verificar:contrato`) | premissa não confirmada (ADR 0018) | spec 0001 | web e mobile | Bruno Lucildo |
| Dublês de integrações (gateway, e-mail, arquivos, push) | A DEFINIR | R5A | specs de integração | Bruno Lucildo |
