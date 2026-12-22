# API — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, o OpenAPI gerado pela API.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Estilo e contrato

- **REST** (contexto inicial §6).
- **OpenAPI gerado** a partir do NestJS e **cliente tipado gerado** para web e mobile (ADR 0011).
- Identificadores de rotas em **português sem acento** (R7A3), p. ex. `/agendamentos`.

> ⚠ A DEFINIR: ferramenta de geração do cliente tipado — impacto: monorepo e CI — dono: Bruno Lucildo

## 2. Autenticação

Autenticação própria: token de acesso curto e refresh com rotação, com sessões em tabela (ADR 0006). Papel e barbearia vêm do vínculo da conta (ADR 0005).

> ⚠ A DEFINIR: como a requisição informa a barbearia (cabeçalho, subdomínio, claim no token) — impacto: toda rota e a RLS — dono: Bruno Lucildo

## 3. Itens ainda não decididos

> ⚠ A DEFINIR: versionamento da API — impacto: evolução de contratos — dono: Bruno Lucildo
> ⚠ A DEFINIR: formato de erro padrão — impacto: web, mobile e testes — dono: Bruno Lucildo
> ⚠ A DEFINIR: paginação, filtros e ordenação — impacto: listagens — dono: Bruno Lucildo
> ⚠ A DEFINIR: rate limit — impacto: segurança — dono: Bruno Lucildo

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
| Rotas em português sem acento | decidido | R7A3, 2026-12-22 | nomes | — |
| SSE para tempo real | decidido | R5A, 2026-12-22 | agenda | — |
| Identificação da barbearia na requisição | A DEFINIR | R4 | rotas e RLS | Bruno Lucildo |
| Versionamento, erro, paginação, rate limit | A DEFINIR | R4c | contratos | Bruno Lucildo |
| Autenticidade do webhook e idempotência | A DEFINIR | contexto §5.4 | financeiro | Bruno Lucildo |
| SSE no React Native e em várias instâncias | A DEFINIR | R5A | mobile e escala | Bruno Lucildo |
