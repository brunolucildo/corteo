# 0017 — Formato de erro `problem+json`, correlação e log sem query string

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
`API.md` já decidiu o erro em `application/problem+json` (RFC 9457) e `OBSERVABILITY.md` exige logs estruturados com id de correlação e nenhum dado pessoal. A spec 0001 precisou fixar o formato concreto. Este ADR registra os detalhes como **premissa não confirmada**.

## Decisão
1. **Corpo de erro** (`Content-Type: application/problem+json`): `type` (`about:blank`), `title` (texto padrão HTTP em inglês), `status`, `detail` (pt-BR), `instance` (caminho **sem query string**) e `correlationId`. Para `503`, o campo extra `componentes` (ex.: `{ api: 'ok', banco: 'indisponivel' }`) indica qual dependência falhou.
2. **Erros 5xx:** o `detail` é genérico ("Erro interno. Informe o identificador de correlação ao suporte." ou "Serviço indisponível."); mensagem, stack e causa nunca chegam ao cliente. Erros 4xx repassam a mensagem do `HttpException`, exceto o texto do roteador ("Cannot GET /x?y"), trocado por "Rota não encontrada." porque ecoa a URL completa.
3. **Correlação:** o cabeçalho `X-Correlation-Id` é aceito se casar `^[A-Za-z0-9._-]{8,64}$`; caso contrário, a API gera um UUID. O valor é devolvido no cabeçalho da resposta, no `correlationId` do problema e em todo log da requisição.
4. **Log de requisição** (um evento `requisicao` por resposta): `metodo`, `caminho` (sem query string), `status`, `duracaoMs` e `correlationId`. Erro 5xx gera ainda `erro_nao_tratado` com `status`, `tipoErro` (só o nome da classe) e `correlationId`.
5. **Teste de vazamento:** `observabilidade.app.spec.ts` envia valores sentinela (e-mail, telefone, CPF, senha e token fictícios) na query, no corpo e nos cabeçalhos e falha se qualquer um aparecer no log ou na resposta; o teste de integração de saúde prova que a string de conexão do banco não vaza no 503.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| `type` com URI própria por erro | mais expressivo | exige catálogo e páginas | `about:blank` é válido na RFC e suficiente no esqueleto |
| Formato de erro próprio | livre | cada cliente precisa conhecê-lo | `problem+json` já foi decidido |
| Logar a URL completa | depuração simples | query pode conter e-mail, telefone ou token | proibido por `OBSERVABILITY.md` §2 |
| Confiar em qualquer `X-Correlation-Id` | simples | injeção de log e ids gigantes | validar por padrão |
| `traceparent` (W3C) | padrão de traces | traces ficam para depois | adiar |

## Consequências
- Positivas: erro uniforme e seguro; rastreio ponta a ponta por um id; sem vazamento de dado pessoal por URL.
- Negativas: `detail` em pt-BR e `title` em inglês misturam idiomas; `type` único limita o tratamento programático (clientes usam `status` e `componentes`).
- Impacto em código, operação e time: toda spec nova que cria erro de domínio estende `montarProblema` (`apps/api/src/shared/filtro-problema.ts`); campos de log novos devem ser escalares e revisados contra a lista "nunca logar".
