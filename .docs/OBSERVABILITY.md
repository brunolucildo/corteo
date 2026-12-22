# OBSERVABILITY — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, a configuração no repositório.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Aprovado (R5B, 2026-12-22)

- **Logs estruturados** (JSON) com **id de correlação**.
- **Health checks** da API.
- **Captura de erros** por serviço com plano gratuito (ferramenta **a conferir**; Sentry foi citado como exemplo, sem decisão).
- **Traces e métricas:** ficam para depois.

## 2. O que nunca é logado

- Senhas e tokens (acesso, refresh, redefinição de senha).
- Dados pessoais: e-mail, telefone, CPF e data de nascimento.
- Payload completo de webhooks do gateway.

## 3. Itens ainda não decididos

> ⚠ A DEFINIR: ferramenta de captura de erros e biblioteca de log — impacto: dependências e custo — dono: Bruno Lucildo
> ⚠ A DEFINIR: convenções de nome de campos e níveis de log — impacto: consistência — dono: Bruno Lucildo
> ⚠ A DEFINIR: observabilidade do app mobile e do web (erros no cliente) — impacto: depuração — dono: Bruno Lucildo
> ⚠ A DEFINIR: alertas, dashboards e onde consultar logs no ambiente de demonstração — impacto: operação — dono: Bruno Lucildo
> ⚠ A DEFINIR: como testar que dados proibidos não vazam para logs — impacto: LGPD — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Logs estruturados, id de correlação, health checks, captura de erros | sugestão aprovada | R5B, 2026-12-22 | API | — |
| Lista "nunca logar" | decidido | R5B, 2026-12-22 | LGPD | — |
| Ferramentas, convenções, alertas, cliente | A DEFINIR | R5B | operação | Bruno Lucildo |
