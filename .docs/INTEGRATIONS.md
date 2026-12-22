# INTEGRATIONS — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> Limites, preços, planos gratuitos e exigências de conta de cada provedor mudam. **Tudo marcado "a conferir" deve ser verificado no provedor antes de contratar.** Este documento não registra nenhum valor como fato.

## 1. Mercado Pago (gateway de pagamento das assinaturas)

| Campo | Valor |
| --- | --- |
| Propósito | Cobrança das **assinaturas**; confirmação automática por notificação (webhook) |
| Decisão | Mercado Pago, atrás de uma **interface trocável** no módulo `pagamentos` (ADR 0015) |
| Dono | Bruno Lucildo |
| Autenticação, limites, sandbox, recorrência, conta de pessoa física | a conferir |
| Timeout, retry, idempotência | **A DEFINIR** (idempotência é requisito: `BUSINESS.md` 6.4) |
| Falha e fallback | **A DEFINIR**; registro manual de pagamento existe para mensalidades |
| Dados trocados e PII | possivelmente nome, e-mail e CPF do pagador (a conferir); não logar payload completo |

## 2. Resend (e-mail transacional)

| Campo | Valor |
| --- | --- |
| Propósito | Recuperação de senha, avisos de vencimento, pagamento e inadimplência |
| Decisão | Resend (R3b, 2026-12-22) |
| Limites do plano gratuito e exigência de domínio próprio | a conferir |
| Retry e falha | uma tentativa, timeout de 5 s, sem retry; falha registra só evento, tipo do erro e `correlationId` (spec 0004, ADR 0024) |
| Integração | HTTP direto (`fetch`, `POST https://api.resend.com/emails`, `Authorization: Bearer`, campos `from`, `to`, `subject`, `text`), sem SDK; conferido na documentação oficial em 2026-12-22 |
| Estado do teste real | **envio real NÃO foi testado** (sem chave e sem domínio); só `fetch` simulado. Produção só depois de conferir condições e domínio; a chave fica fora do repositório (`RESEND_API_KEY`, `EMAIL_REMETENTE`) |
| Dados trocados e PII | e-mail e nome do destinatário |

## 3. Supabase Storage (arquivos)

| Campo | Valor |
| --- | --- |
| Propósito | Fotos de perfil, logo e imagens |
| Decisão | Supabase Storage (R3b, 2026-12-22); uso só do armazenamento, não implica usar o banco do Supabase |
| Limites do plano gratuito | a conferir |
| Política de acesso e de URLs | **A DEFINIR** |
| Dados e PII | imagens de pessoas são dado pessoal (LGPD) |

## 4. Expo Notifications (push)

| Campo | Valor |
| --- | --- |
| Propósito | Notificações push para clientes e barbeiros (`BUSINESS.md`; contexto §4.3) |
| Decisão | Expo Notifications (contexto §6) |
| Limites e requisitos para iOS e Android | a conferir |
| Falha e retry | **A DEFINIR** |
| Dados e PII | token do dispositivo; nenhum dado pessoal no corpo além do necessário (a definir) |

## 5. Serviços internos que não são integrações externas

pg-boss (jobs, no PostgreSQL) e SSE (tempo real) são do próprio sistema.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Mercado Pago atrás de interface | decidido | R3b, 2026-12-22 | pagamentos | — |
| Resend | sugestão aprovada | R3b, 2026-12-22 | e-mail | — |
| Supabase Storage | decidido | R3b, 2026-12-22 | arquivos | — |
| Expo Notifications | decidido | contexto §6 | push | — |
| Condições de cada provedor | A DEFINIR (a conferir) | R3b | viabilidade gratuita | Bruno Lucildo |
| Timeout, retry, falha e fallback de cada integração | A DEFINIR | — | resiliência | Bruno Lucildo |
| Hospedagem dos serviços do Corteo | A DEFINIR | R3b | infraestrutura | Bruno Lucildo |
