# OBSERVABILITY — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, a configuração no repositório.
> **Status:** logger, correlação e saúde implementados (spec 0001); captura de erros, traces e métricas não
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Aprovado (R5B, 2026-12-22)

- **Logs estruturados** (JSON) com **id de correlação**.
- **Health checks** da API.
- **Captura de erros** por serviço com plano gratuito (ferramenta **a conferir**; Sentry foi citado como exemplo, sem decisão).
- **Traces e métricas:** ficam para depois.

## 2. O que nunca é logado

- Senhas e tokens (acesso, refresh, redefinição de senha).
- Dados pessoais: nome, e-mail, telefone, CPF e data de nascimento.
- Payload completo de webhooks do gateway.

## 3. Implementado no esqueleto (premissa não confirmada, ADR 0016 e 0017)

- **Logger JSON próprio** (`apps/api/src/shared/logger-json.ts`): uma linha por evento em stdout, com `timestamp` (ISO 8601 UTC), `nivel` (`info`, `warn` ou `error`) e `mensagem`, mais campos escalares (`string`, `number` ou `boolean`). Não aceita objetos, de propósito, para que dado pessoal não entre por acidente.
- **Evento `requisicao`**, um por resposta: `metodo`, `caminho` (**sem query string**), `status`, `duracaoMs` e `correlationId`; `abortada: true` quando a conexão fecha antes do fim da resposta (spec 0013).
- **Evento `erro_nao_tratado`**, para respostas 5xx: `status`, `tipoErro` (só o nome da classe, nunca mensagem ou stack) e `correlationId`.
- **Correlação:** o cabeçalho `X-Correlation-Id` recebido é aceito se casar `^[A-Za-z0-9._-]{8,64}$`; senão a API gera um UUID. O id volta no cabeçalho da resposta, no `correlationId` do `problem+json` e em todo log da requisição.
- **Health check:** `GET /v1/saude` (200 com API e banco; 503 `problem+json` com `componentes` quando o banco cai).
- **Teste de vazamento:** `apps/api/src/shared/observabilidade.app.spec.ts` envia e-mail, telefone, CPF, senha e token fictícios na query, no corpo e nos cabeçalhos e falha se algum aparecer no log ou na resposta; o teste de integração de saúde prova que a string de conexão não vaza no 503. Todo campo de log novo deve ser escalar e passar por esse tipo de teste.

**Clientes (spec 0009):** a API loga o caminho **sem query**, o que cobre a busca por nome, telefone ou e-mail. **Proxy ou hospedagem futuros não podem registrar a query de `/v1/clientes`.** O erro do PostgreSQL traz o valor repetido (CPF) e o do Drizzle, os parâmetros: nunca logar `message`, `detail` ou stack. A falha do consumidor do evento registra `falha_consumidor_evento` só com o nome do evento e o tipo do erro; a CLI `cliente:reconciliar` imprime só a quantidade.

## 4. Itens ainda não decididos

> ⚠ A DEFINIR: ferramenta de captura de erros — impacto: dependências e custo — dono: Bruno Lucildo
> ⚠ A DEFINIR: convenções formais de campos e níveis além dos acima (ex.: nível `debug`, redação automática) — impacto: consistência — dono: Bruno Lucildo
> ⚠ A DEFINIR: observabilidade do app mobile e do web (erros no cliente) — impacto: depuração — dono: Bruno Lucildo
> ⚠ A DEFINIR: alertas, dashboards e onde consultar logs no ambiente de demonstração — impacto: operação — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Logs estruturados, id de correlação, health checks, captura de erros | sugestão aprovada | R5B, 2026-12-22 | API | — |
| Lista "nunca logar" | decidido | R5B, 2026-12-22 | LGPD | — |
| Logger JSON próprio, campos, correlação por `X-Correlation-Id` e teste de vazamento | premissa não confirmada (ADR 0016 e 0017) | spec 0001 | API | Bruno Lucildo |
| Captura de erros, alertas, observabilidade de cliente | A DEFINIR | R5B | operação | Bruno Lucildo |
