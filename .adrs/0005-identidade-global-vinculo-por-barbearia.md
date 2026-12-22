# 0005 — Identidade global com vínculo por barbearia

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O app mobile é único e o cliente entra em uma barbearia por código ou link. O mesmo e-mail pode ser cliente em mais de uma barbearia.

## Decisão
Cada pessoa tem **uma conta global** (um login). O **papel** (cliente, barbeiro, administrador) vive no **vínculo** da conta com cada barbearia.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Usuário pertence a uma só barbearia | mais simples | o mesmo e-mail vira outra conta em outra barbearia; difícil de corrigir depois | escolha do responsável |

## Consequências
- Positivas: um login; papéis diferentes por barbearia.
- Negativas: login precisa de contexto de barbearia; modelo de dados mais rico.
- Impacto em código, operação e time: identificação da barbearia na requisição é A DEFINIR (`API.md`).
