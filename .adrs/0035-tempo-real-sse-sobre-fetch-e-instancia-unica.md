# 0035 — Tempo real: SSE sobre `fetch`, filtro único, revogação por revalidação e instância única

- **Status:** proposto
- **Data:** 2026-12-23
- **Complementa:** ADR 0012 (que previa uma biblioteca de SSE no React Native)

## Contexto

A spec 0013 entrega `GET /v1/eventos` para web e app. O `EventSource` nativo não envia `Authorization` nem
`X-Barbearia`, o token não pode ir na URL (ADR 0023) e um fluxo aberto continua depois que a sessão ou o
vínculo deixam de valer.

## Decisão

1. **Sem dependência nova.** Servidor: `@Sse()` do NestJS. Cliente: leitor próprio de `text/event-stream`
   sobre `fetch`, em `packages/cliente-api`, com o mesmo token e a mesma renovação das demais chamadas. No
   app, o `fetch` global do Expo entrega o corpo em partes (provado no emulador Android; iOS não verificado).
2. **Autenticação igual à das demais rotas:** `Authorization: Bearer` e `X-Barbearia`, pelas guardas
   globais. `401`, `400`, `403` e `503` saem como `problem+json` antes do fluxo.
3. **Módulo transversal `modules/tempo-real`** (`application` e `presentation`), que assina o
   `PublicadorEventos`; nenhum módulo o importa. A entrega é síncrona, em memória, sem banco.
4. **Filtro único e puro:** barbearia primeiro, negando por padrão; destinos "agendamento", "toda a
   barbearia" e "conta" (este ignora o papel). O payload é montado campo a campo, só com identificadores.
5. **Revogação por revalidação:** nada é entregue depois do fim do token; um temporizador encerra as
   vencidas a cada 5 s e, a cada 25 s por conexão, manda o batimento e revalida sessão, vínculo, papel e
   escopo. Sem resposta do banco, encerra.
6. **Limites:** 5 conexões por conta (a 6ª encerra a mais antiga, motivo `limite`, sem reconexão
   automática) e corte do cliente que não lê (`maxPendingDataLength` de 64 KiB).
7. **Sem retomada:** não há buffer nem `Last-Event-ID`; a tela reconsulta ao receber `conexao.aberta`.
8. **`acesso_alterado`:** o cliente reabre uma vez. Um segundo sem `conexao.aberta` no meio é anomalia (o
   servidor sempre envia a abertura antes) e o cliente para, como no `limite`.
9. **Uma instância da API.**

## Alternativas consideradas

| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| `react-native-sse` | pronta | dependência nova; duas implementações | o `fetch` do Expo já entrega em partes |
| `EventSource` com token na URL ou cookie | reconexão pronta | token em log e histórico; cookie não serve ao app | contraria o ADR 0023 |
| WebSocket | bidirecional | o fluxo é só do servidor | ADR 0012 |
| Encerrar na hora pelo evento de revogação | sem janela | acopla identidade e vínculos ao fluxo | a janela só expõe identificadores |
| `429` na 6ª conexão | previsível | aba esquecida impede a nova | a mais nova é a que a pessoa usa |

## Consequências

- **Janela de revogação de até cerca de 25 s** em uma conexão já aberta.
- Eventos perdidos numa queda não voltam; quem consome reconsulta.
- Com mais de uma instância, eventos se perdem sem erro visível (seria preciso LISTEN/NOTIFY).
- `agendamento.alterado` e `agendamento.status_alterado` têm tipo e mapeamento, ainda sem produtor
  (specs 0014, 0017 e 0019).
- Ativar ou desativar profissional e mudar os serviços dele não geram `disponibilidade.alterada`.
