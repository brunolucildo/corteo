# Corteo

Plataforma de gestão para barbearias: agendamento online, profissionais, serviços, planos de assinatura, financeiro e estimativa de comissão, em um único ecossistema.

> **Status:** projeto de portfolio em fase de documentação. **Nada está implementado ainda** e não há comandos de instalação ou execução.

## O que será o Corteo

- **Web administrativa** para o administrador da barbearia.
- **App mobile único** (Android e iOS) para clientes e barbeiros.
- **API** com as regras de negócio, em monólito modular, preparada para várias barbearias (multi-tenant).

## Stack planejada

TypeScript em todo o monorepo: Next.js, React, Tailwind CSS e shadcn/ui na web; React Native e Expo no mobile; NestJS com Drizzle e PostgreSQL no backend. Versões ainda não definidas.

## Documentação

Esta página é apenas um resumo de entrada e **não é fonte de verdade**. A documentação do projeto está em [`.docs/`](.docs/) e as regras de trabalho para agentes e pessoas, em [`AGENTS.md`](AGENTS.md).

| Documento | Conteúdo |
| --- | --- |
| [`BUSINESS`](.docs/BUSINESS.md) | problema, papéis, escopo, regras de produto |
| [`ARCHITECTURE`](.docs/ARCHITECTURE.md) | stack, módulos, camadas, multi-tenancy |
| [`DEVELOPMENT`](.docs/DEVELOPMENT.md) | convenções de código |
| [`DATA`](.docs/DATA.md), [`API`](.docs/API.md) | dados e contratos |
| [`SECURITY`](.docs/SECURITY.md), [`COMPLIANCE`](.docs/COMPLIANCE.md) | segurança e LGPD |
| [`INTEGRATIONS`](.docs/INTEGRATIONS.md) | Mercado Pago, Resend, Supabase Storage, Expo |
| [`QA`](.docs/QA.md), [`TESTING`](.docs/TESTING.md), [`OBSERVABILITY`](.docs/OBSERVABILITY.md), [`INFRASTRUCTURE`](.docs/INFRASTRUCTURE.md) | qualidade e operação |
| [`DESIGN`](.docs/DESIGN.md), [`DESIGN_SYSTEM`](.docs/DESIGN_SYSTEM.md), [`BRAND`](.docs/BRAND.md) | experiência e marca |
| [`ROADMAP`](.docs/ROADMAP.md) | fases e MVP |
| [`RULES`](.docs/RULES.md) | fluxo de trabalho Spec Driven |

As decisões de arquitetura estão em [`.adrs/`](.adrs/).
