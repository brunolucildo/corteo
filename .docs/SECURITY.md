# SECURITY — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Ameaças identificadas a partir dos requisitos

| Ameaça | Mitigação aprovada | Pendência |
| --- | --- | --- |
| Vazamento de dados entre barbearias | `tenant_id` em toda tabela, filtro na aplicação e **RLS** (ADR 0004) | propagação do tenant ao banco: decidida em 2026-12-22 (configuração local à transação; dois papéis de banco; ADR na spec 0002) |
| Dois agendamentos simultâneos no mesmo horário | restrição de exclusão no banco (ADR 0009) | — |
| Pagamento processado em duplicidade | registro do evento do gateway com idempotência (`API.md` 4) | mecanismo: A DEFINIR |
| Notificação de pagamento falsa | **A DEFINIR** | validação do webhook: A DEFINIR |
| Acesso indevido por papel | autorização por perfis e permissões, papel no vínculo (ADR 0005) | modelo de permissões: três papéis fixos, um por vínculo (decidido em 2026-12-22) |
| Roubo de sessão ou token | token de acesso curto, refresh com rotação, sessões em tabela (ADR 0006) | prazos: acesso 15 min, refresh 30 dias (decidido em 2026-12-22) |
| Exposição de dados pessoais em logs | lista "nunca logar" (`OBSERVABILITY.md`) | — |

## 2. Autenticação e autorização

- **Autenticação própria** no NestJS: token de acesso curto, refresh com rotação, sessões em tabela, hash de senha forte (ADR 0006).
- Funcionalidades exigidas (contexto §3.1): login e logout, recuperação de senha (por e-mail), permissões por perfil, gerenciamento de usuários, ativação e desativação de contas, controle de sessões.
- O **papel** vem do vínculo da conta com a barbearia.

> **Decidido (2026-12-22, spec 0003):** hash Argon2id (parâmetros de custo definidos no plano da 0003); senha com no mínimo 8 caracteres, com maiúscula, número e símbolo; token de acesso de 15 minutos e refresh de 30 dias com rotação; na web, refresh em cookie `httpOnly` e token de acesso em memória; bloqueio de 15 minutos após 5 falhas em 15 minutos por conta e origem (recuperação de senha: 3 pedidos por hora por conta; link de redefinição válido por 1 hora). Confirmação de e-mail no cadastro fica fora da Fase 1.
> **Decidido (2026-12-22, spec 0005):** três papéis fixos (cliente, barbeiro, administrador), um por vínculo; permissões granulares configuráveis ficam fora.

## 3. Segredos

- Nunca commitar `.env`, chave, token ou credencial (`RULES.md`).
- Credenciais de Mercado Pago, Resend, Supabase e Expo ficam fora do repositório.

> ⚠ A DEFINIR: onde os segredos ficam em cada ambiente — impacto: infraestrutura — dono: Bruno Lucildo

## 4. Dados pessoais

Coletados: nome, e-mail, telefone, CPF e data de nascimento (R5C). Nunca aparecem em logs. Exclusão por anonimização (ADR 0014). Ver `COMPLIANCE.md`.

## 5. Isolamento entre tenants

Ver `ARCHITECTURE.md` seção 6 e ADR 0004. Todo teste de integração relevante deve provar que uma barbearia não lê dados de outra (alvo; detalhado em `TESTING.md`).

## 6. Auditoria

Registro de operações administrativas relevantes (contexto §7), nos grupos aprovados:

- agendamentos: criar, editar, cancelar, reagendar por administrador;
- financeiro: pagamento manual, regularização, comissão marcada como paga;
- acesso: ativar e desativar contas, mudar permissões;
- planos: alterar, suspender, cancelar assinatura.

> ⚠ A DEFINIR: campos do registro, retenção e quem pode consultar — impacto: `identidade-acesso` — dono: Bruno Lucildo

## 7. Dependências e resposta a incidentes

> ⚠ A DEFINIR: política de atualização de dependências e verificação de vulnerabilidades — impacto: CI — dono: Bruno Lucildo
> ⚠ A DEFINIR: resposta a incidentes (por ser projeto de portfolio, definir o mínimo) — impacto: LGPD — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Autenticação própria | decidido (cara de reverter, confirmada) | R3, 2026-12-22 | segurança | — |
| RLS e isolamento por tenant | decidido | R4, 2026-12-22 | segurança | — |
| Auditoria nos 4 grupos | decidido | R5C, 2026-12-22 | rastreabilidade | — |
| Lista "nunca logar" | decidido | R5B, 2026-12-22 | logs | — |
| Parâmetros de senha e tokens (exceto o custo do Argon2id, definido no plano) | decidido | quiz da Fase 1, 2026-12-22 | ADR 0006 | — |
| Modelo de permissões: três papéis fixos | decidido | quiz da Fase 1, 2026-12-22 | autorização | — |
| Validação do webhook | A DEFINIR | contexto §5.4 | financeiro | Bruno Lucildo |
| Segredos por ambiente | A DEFINIR | R5B | infraestrutura | Bruno Lucildo |
| Campos e retenção da auditoria | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Atualização de dependências e incidentes | A DEFINIR | — | CI e LGPD | Bruno Lucildo |
