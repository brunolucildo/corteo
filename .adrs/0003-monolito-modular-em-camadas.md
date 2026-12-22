# 0003 — Monólito modular em camadas, com contrato público e eventos de domínio

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O contexto inicial pede monólito modular com 9 domínios, Clean Architecture, SOLID e DDD, independente de web e mobile. Faltava definir a organização interna dos módulos e como eles se comunicam.

## Decisão
Cada módulo (`apps/api/src/modules/<modulo>`) é dividido em **camadas** `domain`, `application`, `infrastructure` e `presentation`, com dependência **só para dentro**. Módulos conversam por **contrato público** (consultas) e por **eventos de domínio no mesmo processo** (efeitos colaterais). Regras de mapeamento: um caso de uso por fluxo; controller sem regra de negócio; interface de repositório no `domain` e implementação na `infrastructure`.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Vertical slices dentro do módulo | menos cerimônia | afasta-se do texto do contexto inicial | escolha do responsável |
| Chamadas diretas entre módulos | mais simples | acoplamento; quebra a fronteira modular | escolha do responsável |

## Consequências
- Positivas: regras de negócio isoladas; fronteiras verificáveis por ferramenta (gate-alvo).
- Negativas: mais arquivos e cerimônia.
- Impacto em código, operação e time: base do `target-architecture.md`; garantia de entrega dos eventos A DEFINIR.
