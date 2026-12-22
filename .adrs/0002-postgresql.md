# 0002 — PostgreSQL como banco de dados

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O contexto inicial §6 prevê PostgreSQL. O produto exige consistência para agenda e financeiro, multi-tenancy e controle de concorrência.

## Decisão
O banco de dados é o **PostgreSQL**, confirmado pelo responsável como decisão cara de reverter.

## Alternativas consideradas
Não avaliadas.

## Consequências
- Positivas: restrição de exclusão para a agenda (ADR 0009), RLS (ADR 0004) e fila pg-boss no mesmo banco (ADR 0008).
- Negativas: SQL escrito à mão nas migrations para esses recursos.
- Impacto em código, operação e time: versão e hospedagem A DEFINIR.
