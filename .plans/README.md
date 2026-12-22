# Planos

Cada desenvolvimento tem um plano aqui, gerado a partir de uma spec de `.specs/`. **Sem plano com status `pronto para implementar`, não há código** (`.docs/RULES.md`, seção 2).

## Padrão de nome

- Plano: `NNNN-slug-plan.md`, com a mesma numeração e o mesmo slug da spec.
- Mapa de um épico (quando `breakdown-specs` quebra um pedido grande em várias specs): `<epic>-breakdown.md`.

O modelo do plano está em `.docs/RULES.md`, seção 4.

## Planos existentes (2026-12-22)

- **Por spec:** `NNNN-slug-plan.md` para as 54 specs (0001 a 0054), todos em `rascunho`.
- **Por fase:** `fase-1-fundacao-plan.md` a `fase-5-evolucao-plan.md` (ordem de execução, marcos, gates e critério de saída).
- **Início:** `INICIAR-NOVA-SESSAO.md` traz o passo a passo para começar o desenvolvimento.
- Um plano só vira `pronto para implementar` depois da validação do Advisor e da resolução das perguntas bloqueantes.

- **Estado (2026-12-22):** o plano `0001-plataforma-esqueleto-plan.md` teve as fatias 1 a 7 executadas (a 7 é a documentação). O PR e a prova do CI dependem do responsável; os ADRs 0016 a 0019 aguardam aceite.
