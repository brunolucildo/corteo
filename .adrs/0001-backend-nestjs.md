# 0001 — Backend em TypeScript com NestJS

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O contexto inicial previa C# com ASP.NET Core. O responsável tem C# como stack principal e quer mostrar no portfolio **outra tecnologia de backend de mercado grande**. O projeto já usa TypeScript no web (Next.js) e no mobile (Expo).

## Decisão
O backend é em **TypeScript com NestJS**, substituindo o C# do contexto inicial.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| C# / ASP.NET Core (contexto inicial) | domínio do responsável; EF Core maduro | não amplia o portfolio; mais uma linguagem além do TypeScript | objetivo de portfolio |
| Java / Spring Boot | mercado corporativo forte | curva maior; mais cerimônia para o MVP | escolha do responsável |
| Python / FastAPI ou Django | mercado grande | menos aderente a DDD e monólito modular neste domínio | escolha do responsável |

## Consequências
- Positivas: uma linguagem em todo o monorepo; contratos e tipos compartilháveis; curva curta para quem vem de C#.
- Negativas: Clean Architecture e DDD exigem disciplina (o framework não impõe); escolhas de ORM e padrões ficam por conta do projeto.
- Impacto em código, operação e time: define a stack de `apps/api`; versões A DEFINIR.
