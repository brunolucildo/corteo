# 0024 — E-mail transacional e redefinição de senha

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
A spec 0004 entrega a recuperação de senha por e-mail. O envio precisa passar por uma interface própria (`INTEGRATIONS.md`), ser testável sem enviar nada e não vazar dados pessoais. Complementa o item 6 do ADR 0021 (política de senha e sessões) com o encerramento das sessões na troca. Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR. Condições do plano gratuito do Resend e domínio de envio seguem **a conferir**; o envio real **não foi testado**.

## Decisão
1. **Porta `EnviadorEmail`** (`enviar({para, assunto, corpo})`) em `identidade-acesso/application/portas.ts`; migra para contrato público de `notificacoes` se as Fases 2 e 3 a reutilizarem. Falha do envio rejeita a promessa; quem chama decide.
2. **Adaptadores:** `CapturaArquivoEnviadorEmail` (dev e testes: nada é enviado; cada mensagem vira um arquivo JSON em `EMAIL_CAPTURA_DIR`, ignorado pelo Git, com escrita atômica) e `ResendEnviadorEmail`. Arquivo, e não memória, porque a API do E2E roda em outro processo que o Playwright; sem rota HTTP de teste.
3. **Resend por HTTP direto** (`fetch` nativo, `POST https://api.resend.com/emails`, `Authorization: Bearer`, `AbortSignal.timeout`, **uma** tentativa), **sem SDK** (zero dependência nova). O corpo da resposta nunca é lido nem registrado.
4. **Configuração:** `EMAIL_ADAPTADOR=captura|resend` obrigatória (ausente ou inválida: a API não sobe); `captura` é recusada com `NODE_ENV=production`; `resend` exige `RESEND_API_KEY` e `EMAIL_REMETENTE`; `WEB_ORIGEM` é obrigatória e validada no boot (em `main.ts`, não no `AppModule`). **Premissa não confirmada:** `WEB_ORIGEM` obrigatória no boot.
5. **Resposta neutra por construção:** `POST /v1/autenticacao/redefinicao-senha` só valida o formato, reserva os limites e responde `202` fixo; a busca da conta, o token e o envio rodam **depois da resposta**, em processo (`TrabalhoSegundoPlano`), com erro sempre capturado e fila drenada no desligamento. **Risco aceito:** a queda do processo perde o envio (o usuário pede de novo). Sem pg-boss (ADR 0008 fica para jobs duráveis das próximas fases).
6. **Falha de envio** registra só o evento, o tipo do erro e o `correlationId`; nunca e-mail, token, corpo nem mensagem do provedor.
7. **Token em fragmento:** link `WEB_ORIGEM/redefinir-senha#token=…` (o fragmento não vai ao servidor nem ao `Referer`); a página lê o token uma vez, guarda em memória e limpa a URL com `history.replaceState`; `Referrer-Policy: no-referrer` na rota; o token vai só no corpo do `POST …/confirmar`. A base do link vem sempre de `WEB_ORIGEM`, nunca de `Host` ou `Origin`.
8. **Token:** 32 bytes aleatórios, só o SHA-256 é guardado, validade de 1 h, uso único; novo pedido invalida os anteriores (índice único parcial por conta). Token inválido, expirado ou usado: o mesmo `400` com `erros: [{campo: "token"}]`.
9. **Limites** (no `LimiteRequisicoes` existente, ADR 0022): por conta (e-mail normalizado, sem IP) 3 por hora; por origem (IP) 10 por hora (**premissa não confirmada**); origem reservada antes da conta e ambas antes de saber se a conta existe (`429` idêntico). Risco registrado: um terceiro pode esgotar a cota de uma vítima. Ao redefinir, o limite de login do e-mail e da origem é zerado.
10. **Grant mínimo:** `corteo_app` ganha `UPDATE (senha_hash)` em `conta` (nunca `email` nem `nome`); `redefinicao_senha` é global, só `SELECT`, `INSERT` e `UPDATE (usado_em, invalidada_em)` (**premissa não confirmada:** sem `DELETE`; retenção A DEFINIR). A redefinição é atômica (trava `conta`, consome o token por `UPDATE` condicional, grava o hash e encerra **todas** as sessões); o login concorrente só abre sessão se o hash não mudou.
11. **Texto do e-mail** provisório (premissa não confirmada), em pt-BR e só com o link.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| SDK oficial do Resend | tipos e atalhos | dependência nova para uma chamada HTTP | `fetch` basta e mantém o domínio livre do provedor |
| Captura em memória | simples | a API do E2E é outro processo | arquivo em diretório ignorado |
| Rota HTTP de teste para ler e-mails | sem disco | superfície extra, risco em produção | arquivo, sem rota |
| Envio síncrono ao pedido | sem perda por queda | latência revela se a conta existe | envio após a resposta |
| pg-boss para o envio | durável | complexidade fora da fase | risco aceito, revisar nas Fases 2 e 3 |
| Token em `?token=` | comum | vai ao servidor, a logs e ao `Referer` | fragmento |
| Sessões vivas após trocar a senha | menos atrito | invasor segue logado | encerrar todas |

## Consequências
- Positivas: resposta idêntica e de tempo constante; nenhum e-mail real em teste; token fora de logs e de `Referer`; sem dependência nova.
- Negativas: queda do processo perde o envio; limite por conta pode ser esgotado por terceiros; `.env` antigo precisa de `EMAIL_ADAPTADOR`, `EMAIL_CAPTURA_DIR` e `WEB_ORIGEM`; o envio pelo Resend não foi exercitado de verdade.
- Impacto: migration `0007`, grant em `conta.senha_hash`, `shared/configuracao.ts`, `main.ts`, telas web, E2E de API e de web, variáveis de ambiente.
