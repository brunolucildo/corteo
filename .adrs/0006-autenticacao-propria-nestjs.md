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
- Impacto em código, operação e time: parâmetros (algoritmo de hash, prazos, política de senha) A DEFINIR (`SECURITY.md`).
