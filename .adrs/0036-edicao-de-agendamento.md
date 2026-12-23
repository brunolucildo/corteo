# 0036 — Edição de agendamento: privilégios, revalidação por mudança e porta de afetados

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto

A spec 0014 deixa o administrador editar um agendamento (serviços, profissional, início e observações).
O ADR 0033 (item 6) só permitia à aplicação alterar `status`, `motivo_cancelamento` e `atualizado_em`,
sem apagar itens. Além disso, criar uma exceção de horário precisa listar os agendamentos cobertos, e
`agendamentos` já depende de `profissionais`.

## Decisão

1. **Complementa o item 6 do ADR 0033** (migration `0017`): `UPDATE` também de `profissional_id`,
   `inicio`, `fim` e `observacoes`; `DELETE` em `agendamento_item`, sem `UPDATE` (a cópia continua
   imutável). `cliente_id`, `origem` e autor não mudam; o agendamento não é apagado.
2. **Um só `PATCH`** (trocar profissional é um campo). Travas: agendamento, profissionais atual e novo
   por id, serviços novos. Cada mudança revalida só o que afeta; a sobreposição continua do banco.
   Sem trava otimista.
3. **Porta `AgendamentosAfetados`** declarada em `profissionais` e implementada em `agendamentos`, por
   um módulo global pequeno: inverte a dependência e evita ciclo. A exceção só avisa.

## Alternativas consideradas

| Alternativa | Por que não |
| --- | --- |
| Cancelar e criar outro agendamento na edição | perde o identificador, o histórico e a cópia dos itens mantidos |
| `UPDATE` no item | a cópia de preço deixaria de ser garantida pelo banco |
| `profissionais` consultar um contrato de `agendamentos` | ciclo entre módulos |

## Consequências

- A garantia de que o agendamento não muda de horário deixa de ser do banco e passa a ser do caso de uso.
- O item removido some; a auditoria guarda só que `servicos` mudou.
- A 0017 reutiliza `RemarcarAgendamento` e os indicadores `mudouHorario` e `mudouProfissional`.
