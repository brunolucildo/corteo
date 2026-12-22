# DATA — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, o schema em `apps/api`.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Princípios aprovados

- **PostgreSQL** como banco (ADR 0002); **Drizzle** para acesso e migrations (ADR 0007).
- **Banco único**, `tenant_id` em toda tabela de negócio e **RLS** (ADR 0004).
- **Conta global** com **vínculo por barbearia** (ADR 0005).
- **Datas em UTC**; fuso configurado por barbearia; moeda BRL.
- Histórico financeiro, de assinaturas e de consumo **não é apagado** (`BUSINESS.md` 6.3). Pedido de exclusão do titular **anonimiza** dados pessoais e mantém registros (ADR 0014).
- Conflito de agenda impedido por **restrição de exclusão** por profissional (ADR 0009).
- Tabelas e colunas em **português sem acento** e `snake_case`; `tenant_id` mantém o nome já documentado (decidido em 2026-12-22).
- A barbearia da requisição chega ao banco por **configuração local à transação**, lida pelas políticas RLS; dois papéis de banco: **aplicação** (sem `BYPASSRLS`) e **administrativo** (migrations e jobs). Detalhe e ADR na spec 0002 (decidido em 2026-12-22).

## 2. Entidades candidatas

> Lista **derivada dos requisitos** do contexto inicial; não é um modelo aprovado. O modelo detalhado nasce nas specs de cada módulo.

| Módulo | Entidades candidatas |
| --- | --- |
| `identidade-acesso` | usuário (conta global), vínculo com barbearia e papel, sessão, redefinição de senha, consentimento, registro de auditoria |
| Núcleo | barbearia (tenant), com fuso, código ou link de entrada e identidade visual (logo e cores) |
| `clientes` | cliente (por barbearia) |
| `profissionais` | profissional, jornada, intervalo, folga/férias/ausência, bloqueio, serviços executados, percentual de comissão |
| `servicos` | serviço, categoria, exceção de percentual de comissão por serviço |
| `agendamentos` | agendamento, itens de serviço (com **preço e duração no momento da criação**), histórico de status |
| `assinaturas` | plano, serviços incluídos e utilizações, assinatura, consumo de benefício |
| `pagamentos` | cobrança, pagamento, evento recebido do gateway (idempotência) |
| `financeiro` | lançamento de estimativa de comissão, fechamento mensal de comissão |
| `notificacoes` | notificação, dispositivo de push |

## 3. Dados pessoais

| Dado | Coletado | Finalidade |
| --- | --- | --- |
| Nome, e-mail | sim | conta e comunicação (finalidade formal: A DEFINIR) |
| Telefone | sim | A DEFINIR |
| CPF | sim | A DEFINIR (possível exigência do gateway, a conferir) |
| Data de nascimento | sim | A DEFINIR |

> ⚠ A DEFINIR: finalidade e base legal de cada dado pessoal; minimização — impacto: `COMPLIANCE.md` e schema — dono: Bruno Lucildo

## 4. Retenção

> ⚠ A DEFINIR: prazos de retenção por tipo de dado (agendamentos, financeiro, sessões, auditoria, logs) — impacto: jobs de limpeza e LGPD — dono: Bruno Lucildo (validar com parecer jurídico)

## 5. Lacunas

> **Decidido (2026-12-22):** dinheiro em **inteiro de centavos**, BRL.
> ⚠ A DEFINIR: regra de arredondamento (comissão e rateio) — impacto: cálculos de comissão e cobrança — dono: Bruno Lucildo (decidir na spec da Fase 3)
> ⚠ A DEFINIR: índices críticos e volumes esperados — impacto: desempenho da busca de disponibilidade — dono: Bruno Lucildo
> ⚠ A DEFINIR: quem aplica as migrations e como (local e demonstração) — impacto: operação — dono: Bruno Lucildo
> ⚠ A DEFINIR: estratégia de backup e restauração (depende da hospedagem) — impacto: continuidade — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| PostgreSQL | decidido (confirmado) | confirmação 2026-12-22 | todo o projeto | — |
| Drizzle | decidido | R3, 2026-12-22 | acesso a dados | — |
| Banco único com `tenant_id` e RLS | sugestão aprovada | R4, 2026-12-22 | segurança | — |
| Conta global com vínculo | sugestão aprovada | R4, 2026-12-22 | identidade | — |
| Dados pessoais coletados: nome, e-mail, telefone, CPF, data de nascimento | decidido | R5C, 2026-12-22 | PII | — |
| Anonimização no pedido de exclusão | sugestão aprovada | R5C, 2026-12-22 | exclusão | — |
| Lista de entidades candidatas | premissa derivada dos requisitos | contexto inicial | specs | — |
| Finalidade e base legal por dado | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Retenção | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Dinheiro: inteiro em centavos, BRL | decidido | quiz da Fase 1, 2026-12-22 | financeiro | — |
| Arredondamento do dinheiro | A DEFINIR | R2 | financeiro | Bruno Lucildo |
| Índices e volumes | A DEFINIR | — | desempenho | Bruno Lucildo |
| Backup | A DEFINIR | contexto §7 | continuidade | Bruno Lucildo |
