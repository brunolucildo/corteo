# Breakdown — Fase 1: Fundação

- **Épico:** fase-1-fundacao
- **Data:** 2026-12-22
- **Status:** specs criadas (10 em rascunho; nenhuma pergunta bloqueante em aberto após o quiz de 2026-12-22)
- **Prompt original:** "Fase 1 — Fundação: estrutura da aplicação, autenticação, perfis e permissões, cadastro de clientes, cadastro de profissionais, cadastro de serviços, configuração de horários" (`.docs/ROADMAP.md`; contexto inicial §8). Escopo confirmado em 2026-12-22: **Fase 1 completa, com esqueleto do app mobile e login**.

## 1. Objetivo

Deixar pronta a base que as Fases 2 e 3 vão usar: monorepo com gates de QA funcionando, multi-tenancy com RLS, autenticação própria, vínculos e papéis, e os cadastros de serviços, profissionais (com jornada e bloqueios) e clientes, mais um esqueleto de app mobile com login.

## 2. Decisões compartilhadas

| Decisão | Valor | Origem |
| --- | --- | --- |
| Escopo do épico | Fase 1 completa, incluindo esqueleto do app mobile com login | usuário, 2026-12-22 |
| Identificação da barbearia na requisição | **cabeçalho por requisição**, validado contra os vínculos da conta; o token identifica a conta, não a barbearia | usuário, 2026-12-22 |
| Criação de barbearia e do primeiro administrador | **script de seed/CLI** executado pelo responsável; sem tela de superadmin | usuário, 2026-12-22 |
| Granularidade | equilibrada, uma capacidade por spec (10 specs) | usuário, 2026-12-22 |
| Stack e arquitetura | ADRs 0001 a 0015; monólito modular em camadas; módulos em português sem acento; mapeamento R1 a R3 de `ARCHITECTURE.md` 5.3 | docs aprovados |
| Identidade | conta global com vínculo por barbearia; papel (cliente, barbeiro, administrador) no vínculo | ADR 0005 |
| Isolamento | `tenant_id` em toda tabela de negócio, filtro na aplicação e RLS | ADR 0004 |
| Idioma | identificadores de código em português sem acento; vocabulário técnico em inglês; commits em pt-BR | R7A3 e R7B |
| Testes | TDD nas regras de domínio; integração com PostgreSQL real em contêiner; E2E com Playwright (web e API); mobile só com testes de componente | R5A e R7C |
| Gates | commit: lint e formatação; merge: lint, tipos, build e E2E | R5A, R5B e G4 do bloco 2 |
| Dados pessoais | nunca em logs; consentimento com data e versão; anonimização na exclusão (spec futura, ver backlog) | R5B, R5C, ADR 0014 |
| Auditoria | a primeira spec que a introduz a define; na Fase 1 é a 0005 (grupo "acesso") | `BUSINESS`/`SECURITY.md` 6; premissa deste mapa |
| API | prefixo `/v1`; erro `application/problem+json` (RFC 9457); cabeçalho `X-Barbearia`; paginação por página e tamanho (padrão 20, máximo 100) | usuário, 2026-12-22 |
| Banco | tabelas e colunas em português sem acento e `snake_case`; dinheiro em inteiro de centavos (BRL); barbearia definida por configuração local à transação; papéis de banco: aplicação (sem `BYPASSRLS`) e administrativo | usuário, 2026-12-22 |
| Autenticação | Argon2id (custo pela recomendação da OWASP, confirmado no plano); senha de 8+ caracteres com maiúscula, número e símbolo; acesso 15 min e refresh 30 dias; web com refresh em cookie `httpOnly` e acesso em memória; 5 falhas em 15 min, bloqueio de 15 min; link de redefinição de senha válido por 1 hora | usuário, 2026-12-22 |
| Permissões | três papéis fixos, um por vínculo | usuário, 2026-12-22 |
| CI | GitHub Actions (condições do plano gratuito a conferir) | usuário, 2026-12-22 |

## 3. Specs (ordem de implementação)

| Ordem | Spec | Capacidade | Depende de | Paralelo com | Tamanho | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 0001 | `plataforma-esqueleto` | Esqueleto ambulante: monorepo, API com saúde e banco, web mínima, gates de QA e CI | — | — | G | rascunho |
| 0002 | `barbearias-isolamento` | Barbearia (tenant), `tenant_id`, RLS e teste de isolamento; CLI que cria a barbearia (habilitadora) | 0001 | — | M | rascunho |
| 0003 | `identidade-login` | Cadastro de conta, login, logout, refresh rotativo e sessões | 0002 | — | G | rascunho |
| 0004 | `identidade-recuperacao-senha` | Recuperação de senha por e-mail | 0003 | — | M | rascunho |
| 0005 | `identidade-vinculos-papeis` | Vínculos, papéis, permissões, cabeçalho de barbearia, ativar e desativar acessos, entrada por código, CLI do primeiro administrador e auditoria de acesso | 0002, 0003 | — | G | rascunho |
| 0006 | `servicos-cadastro` | Cadastro de serviços e categorias | 0005 | 0009, 0010 | M | rascunho |
| 0007 | `profissionais-cadastro` | Cadastro de profissionais, conta associada e serviços executados | 0005, 0006 | 0010 | M | rascunho |
| 0008 | `profissionais-horarios` | Jornada, intervalos, folgas, férias e bloqueios | 0007 | 0010 | M | rascunho |
| 0009 | `clientes-cadastro` | Cadastro, busca e ativação de clientes | 0005 | 0006, 0010 | M | rascunho |
| 0010 | `app-esqueleto-login` | Esqueleto do app mobile com cadastro, login e entrada na barbearia por código | 0001, 0003, 0005 | 0006 a 0009 | M | rascunho |

