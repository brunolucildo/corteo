# 0006 — Autenticação própria no NestJS

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O contexto §3.1 exige login, logout, recuperação de senha, permissões por perfil, ativação de contas e controle de sessões, para web e mobile.

## Decisão
Autenticação **própria** no NestJS: token de acesso curto, **refresh com rotação**, **sessões em tabela** e hash de senha forte. Decisão cara de reverter, confirmada pelo responsável.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Serviço gerenciado (Clerk, Auth0, Supabase Auth) | menos código | dependência de fornecedor; amarra papéis e multi-tenant | escolha do responsável |

## Consequências
- Positivas: controle total de sessões; demonstra a competência no portfolio; sem custo de serviço.
- Negativas: a segurança fica sob responsabilidade do projeto.
- Impacto em código, operação e time: parâmetros decididos pelo responsável em 2026-12-22 (detalhe em `SECURITY.md`): hash Argon2id, com custo m=19456 KiB, t=2, p=1 (perfil da OWASP), confirmado pelo responsável na spec 0003; senha de no mínimo 8 caracteres com maiúscula, número e símbolo; token de acesso de 15 minutos e refresh de 30 dias com rotação; na web, refresh em cookie `httpOnly` e acesso em memória; bloqueio de 15 minutos após 5 falhas em 15 minutos. A decisão principal (autenticação própria) não mudou.

> Nota (spec 0003): a implementação está detalhada nos ADRs 0021 (Argon2id, JWT, sessões e refresh), 0022 (limite de requisições) e 0023 (token na web e CSRF), todos `proposto`.
