# COMPLIANCE — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> Este documento **não é parecer jurídico**. Onde o responsável não sabe a resposta, o item fica **A DEFINIR**, com quem deve responder.

## 1. Norma aplicável

- **LGPD**, obrigatória desde o início (confirmado por Bruno Lucildo em 2026-12-22, contexto inicial §7).
- Contexto: hoje o Corteo é projeto de portfolio, sem usuários reais. A obrigação foi assumida como requisito de projeto, com efeito imediato no desenho.

> ⚠ A DEFINIR: se alguma outra norma se aplica (ex.: regras do gateway de pagamento) — impacto: dados e fluxos de cobrança — dono: Bruno Lucildo

## 2. Dados cobertos

Nome, e-mail, telefone, CPF e data de nascimento (R5C). Finalidade formal e base legal de cada um: **A DEFINIR** (ver `DATA.md` seção 3).

## 3. Decisões já tomadas

| Tema | Decisão | Origem |
| --- | --- | --- |
| Pedido de exclusão | **Anonimizar** dados pessoais e manter registros de histórico e financeiro (ADR 0014) | R5C |
| Consentimento | Registrar aceite de termos e política de privacidade com **data e versão** | R5C |
| Auditoria | Registro das operações administrativas (4 grupos em `SECURITY.md`) | R5C |
| Logs | Nunca registrar senhas, tokens, dados pessoais ou payload completo de webhooks | R5B |
| Dados em teste | Sem dados reais de pessoas em teste, exemplo ou log | `RULES.md` |

## 4. Pontos que precisam de parecer ou de decisão do responsável

> ⚠ A DEFINIR: base legal de cada tratamento (consentimento, execução de contrato, outra) — impacto: cadastro e cobrança — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: prazos de retenção por tipo de dado — impacto: jobs de limpeza e anonimização — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: texto dos termos de uso e da política de privacidade — impacto: tela de cadastro — dono: Bruno Lucildo
> ⚠ A DEFINIR: processo para os direitos do titular (acesso, correção, exclusão, portabilidade) — impacto: telas e fluxos — dono: Bruno Lucildo
> ⚠ A DEFINIR: tratamento de incidentes e comunicação — impacto: operação — dono: Bruno Lucildo
> ⚠ A DEFINIR: papel de controlador e operador, já que o produto é SaaS multi-tenant (a barbearia versus o Corteo) — impacto: contratos e termos — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: uso de CPF e data de nascimento (se a minimização exigir menos dados) — impacto: schema — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| LGPD obrigatória desde o início | decidido | confirmação 2026-12-22 | todo o projeto | — |
| Anonimização na exclusão | sugestão aprovada | R5C, 2026-12-22 | modelo de dados | — |
| Consentimento com data e versão | sugestão aprovada | R5C, 2026-12-22 | cadastro | — |
| Base legal, retenção, termos, direitos do titular, incidentes, controlador e operador | A DEFINIR | R5C | LGPD | Bruno Lucildo |
