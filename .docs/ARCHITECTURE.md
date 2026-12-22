# ARCHITECTURE — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Visão

Plataforma SaaS multi-tenant para barbearias, composta por **web administrativa**, **app mobile único** (cliente e barbeiro) e **API**, todos em TypeScript, organizados em um monorepo, com backend em **monólito modular**.

## 2. Escopo deste documento

Tudo aqui é **alvo**: planejado, não implementado. Não há código no repositório.

## 3. Stack

| Camada | Tecnologia | Versão | Observação |
| --- | --- | --- | --- |
| Linguagem | TypeScript | A DEFINIR | em web, mobile e backend |
| Web | Next.js, React, Tailwind CSS, shadcn/ui | A DEFINIR | administração e acesso web de cliente |
| Mobile | React Native, Expo, NativeWind, Expo Notifications | A DEFINIR | Android e iOS, base única |
| Backend | NestJS | A DEFINIR | ADR 0001 |
| Banco | PostgreSQL | A DEFINIR | ADR 0002 |
| ORM e migrations | Drizzle | A DEFINIR | ADR 0007 |
| Jobs | pg-boss (fila no PostgreSQL) | A DEFINIR | ADR 0008 |
| Contrato | REST com OpenAPI gerado e cliente tipado gerado | A DEFINIR | ADR 0011 |
| Tempo real | SSE | — | ADR 0012 |
| Monorepo | pnpm workspaces | A DEFINIR | ADR 0010 |
| Gateway | Mercado Pago, atrás de interface | — | ADR 0015 |
| E-mail | Resend | — | `INTEGRATIONS.md` |
| Arquivos | Supabase Storage | — | `INTEGRATIONS.md` |
| E2E | Playwright (web e API) | A DEFINIR | regra fixa do fluxo |

> ⚠ A DEFINIR: versões de todas as tecnologias — conferir nos manifestos quando o projeto for criado — impacto: reprodutibilidade — dono: Bruno Lucildo
> ⚠ A DEFINIR: Redis — o contexto inicial diz "quando necessário"; hoje nenhum caso de uso o exige (jobs usam pg-boss) — impacto: infraestrutura — dono: Bruno Lucildo

## 4. Estrutura do repositório (alvo)

```
apps/
  api/        NestJS; módulos em apps/api/src/modules/
  web/        Next.js
  mobile/     Expo / React Native
packages/     código compartilhado (contratos, cliente gerado etc.)
```

> ⚠ A DEFINIR: nomes e conteúdo dos pacotes em `packages/` — impacto: fronteiras entre apps — dono: Bruno Lucildo

## 5. Backend: monólito modular em camadas

### 5.1 Módulos (pasta `apps/api/src/modules/<modulo>`)

| Módulo | Domínio original |
| --- | --- |
| `identidade-acesso` | Identity & Access |
| `clientes` | Customers |
| `profissionais` | Professionals |
| `servicos` | Services |
| `agendamentos` | Scheduling |
| `assinaturas` | Subscriptions |
| `pagamentos` | Payments |
| `financeiro` | Financial (inclui estimativa e fechamento de comissão) |
| `notificacoes` | Notifications |

### 5.2 Camadas dentro de cada módulo

`domain`, `application`, `infrastructure`, `presentation`.

**Regras de dependência (apontam para dentro):**

| A camada | pode importar | não pode importar |
| --- | --- | --- |
| `domain` | apenas o próprio `domain` | `application`, `infrastructure`, `presentation`, frameworks, banco |
| `application` | `domain` do próprio módulo; contratos públicos de outros módulos | `infrastructure`, `presentation` |
| `infrastructure` | `domain` e `application` do próprio módulo | `presentation` |
| `presentation` | `application` do próprio módulo | `infrastructure`, `domain` diretamente |

A tabela acima foi confirmada pelo responsável em 2026-12-22 (G4 do bloco 1).

### 5.3 Regras de mapeamento (aprovadas)

1. **Um caso de uso por fluxo** (um arquivo ou classe por caso de uso, na camada `application`).
2. **Controller sem regra de negócio:** só traduz HTTP e chama um caso de uso.
3. **Repositório:** a interface fica em `domain`; a implementação, em `infrastructure`.

### 5.4 Comunicação entre módulos (ADR 0003)

- **Consultas:** por **contrato público** do módulo (interface pequena). Nenhum módulo importa as camadas internas de outro.
- **Efeitos colaterais:** por **eventos de domínio no mesmo processo** (ex.: atendimento concluído gera estimativa de comissão e notificação).

> **Decidido (2026-12-22, Fase 2):** garantia **híbrida**: eventos gravados em tabela na mesma transação do dado e processados por job (pg-boss), com repetição em falha, para notificações e comissão; o SSE (efêmero) sai da memória após o commit. Consumidores idempotentes. ADR na spec 0020.

### 5.5 Verificação automática

Aprovada como **gate-alvo**: as regras de dependência acima serão verificadas por ferramenta da stack TypeScript, escolhida na spec do esqueleto.

> ⚠ A DEFINIR: ferramenta de verificação das regras de dependência — impacto: gate de QA — dono: Bruno Lucildo

## 6. Dados e multi-tenancy

