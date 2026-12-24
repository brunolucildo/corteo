# 0037 — Agendamento no app: dia e campo vindos da API, chave de idempotência e rotas do fluxo

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto

A spec 0015 leva o agendamento ao app do cliente. O app não conhece o fuso da barbearia antes da
primeira consulta de horários, a consulta recusava com o mesmo `422` causas diferentes e o Expo
instalado não oferece `crypto.randomUUID`.

## Decisão

1. **`data` opcional** em `GET /v1/agendamentos/horarios-disponiveis`: sem ela, hoje no fuso da
   barbearia. O app parte da `data` da resposta e monta os 8 dias somando no calendário.
2. **`erros[].campo` nos `422` da consulta** (`clienteId`, `servicoIds`, `profissionalId`) e
   `clienteId` na criação sem cadastro. O app escolhe a mensagem e o passo pelo campo e nunca mostra
   o texto da API.
3. **Chave de idempotência** de `Date.now()` e `Math.random()`, guardada em memória num mapa
   por conteúdo do envio (serviços em ordem fixa, como a API compara): o mesmo conteúdo repete a
   chave, ainda que outro envio tenha acontecido no meio. A trava de envio único também fica no
   estado do fluxo, não na tela. Não é segredo.
4. **Rotas** `app/agendar/` com Stack próprio e estado em reducer no layout (`key` pela barbearia).
   `Stack.Protected` troca os passos pela confirmação. Nada de dado pessoal em parâmetro de rota.

## Alternativas consideradas

| Alternativa | Por que não |
| --- | --- |
| Calcular o hoje pelo relógio do aparelho | erra o dia em outro fuso e gera `422` |
| `expo-crypto` | dependência nova sem ganho: a chave só precisa ser única |
| `@react-native-community/datetimepicker` | módulo nativo para 8 dias, no fuso do aparelho |

## Consequências

- Fechar o app durante um envio sem resposta perde a chave; com "qualquer profissional", refazer pode
  duplicar (premissa P3 do plano 0015).
- A web também passa a mostrar a mensagem do campo na consulta de horários.
