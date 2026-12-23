# 0021 — Autenticação: Argon2id, JWT de acesso, sessões e refresh em tabela

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
O ADR 0006 decidiu pela autenticação própria (acesso curto, refresh com rotação, sessões em tabela, hash forte). A spec 0003 precisa fechar a implementação: biblioteca de hash, biblioteca de JWT, modelo das tabelas de identidade e regras de refresh. As tabelas de identidade são globais (ADR 0005). Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **Hash de senha:** Argon2id com `node:crypto` (`crypto.argon2`, assíncrono, fora da thread principal), atrás da porta `HashSenha`. Custo **m=19456 KiB, t=2, p=1** (perfil da OWASP), **confirmado pelo responsável em 2026-12-22**. Sal de 16 bytes, saída de 32 bytes, formato PHC (`$argon2id$v=19$m=…,t=…,p=…$sal$hash`, parâmetros lidos do próprio hash), comparação com `timingSafeEqual`. Senha com no máximo 128 caracteres, e-mail com 254 e nome com 120 (limites contra abuso de custo e de tamanho).
2. **Maturidade da API (premissa não confirmada):** `crypto.argon2` entrou no Node 24.7 e ainda é recente; por isso o `engines` da API exige `node >=24.7`. A alternativa é `@node-rs/argon2` (binário nativo pré-compilado): **não adotada** agora; a porta `HashSenha` isola a troca, e hashes PHC continuam verificáveis por ambas.
3. **Token de acesso:** JWT assinado com `jose`, **HS256 fixo** (o algoritmo nunca vem do cabeçalho do token), claims `sub` (conta), `sid` (sessão), `iss`, `aud`, `iat`, `exp` (15 minutos), tempos pelo `Relogio` injetado. Segredo `JWT_SEGREDO` (mínimo de 32 bytes), validado na subida em `main.ts`. A guarda global confere por chave primária se a sessão do `sid` segue ativa; por isso encerrar a sessão invalida o acesso na hora, ao custo de uma leitura por requisição.
4. **Sessões e refresh:** `sessao` (conta, rótulo grosso do agente, criada, expira, encerrada) e `sessao_refresh` (hash SHA-256 único do token de 32 bytes aleatórios, `sessao_id`, emitido, usado). Não há coluna de família: **a sessão é a família**. A renovação roda sob `SELECT … FOR UPDATE` da sessão; token já usado e reapresentado numa sessão ativa é **reuso** e encerra a sessão inteira; token desconhecido é `401` sem efeito. O prazo de 30 dias é **absoluto desde o login** (a rotação não o estende; premissa não confirmada). **Renovações simultâneas** com o mesmo token: a segunda é tratada como reuso e encerra a sessão (premissa não confirmada; sem janela de tolerância no servidor, ver ADR 0023).
5. **Efeito antes do erro:** reuso de refresh e contagem de falha **retornam** o resultado e o `401` sai depois do `COMMIT`; lançar dentro da transação desfaria o efeito. Argon2 roda fora da transação; e-mail duplicado é capturado fora do executor.
6. **Tabelas globais sem RLS:** `conta`, `consentimento`, `sessao`, `sessao_refresh` e `limite_tentativa` não têm `tenant_id` (ADR 0005); entram em `TABELAS_SEM_TENANT` do teste de catálogo. `REVOKE ALL … FROM PUBLIC` e privilégio mínimo a `corteo_app`: `conta` e `consentimento` só `SELECT, INSERT`; `sessao` `SELECT, INSERT` e `UPDATE (encerrada_em)`; `sessao_refresh` `SELECT, INSERT` e `UPDATE (usado_em)`; nunca `DELETE` nem `TRUNCATE` nas quatro. Acesso sempre por `ExecutorTransacional.semBarbearia`; toda consulta de sessão filtra por `conta_id`; sessão de outra conta responde `404`.
7. **Resposta neutra (R5):** conta inexistente e senha errada têm mesma resposta e mesmo trabalho (um `verificar` com hash fictício de mesmos parâmetros).
8. **Minimização:** `sessao` guarda só um rótulo grosso do agente (ex.: "Chrome em Windows"), nunca IP nem `User-Agent` bruto.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| `@node-rs/argon2` | API estável e madura | binário nativo e dependência extra | `node:crypto` basta e não adiciona dependência; fica como saída documentada |
| `argon2` (node-gyp) | conhecido | compilação nativa no CI e no Windows | atrito de instalação |
| scrypt ou bcrypt | já maduros no Node | menos recomendados que Argon2id pela OWASP | o responsável escolheu Argon2id |
| JWT sem consulta de sessão | sem leitura por requisição | encerrar a sessão só vale após os 15 min | R7 exige efeito imediato |
| Refresh opaco sem tabela própria | menos tabelas | sem detecção de reuso | ADR 0006 exige rotação com reuso |
| Coluna `familia` em `sessao_refresh` | cobre vários logins por família | redundante: a sessão já é a família | simplicidade |
| Tabelas com RLS por conta | defesa extra | a identidade é global; não há tenant | ADR 0005; filtro por `conta_id` e testes com duas contas |

## Consequências
- Positivas: encerramento imediato de sessões; reuso detectado e contido; sem dependência nativa; hash verificável em outra biblioteca.
- Negativas: uma leitura por requisição autenticada; `engines >=24.7` restringe o Node; sem janela de tolerância, uma resposta de renovação perdida obriga a novo login (risco aceito, ADR 0023).
- Impacto em código, operação e time: dependência nova `jose`; variável `JWT_SEGREDO` (placeholder em `.env.example`, valor fictício no CI e no E2E); migrations `0003` a `0005` com reversão em `apps/api/drizzle/REVERSAO.md`; retenção de `sessao` e `sessao_refresh` é `A DEFINIR` (`COMPLIANCE.md`).
