# 0012 — SSE para tempo real

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O contexto §5.1 diz que alterações devem atualizar a disponibilidade em tempo real. A opção mais simples avaliada era revalidar ao abrir a tela e ao confirmar; o responsável preferiu atualização ao vivo.

## Decisão
Usar **Server-Sent Events (SSE)**, do servidor para o cliente, para avisar mudanças de disponibilidade. A validação final é sempre do servidor.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Revalidar ao abrir e confirmar | sem infraestrutura extra | não é ao vivo | o responsável quis tempo real |
| WebSocket | bidirecional; nativo no React Native | mais pesado | o fluxo é só "servidor avisa" |

## Consequências
- Positivas: simples de operar sobre HTTP.
- Negativas: o React Native precisa de biblioteca para SSE; com mais de uma instância seria necessário um barramento (ex.: LISTEN/NOTIFY do PostgreSQL).
- Impacto em código, operação e time: ver pendências em `API.md`.
