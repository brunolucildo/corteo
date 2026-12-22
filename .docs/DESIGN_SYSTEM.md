# DESIGN_SYSTEM — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, o código dos componentes.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Decisão e alternativas

| Superfície | Biblioteca | Observação |
| --- | --- | --- |
| Web | **shadcn/ui** com Tailwind CSS | contexto inicial §6 |
| Mobile | **NativeWind** com **componentes ao estilo shadcn** | sugestão aprovada em R6; biblioteca exata de componentes a conferir na spec |

- A escolha do NativeWind permite **reaproveitar os tokens do Tailwind** entre web e mobile.
- Alternativa avaliada para o mobile: componentes próprios com `StyleSheet` (mais controle, mais trabalho). Não escolhida.

## 2. Onde cada componente vive

> ⚠ A DEFINIR: pacote compartilhado de tokens e se haverá `packages/` de UI; componentes de web e mobile ficam em `apps/web` e `apps/mobile` — impacto: monorepo — dono: Bruno Lucildo

## 3. Tokens

> ⚠ A DEFINIR: cor (claro e escuro), tipografia, espaçamento, raio, sombra — impacto: toda a UI; depende de `DESIGN.md` e `BRAND.md` — dono: Bruno Lucildo

Requisitos já aprovados:

- os tokens de cor existem em **tema claro e escuro** desde o início;
- as **cores de cada barbearia** (e o logo) são personalizáveis (`BRAND.md` seção 4), então os tokens de cor precisam poder ser **sobrescritos por tenant** em tempo de execução, na web e no mobile.

> ⚠ A DEFINIR: mecanismo de tokens por tenant (variáveis CSS na web e equivalente no NativeWind) — impacto: arquitetura do design system — dono: Bruno Lucildo

## 4. Contrato de componentes

- Cada componente deve respeitar **WCAG AA** (contraste, foco, rótulos).
- Estados mínimos: padrão, foco, desabilitado, carregando, erro e vazio, quando aplicável.

> ⚠ A DEFINIR: padrão de props, variantes e testes de componente — dono: Bruno Lucildo

## 5. Componentes atuais

Nenhum. Nada foi implementado.

## 6. Receita para adicionar um componente

> ⚠ A DEFINIR: passos (nome, onde fica, tokens, estados, acessibilidade, teste de componente) — dono: Bruno Lucildo (definir quando o primeiro componente existir)

## 7. Lacunas

Biblioteca de componentes do mobile e arquitetura de tokens compartilhados ainda não escolhidas; ver seções 2 e 3.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| shadcn/ui na web | decidido | contexto §6 | UI web | — |
| NativeWind com componentes estilo shadcn no mobile | sugestão aprovada | R6, 2026-12-22 | UI mobile | — |
| Tema claro e escuro nos tokens | decidido | R6, 2026-12-22 | tokens | — |
| Tokens de cor sobrescritos por barbearia | decidido | G4 do bloco 3, 2026-12-22 | design system | — |
| Mecanismo de tokens por tenant | A DEFINIR | G4 do bloco 3 | design system | Bruno Lucildo |
| Onde vivem componentes e tokens | A DEFINIR | R3 | monorepo | Bruno Lucildo |
| Valores dos tokens | A DEFINIR | R6 | identidade | Bruno Lucildo |
| Biblioteca de componentes do mobile | A DEFINIR (a conferir) | R6 | mobile | Bruno Lucildo |
