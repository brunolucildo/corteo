# 0028 — Convenção de listagem: paginação, busca, filtros e ordenação

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A paginação por página e tamanho já estava decidida e em uso (spec 0005). A spec 0006 define busca, filtros e ordenação, a reutilizar pelas specs 0007 e 0009. Os nomes dos parâmetros são **premissa não confirmada**.

## Decisão
1. **Parâmetros:** `?pagina&tamanho&busca&estado&ordenar`, mais filtros próprios da rota (ex.: `categoriaId`).
2. **Resposta:** `{ itens, pagina, tamanho, total }`, com `total` exato do recorte.
3. **Paginação:** `pagina` a partir de 1; `tamanho` padrão 20, máximo 100.
4. **Busca:** trecho do nome, até 120 caracteres, sem diferenciar maiúsculas (acentos **são** diferenciados); `%` e `_` são literais; vazia é ignorada.
5. **Estado:** `ativos` (padrão), `inativos` ou `todos`; fora de `ativos`, só o administrador (`403`).
6. **Ordenação:** `ordenar=campo` ou `-campo`, um só campo, entre os permitidos pela rota; o primeiro é o padrão; desempate por `id`. Nome ordena com `COLLATE "pt-BR-x-icu"`.
7. **Valor inválido ou repetido** é `400` com `erros` por campo; nada é ajustado em silêncio. Parâmetro desconhecido é ignorado.
8. **Código:** `apps/api/src/shared/listagem.ts` (sobre `paginacao.ts`); o SQL fica na `infrastructure` de cada módulo, sempre parametrizado.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Cursor | estável com inserções | sem salto de página nem total | já decidido por página; volumes pequenos |
| `ILIKE` com escape | usa índices trigram no futuro | escape de curingas é fácil de esquecer | `strpos` é literal por construção |
| Ordenação livre por qualquer coluna | flexível | expõe o esquema e permite consultas caras | lista permitida |

## Consequências
- Positivas: mesmo contrato em todas as listas; entrada validada em um ponto.
- Negativas: `strpos` varre as linhas da barbearia (aceitável no volume esperado); busca não ignora acento; o total custa uma consulta a mais. As listas da spec 0005 só paginam.
- Impacto: `API.md` §1.3 e §3; specs 0007 e 0009.
