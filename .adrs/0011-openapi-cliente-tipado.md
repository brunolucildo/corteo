# 0011 — OpenAPI gerado com cliente tipado

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
Web e mobile consomem a mesma API REST e precisam ficar sincronizados com ela.

## Decisão
Gerar o **OpenAPI** a partir do NestJS e gerar um **cliente tipado** para web e mobile.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Tipos compartilhados à mão no monorepo | simples no início | tende a divergir | escolha do responsável |

## Consequências
- Positivas: as três pontas ficam sincronizadas automaticamente.
- Negativas: depende de uma ferramenta de geração, ainda não escolhida.
- Impacto em código, operação e time: o cliente gerado não deve ser editado à mão (`RULES.md`, "Gerados"); ferramenta de geração A DEFINIR (`API.md`).
