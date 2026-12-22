# 0022 — Limite de requisições em tabela, com chave por HMAC e reserva atômica

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
`SECURITY.md` decidiu bloqueio de 15 minutos após 5 falhas em 15 minutos "por conta e origem", sem dizer como medir a origem, onde guardar o contador nem como evitar corrida e enumeração. O projeto usa só planos gratuitos e não tem Redis (ADR 0002). Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **Interpretação de "conta e origem" (premissa não confirmada):** o par **e-mail normalizado + IP** da requisição (e-mail malformado entra como o texto aparado em minúsculas, para também ser limitado).
2. **Regras:** login com 5 falhas em 15 min e bloqueio de 15 min. **Cadastro** (premissa não confirmada): 5 respostas `409` (e-mail já cadastrado) em 15 min **por origem**, com bloqueio de 15 min; cadastros bem-sucedidos e `400` não contam. O cadastro é limitado porque o `409` revela a existência de e-mail. A contagem do cadastro é uma **reserva atômica feita depois do conflito** (não uma reserva prévia): se a reserva passar do máximo, a resposta vira `429` no lugar do `409`, então sob concorrência uma origem nunca recebe mais de 5 respostas `409` por janela; uma consulta barata antes do trabalho já devolve `429` a origem bloqueada.
3. **Tabela `limite_tentativa`** (global, sem RLS) no PostgreSQL: `chave` (HMAC-SHA256 em hexadecimal), `escopo`, `falhas`, `janela_inicio`, `bloqueado_ate`. A chave é `HMAC(LIMITE_SEGREDO, JSON[escopo, …partes])`: nenhum e-mail ou IP em claro no banco. `LIMITE_SEGREDO` tem no mínimo 32 bytes e é validado na subida (`main.ts`).
4. **Reserva atômica:** antes do Argon2, a tentativa é contada por um único `INSERT … ON CONFLICT DO UPDATE … RETURNING`; a linha fica travada durante o upsert, então requisições paralelas se serializam e o contador não passa do esperado (teste de concorrência). Sucesso zera (apaga a linha). O bloqueio expirado e a janela vencida recomeçam em 1; o tempo vem do `Relogio`.
5. **Resposta:** `429` `application/problem+json` com `Retry-After` em segundos, **idêntico** para conta existente ou não, mesmo com a senha certa durante o bloqueio.
6. **Origem e proxy:** a origem é o IP da requisição. `TRUST_PROXY` fica **desligado** por padrão (`X-Forwarded-For` é forjável); aceita `false`, `true` ou um inteiro (número de proxies confiáveis); qualquer outro valor derruba o boot. O E2E liga `TRUST_PROXY=1` e envia `X-Forwarded-For` por teste. Origem não identificada compartilha um único balde.
7. **Falha fechada:** se o segredo faltar ou o banco falhar, a tentativa é negada (erro, nunca "sem limite").
8. **Privilégio:** `corteo_app` com `SELECT, INSERT, DELETE` e `UPDATE (falhas, janela_inicio, bloqueado_ate)`; `chave` e `escopo` nunca mudam.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Memória do processo | simples | perde-se ao reiniciar; não escala para mais de uma instância | contorna o limite |
| Redis | padrão para limites | serviço extra, fora do plano gratuito do projeto | sem Redis no ADR 0002 |
| `@nestjs/throttler` | pronto | por IP e rota, sem a chave e-mail+IP e sem a regra de bloqueio | não cobre R8 |
| Só por e-mail | impede ataque a uma conta | permite bloquear a vítima de qualquer lugar | par e-mail+IP |
| Só por IP | simples | pune redes compartilhadas e não protege uma conta | par e-mail+IP |
| Ler e depois gravar (duas operações) | simples | corrida: várias tentativas passam antes da contagem | upsert atômico |
| Guardar e-mail e IP em claro | depuração | dado pessoal em tabela de vida longa | HMAC |

## Consequências
- Positivas: sem dado pessoal em claro; sem corrida; sem serviço novo; resposta sem enumeração.
- Negativas: uma escrita por tentativa; atrás de NAT compartilhado, usuários legítimos dividem o limite do cadastro; uma instância atrás de proxy mal configurada usa o IP do proxy (por isso o padrão é desligado).
- Impacto em código, operação e time: variável `LIMITE_SEGREDO` (trocar o segredo zera, na prática, os contadores); `TRUST_PROXY` precisa ser definido em cada ambiente atrás de proxy (hospedagem `A DEFINIR`); migration `0006` com reversão em `REVERSAO.md`; retenção de `limite_tentativa` e job de limpeza são `A DEFINIR`; o mecanismo é reutilizável em outras rotas, cujos limites seguem `A DEFINIR` (`API.md` §3).
