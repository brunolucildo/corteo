# API — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, o OpenAPI gerado pela API.
> **Status:** alvo; implementado até aqui: `GET /v1/saude`, `problem+json`, correlação, CORS e geração do OpenAPI (spec 0001)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Estilo e contrato

- **REST** (contexto inicial §6).
- **OpenAPI gerado** a partir do NestJS e **cliente tipado gerado** para web e mobile (ADR 0011).
- Identificadores de rotas em **português sem acento** (R7A3), p. ex. `/agendamentos`.

**Implementado (premissa não confirmada, ADR 0016):** `@nestjs/swagger` gera o OpenAPI (`pnpm cliente:gerar` produz `apps/api/openapi.json`, **não versionado**) e `openapi-typescript` mais `openapi-fetch` geram o cliente em `packages/cliente-api` (`src/gerado/`, também não versionado). `typecheck`, `build` e `test:e2e` regeneram o cliente. `pnpm verificar:contrato` prova que mudar o contrato quebra a compilação da web. A documentação interativa da API não é exposta nesta spec.

## 1.1 Rotas existentes

| Método e caminho | Resposta | Observação |
| --- | --- | --- |
| `GET /v1/saude` | `200` `{ estado: "ok", componentes: { api: "ok", banco: "ok" } }` | `operationId: obterSaude`; sem autenticação |
| `GET /v1/saude` com banco fora | `503` `application/problem+json` com `componentes: { api: "ok", banco: "indisponivel" }` | a API sobe sem banco e consulta com timeout curto (2 s) |

O prefixo global `v1` é aplicado a todas as rotas; a rota sem prefixo (`/saude`) devolve 404.

## 1.2 Erros, correlação e CORS (premissa não confirmada, ADR 0017)

- **Erro:** `application/problem+json` com `type` (`about:blank`), `title`, `status`, `detail`, `instance` (sem query string) e `correlationId`; no 503, também `componentes`. Erros 5xx não expõem mensagem nem stack.
- **Correlação:** `X-Correlation-Id` aceito se casar `^[A-Za-z0-9._-]{8,64}$`, senão a API gera um UUID; sempre devolvido no cabeçalho da resposta e no `correlationId`.
- **CORS:** apenas a origem da variável `WEB_ORIGEM`, métodos `GET` e `HEAD`; sem a variável, nenhum cabeçalho CORS é enviado.

## 2. Autenticação

Autenticação própria: token de acesso curto e refresh com rotação, com sessões em tabela (ADR 0006). Papel e barbearia vêm do vínculo da conta (ADR 0005).

> **Decidido (2026-12-22):** a requisição informa a barbearia no cabeçalho `X-Barbearia`, validado contra os vínculos ativos da conta; o token identifica a conta, não a barbearia.

## 3. Itens ainda não decididos

> **Decidido (2026-12-22):** versionamento por prefixo `/v1`.
> **Decidido (2026-12-22):** erro no formato `application/problem+json` (RFC 9457).
> **Decidido em parte (2026-12-22):** paginação por página e tamanho (padrão 20, máximo 100). ⚠ A DEFINIR: filtros e ordenação — definidos na spec 0006 — dono: Bruno Lucildo
> **Decidido em parte (2026-12-22):** login e pedidos sensíveis: 5 falhas em 15 minutos por conta e origem, com bloqueio de 15 minutos. ⚠ A DEFINIR: limites das demais rotas — dono: Bruno Lucildo

## 4. Idempotência e webhooks

- O webhook do Mercado Pago **não pode gerar processamento duplicado de pagamento** (`BUSINESS.md` 6.4). O evento recebido é registrado para garantir isso.
- Payloads completos de webhooks não são logados.

> ⚠ A DEFINIR: validação de autenticidade do webhook e chave de idempotência — impacto: segurança do financeiro — dono: Bruno Lucildo (conferir a documentação do provedor)

## 5. Tempo real (SSE)

- O servidor avisa mudanças de disponibilidade da agenda por **SSE** (ADR 0012). A validação final é sempre do servidor, na confirmação do agendamento.

> ⚠ A DEFINIR: biblioteca de SSE no React Native e autenticação do fluxo — impacto: app mobile — dono: Bruno Lucildo
> ⚠ A DEFINIR: comportamento com mais de uma instância da API (hoje a hospedagem é A DEFINIR) — impacto: escala — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| REST, OpenAPI gerado, cliente tipado gerado | decidido | contexto §6 e R4c, 2026-12-22 | contratos | — |
| Ferramentas do contrato: `@nestjs/swagger`, `openapi-typescript`, `openapi-fetch`; arquivos gerados não versionados | premissa não confirmada (ADR 0016 e 0018) | spec 0001 | monorepo e CI | Bruno Lucildo |
| Detalhes do `problem+json` (`about:blank`, `correlationId`, `componentes` no 503), `X-Correlation-Id` e CORS por `WEB_ORIGEM` | premissa não confirmada (ADR 0017) | spec 0001 | contratos | Bruno Lucildo |
| Rotas em português sem acento | decidido | R7A3, 2026-12-22 | nomes | — |
| SSE para tempo real | decidido | R5A, 2026-12-22 | agenda | — |
| Identificação da barbearia na requisição: cabeçalho `X-Barbearia` | decidido | quiz da Fase 1, 2026-12-22 | rotas e RLS | — |
| Versionamento `/v1`, erro `problem+json`, paginação por página e tamanho, rate limit de login | decidido | quiz da Fase 1, 2026-12-22 | contratos | — |
| Autenticidade do webhook e idempotência | A DEFINIR | contexto §5.4 | financeiro | Bruno Lucildo |
| SSE no React Native e em várias instâncias | A DEFINIR | R5A | mobile e escala | Bruno Lucildo |