Execução sempre sequencial pela iteração contínua "sequência do mapa"; a coluna "Paralelo com" só indica o que não depende entre si.

## 4. Dependências

```mermaid
graph TD
  S0001 --> S0002
  S0002 --> S0003
  S0003 --> S0004
  S0003 --> S0005
  S0005 --> S0006
  S0005 --> S0009
  S0005 --> S0007
  S0006 --> S0007
  S0007 --> S0008
  S0003 --> S0010
  S0005 --> S0010
```

## 5. Rastreabilidade do prompt

| Item do prompt (Fase 1 e `BUSINESS`/contexto §3.1) | Spec |
| --- | --- |
| Estrutura da aplicação | 0001 (monorepo, API, web, gates), 0002 (base multi-tenant), 0010 (app mobile) |
| Autenticação: login e logout | 0003 |
| Controle de sessões | 0003 |
| Recuperação de senha | 0004 |
| Perfis e permissões; controle de permissões por perfil | 0005 |
| Gerenciamento de usuários; ativação e desativação de contas | 0005 |
| Cadastro de clientes | 0009 |
| Cadastro de profissionais (inclui associação de conta e serviços executados) | 0007 |
| Cadastro de serviços (inclui categorias) | 0006 |
| Configuração de horários (jornada, intervalos, folgas, férias, ausências, bloqueios) | 0008 |

## 6. Backlog (candidatas não criadas)

| Candidata | Por que ficou de fora | Quem decide |
| --- | --- | --- |
| Exclusão e anonimização de dados pessoais a pedido do titular (ADR 0014) | A LGPD é obrigatória, mas a Fase 1 só cria dados fictícios de portfolio. Criar antes de qualquer dado real e, no máximo, antes do fim da Fase 3. | Bruno Lucildo |
| Convite por e-mail para profissionais e clientes sem conta | A 0007 e a 0009 associam apenas contas existentes ou registros sem conta; convite exige fluxo de e-mail próprio | Bruno Lucildo |
| Spec de infraestrutura e ambiente de demonstração (hospedagem, segredos, backup, release) | Hospedagem está A DEFINIR; pode rodar a qualquer momento, sem depender das demais | Bruno Lucildo |
| Upload de fotos (Supabase Storage) | Adiado até a primeira tela que precisar de upload | Bruno Lucildo |
| Dashboard administrativo e agenda do profissional | Dependem de agendamentos (Fase 2) | — |
| Tela de superadmin para criar barbearias | Decidido: script de seed/CLI | — |
| Entrada por link (deep link) no app | O código digitado cobre o MVP; deep link fica para depois | Bruno Lucildo |
| Confirmação de e-mail no cadastro | Decidido em 2026-12-22: fora da Fase 1; a conta vale logo após o cadastro | Bruno Lucildo |
| Recuperação de senha dentro do app | A 0004 cobre o fluxo web; o app fica com cadastro e login (0010) | Bruno Lucildo |
| Troca de senha por quem já está logado | Não foi pedida; recuperação por e-mail cobre o requisito | Bruno Lucildo |
| Permissões granulares configuráveis | Premissa de três papéis fixos (0005) | Bruno Lucildo |
| Experiência do administrador no app | Administrador usa a web; app é para cliente e barbeiro | Bruno Lucildo |
| Personalização visual por barbearia (logo e cores) | Decidida, mas depende de tokens de design e BRAND, A DEFINIR; fora da Fase 1 | Bruno Lucildo |

## 7. Perguntas abertas

| Pergunta | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Regra de arredondamento do dinheiro (comissão e rateio) | spec da Fase 3 | Não | Bruno Lucildo |
| Finalidade e base legal de telefone, CPF e data de nascimento; retenção | LGPD; campos ficam opcionais na 0009 | Não | Bruno Lucildo |
| Ferramentas: geração do cliente OpenAPI, verificação de dependências, executor de testes | `package.json`, CI | Não (decidir no plano, com ADR) | Bruno Lucildo |
| Texto e versão inicial dos termos de uso e da política de privacidade (decidido: texto provisório, marcado e versionado) | cadastro (0003) | Não | Bruno Lucildo |