- Banco único, `tenant_id` em toda tabela de negócio e **Row-Level Security** do PostgreSQL como segunda barreira, além do filtro na aplicação (ADR 0004).
- **Conta global** com **vínculo por barbearia**; o papel vive no vínculo (ADR 0005).
- Datas em **UTC** no banco; **fuso por barbearia**; moeda BRL; interface em pt-BR.
- **Conflito de agenda:** restrição de exclusão no PostgreSQL por profissional (ADR 0009).
- Detalhes em `DATA.md`.

> ⚠ A DEFINIR: como o tenant da requisição chega ao banco para a RLS — impacto: toda consulta — dono: Bruno Lucildo

## 7. Fronteiras e contratos

- API REST; OpenAPI gerado do NestJS; cliente tipado gerado para web e mobile (ADR 0011). Detalhes em `API.md`.
- Mobile: app **único** "Corteo"; o cliente entra em uma barbearia por código ou link.
- Tempo real: SSE do servidor para o cliente (ADR 0012).

## 8. Integrações

Mercado Pago (gateway), Resend (e-mail), Supabase Storage (arquivos), Expo Notifications (push). Detalhes em `INTEGRATIONS.md`.

## 9. Operação

- Ambientes: local mais um ambiente publicado de demonstração (R5B).
- Hospedagem: **A DEFINIR** (spec de infraestrutura). Detalhes em `INFRASTRUCTURE.md`.

## 10. Decisões já tomadas (ADRs)

| ADR | Decisão | Status |
| --- | --- | --- |
| 0001 | Backend em TypeScript com NestJS | aceito |
| 0002 | PostgreSQL | aceito |
| 0003 | Monólito modular em camadas; contrato público e eventos | aceito |
| 0004 | Multi-tenant: banco único, `tenant_id` e RLS | aceito |
| 0005 | Identidade global com vínculo por barbearia | aceito |
| 0006 | Autenticação própria no NestJS | aceito |
| 0007 | Drizzle como ORM | aceito |
| 0008 | pg-boss para jobs | aceito |
| 0009 | Restrição de exclusão contra conflito de agenda | aceito |
| 0010 | Monorepo com pnpm | aceito |
| 0011 | OpenAPI gerado com cliente tipado | aceito |
| 0012 | SSE para tempo real | aceito |
| 0013 | Comissão estimada e fechamento mensal | aceito |
| 0014 | Anonimização no pedido de exclusão | aceito |
| 0015 | Mercado Pago atrás de interface | aceito |

Todos os ADRs foram aceitos no G4 do bloco 1 (2026-12-22).

## 11. Dívidas e lacunas conhecidas

- Versões, hospedagem, ferramenta de verificação de dependências, formato de erro da API, garantia de entrega de eventos, tratamento de segredos: todos **A DEFINIR** (ver tabelas dos documentos).
- E2E do app mobile nativo não é coberto pelo Playwright; só testes de componente por ora (decisão revisável na Fase 4).

## 12. Regras ao evoluir a arquitetura

- Mudança estrutural exige ADR e atualização deste documento na mesma mudança.
- Uma decisão marcada como irreversível aqui (banco, multi-tenancy, identidade, autenticação, stack de backend) só muda com decisão explícita do responsável.
- Código divergente deste documento: o código executável vence; atualize o documento junto (`RULES.md`, seção 1).

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Monólito modular, Clean Architecture, SOLID e DDD, 9 módulos | decidido | contexto inicial §6, 2026-12-22 | estrutura do backend | — |
| Nomes dos módulos em português sem acento | sugestão aprovada | R7B, 2026-12-22 | pastas e escopos de commit | — |
| Módulo → camadas; comunicação por contrato público e eventos | sugestão aprovada | R4, 2026-12-22 | todo o backend | — |
| Banco único com `tenant_id` e RLS; conta global com vínculo | sugestão aprovada (cara de reverter, confirmada) | R4, 2026-12-22 | segurança e dados | — |
| Regras de mapeamento (3) | decidido | R4b, 2026-12-22 | `target-architecture.md` | — |
| Verificação automática de dependências como gate-alvo | sugestão aprovada | R4b, 2026-12-22 | QA | — |
| Pasta raiz dos módulos `apps/api/src/modules` | sugestão aprovada | R4b, 2026-12-22 | `refactor-slices` | — |
| Stack e integrações (tabela da seção 3) | decidido / sugestão aprovada | R3 e R3b, 2026-12-22 | todo o projeto | — |
| Versões das tecnologias | A DEFINIR | R3 | reprodutibilidade | Bruno Lucildo |
| Redis | A DEFINIR | contexto §6 | infraestrutura | Bruno Lucildo |
| Tabela de dependência entre camadas (seção 5.2) | decidido | confirmação G4, 2026-12-22 | gate de arquitetura | — |
| Propagação do tenant à RLS: configuração local à transação; papéis de banco aplicação (sem `BYPASSRLS`) e administrativo | decidido | quiz da Fase 1, 2026-12-22 | modelo de acesso a dados | — |
| Garantia de entrega dos eventos: tabela transacional + job; SSE em memória | decidido | quiz da Fase 2, 2026-12-22 | comissão e notificações | — |
| Ferramenta de verificação de dependências | A DEFINIR | R4b | QA | Bruno Lucildo |
| Nomes dos pacotes de `packages/` | A DEFINIR | R3 | monorepo | Bruno Lucildo |
