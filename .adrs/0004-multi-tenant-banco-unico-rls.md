# 0004 — Multi-tenant: banco único, `tenant_id` e RLS

- **Status:** aceito
- **Data:** 2026-12-22

## Contexto
O produto deve suportar várias barbearias com isolamento de dados (contexto §1 e §7), desde o início (confirmado em 2026-12-22). O orçamento é só gratuito.

## Decisão
**Banco único**, `tenant_id` em toda tabela de negócio, filtro na aplicação e **Row-Level Security** do PostgreSQL como segunda barreira.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Só `tenant_id` na aplicação | mais simples | um erro de código vaza dados entre barbearias | menor segurança |
| Schema por tenant | isolamento maior | custo de migrations, conexões e operação | não cabe no orçamento gratuito |
| Banco por tenant | isolamento máximo | custo operacional | idem |

## Consequências
- Positivas: defesa em profundidade contra vazamento.
- Negativas: políticas de RLS em SQL manual nas migrations; testes de isolamento obrigatórios.
- Impacto em código, operação e time: como o tenant chega ao banco e com quais papéis de banco a aplicação conecta ficou para o ADR 0020 (`proposto`; ver nota abaixo).

> **Nota (2026-12-22, sem mudar a decisão):** o ADR 0020 detalha a propagação do tenant por configuração local à transação, os papéis `corteo_app` (sem `BYPASSRLS`) e `corteo_admin`, o executor transacional e a função SQL `habilitar_isolamento_por_barbearia`. A RLS não protege contra SQL injection nem contra o papel administrativo; FK entre tabelas de negócio exige chave composta `(tenant_id, id)` (`DATA.md` §6).
