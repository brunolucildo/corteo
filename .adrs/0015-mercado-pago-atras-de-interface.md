# 0015 — Mercado Pago atrás de interface trocável

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
É preciso cobrar assinaturas e receber confirmação automática por notificações do gateway (contexto §5.4). O orçamento é só gratuito.

## Decisão
Usar o **Mercado Pago**, isolado atrás de uma interface no módulo `pagamentos`, para poder trocar de gateway depois.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Asaas (recomendação inicial) | foco no Brasil, recorrência, sandbox | conta e condições a conferir | escolha do responsável; motivo não informado |
| Stripe | documentação e modo de teste | exigências no Brasil a conferir | não escolhido |

## Consequências
- Positivas: a interface mantém o domínio independente do gateway.
- Negativas: recorrência, sandbox e conta de pessoa física precisam ser conferidos no provedor antes da Fase 3.
- Impacto em código, operação e time: idempotência e validação do webhook A DEFINIR (`API.md`, `SECURITY.md`).
