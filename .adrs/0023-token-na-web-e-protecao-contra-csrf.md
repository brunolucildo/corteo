# 0023 — Token na web e proteção contra CSRF

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
O ADR 0006 e `SECURITY.md` decidiram, para a web, refresh em cookie `httpOnly` e token de acesso em memória. Faltava fechar o cookie, a defesa contra CSRF nas rotas que o usam e a renovação sem corridas entre abas. A API é consumida também por clientes não-web (app mobile, spec 0010). Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **Cookie do refresh:** `corteo_refresh`, `HttpOnly; Secure; SameSite=Strict; Path=/v1/autenticacao`, sem `Domain` (preso ao host da API), com validade até o fim da sessão. `Secure` nunca é desligado, nem no E2E (o teste lê o `Set-Cookie` e reenvia à mão).
2. **CSRF:** em `entrar`, `renovar` e `sair` no **modo cookie** a API exige `Origin` igual a `WEB_ORIGEM` **e** o cabeçalho próprio `X-Corteo-Requisicao: web`; sem isso, `403` sem tocar a senha nem girar o refresh. O cabeçalho próprio força preflight de CORS, que só a origem da web passa. Sem `WEB_ORIGEM`, o modo cookie fica indisponível (`403`).
3. **Modo explícito `corpo`:** clientes não-web pedem `modo: "corpo"` e recebem e enviam o refresh no corpo, sem cookie e sem exigir `Origin`. No modo cookie o refresh **nunca** aparece no corpo.
4. **Respostas com token** levam `Cache-Control: no-store`. `sair` é idempotente pelo refresh (ausente, inválido ou já encerrado também dá `204`) e limpa o cookie.
5. **CORS:** origem fixa `WEB_ORIGEM`, `credentials: true`, métodos `GET`, `HEAD`, `POST`, `DELETE`, cabeçalhos `Content-Type`, `Authorization`, `X-Correlation-Id` e `X-Corteo-Requisicao`; expõe `X-Correlation-Id` e `Retry-After`.
6. **Renovação na web:** o cliente mantém **uma única promessa** de renovação em andamento por aba e usa **`navigator.locks`** entre abas; o servidor **não** tem janela de tolerância para reuso. **Risco aceito (premissa não confirmada):** se a resposta de uma renovação se perder (rede, aba fechada), o refresh novo não chega ao navegador, o antigo vale como reuso e a sessão é encerrada; o usuário entra de novo.
7. **`SameSite=Strict` exige mesmo site:** o cookie só acompanha requisições entre origens do **mesmo site** (mesmo domínio registrável). Web e API em domínios registráveis diferentes não funcionam com este desenho; a hospedagem (`A DEFINIR`) deve colocá-las sob o mesmo site (ex.: `app.exemplo.com` e `api.exemplo.com`) ou reabrir este ADR.
8. **Token de acesso em memória:** nunca em `localStorage` nem `sessionStorage`; ao recarregar a página a web renova pelo cookie.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Refresh em `localStorage` | funciona entre sites | qualquer XSS o rouba | ADR 0006 manda cookie `httpOnly` |
| `SameSite=Lax` | tolera navegação entre sites | abre brechas de CSRF em rotas `GET` e navegações | Strict mais seguro; só exige mesmo site |
| Token CSRF por sessão (double submit) | padrão conhecido | estado extra e mais código | `Origin` + cabeçalho próprio com preflight bastam |
| Só `Origin` | simples | `Origin` ausente em alguns clientes | somar o cabeçalho próprio |
| Janela de tolerância no servidor para reuso | resposta perdida não derruba a sessão | amplia a janela de abuso de um refresh roubado | risco aceito, a revisar |
| Sem trava entre abas | simples | duas abas renovam juntas e uma encerra a sessão | `navigator.locks` |

## Consequências
- Positivas: refresh fora do alcance de JavaScript; CSRF barrado antes de qualquer efeito; abas não derrubam a sessão uma da outra.
- Negativas: web e API precisam estar no mesmo site; resposta de renovação perdida exige novo login; `navigator.locks` ausente em navegador antigo cai para a promessa por aba.
- Impacto em código, operação e time: `WEB_ORIGEM` obrigatória para o modo cookie; o cliente em `packages/cliente-api` concentra a renovação (única promessa e trava); testes E2E de API (403 sem `Origin` e sem cabeçalho) e de web (duas abas); o app mobile usa o modo `corpo` na spec 0010.
