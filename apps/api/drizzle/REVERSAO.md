# Reversão manual das migrations

O Drizzle Kit não gera "down" automático. Cada migration tem aqui o SQL de reversão, a ser
executado à mão (e conferido) por quem opera o banco. Em seguida, remova a linha correspondente
de `drizzle.__drizzle_migrations` se for reaplicar.

## 0000_extensao_btree_gist

```sql
-- Só funciona se nenhum objeto depender da extensão (ex.: a restrição de exclusão da agenda).
DROP EXTENSION IF EXISTS btree_gist;
```

## 0001_tabela_barbearia

```sql
-- Não existe dado de negócio referenciando `barbearia` ainda; com tabelas de negócio, remova-as antes.
DROP TABLE IF EXISTS barbearia;
```

## 0002_funcao_isolamento_por_barbearia

```sql
-- Antes, desfaça a RLS das tabelas que a usaram (ALTER TABLE ... DISABLE ROW LEVEL SECURITY;
-- DROP POLICY isolamento_por_barbearia ON ...).
DROP FUNCTION IF EXISTS habilitar_isolamento_por_barbearia(regclass);
```

## Papéis de banco (`pnpm db:papeis`, spec 0002)

Os papéis `corteo_app` e `corteo_admin` NÃO são criados por migration; o script `pnpm db:papeis`
(superusuário `POSTGRES_*`) os cria e os atualiza. Reversão manual, só depois de reverter todas as
migrations que concedem privilégios a eles e com o banco sem objetos pertencentes a eles:

```sql
-- Como superusuário. Se `drizzle` foi transferido ao papel administrativo, devolva-o antes:
ALTER SCHEMA drizzle OWNER TO corteo;
ALTER TABLE drizzle.__drizzle_migrations OWNER TO corteo;
DROP OWNED BY corteo_app;   -- revoga privilégios concedidos
DROP OWNED BY corteo_admin; -- ATENÇÃO: apaga objetos do papel administrativo (tabelas, função)
DROP ROLE corteo_app;
DROP ROLE corteo_admin;
```

## 0003_tabelas_conta_consentimento

```sql
-- Remova antes sessao_refresh e sessao (0005 e 0004), que referenciam conta. Apaga contas e aceites.
DROP TABLE IF EXISTS consentimento;
DROP TABLE IF EXISTS conta;
```

## 0004_tabela_sessao

```sql
-- Remova antes sessao_refresh (0005). Encerra de fato todas as sessões (todos precisam logar de novo).
DROP TABLE IF EXISTS sessao;
```

## 0005_tabela_sessao_refresh

```sql
-- Invalida todos os refresh tokens emitidos.
DROP TABLE IF EXISTS sessao_refresh;
```

## 0006_tabela_limite_tentativa

```sql
-- Zera todos os contadores e bloqueios de tentativas (quem estava bloqueado volta a poder tentar).
DROP TABLE IF EXISTS limite_tentativa;
```

## 0007_tabela_redefinicao_senha

```sql
-- Invalida todos os links de redefinição pendentes e remove o histórico de redefinições.
DROP TABLE IF EXISTS redefinicao_senha;
-- A aplicação deixa de poder alterar a senha (só lê e insere em `conta`, como na 0003).
REVOKE UPDATE (senha_hash) ON TABLE conta FROM corteo_app;
```

## 0008_tabelas_vinculo_auditoria

```sql
-- Apaga todos os vínculos (ninguém acessa mais nenhuma barbearia) e TODO o registro de auditoria.
-- A política e os privilégios somem com as tabelas. Reverta antes o código que os usa.
DROP TABLE IF EXISTS auditoria;
DROP TABLE IF EXISTS vinculo;
```

## 0009_tabelas_categoria_servico

Exercitada em 2026-12-23 num contêiner descartável: reverter, remover o registro e reaplicar.

```sql
-- Apaga TODO o catálogo de serviços e categorias. A política e os privilégios somem com as tabelas.
-- Reverta antes o código que as usa. `servico` referencia `categoria_servico`: nesta ordem.
DROP TABLE IF EXISTS servico;
DROP TABLE IF EXISTS categoria_servico;
```

## 0010_tabelas_profissional

Exercitada em 2026-12-23 num contêiner descartável: reverter, remover o registro e reaplicar.

```sql
-- Apaga TODOS os profissionais e os serviços marcados. Política e privilégios somem com as tabelas.
-- Reverta antes o código que as usa. Precisa vir antes de reverter a 0009 (referencia `servico`) e a
-- 0008 (referencia `vinculo`). Não desfaz os vínculos de barbeiro criados pelas associações nem a
-- auditoria: eles continuam nas tabelas da 0008.
DROP TABLE IF EXISTS profissional_servico;
DROP TABLE IF EXISTS profissional;
```

## 0011_tabelas_horarios

Exercitada em 2026-12-23 num contêiner descartável: reverter, remover o registro e reaplicar.

```sql
-- Apaga TODAS as jornadas, intervalos, folgas, férias, ausências e bloqueios. Política, índices e
-- privilégios somem com as tabelas. Reverta antes o código que as usa. Precisa vir antes de reverter a
-- 0010 (as cinco referenciam `profissional`).
DROP TABLE IF EXISTS bloqueio;
DROP TABLE IF EXISTS ausencia;
DROP TABLE IF EXISTS folga;
DROP TABLE IF EXISTS jornada_intervalo;
DROP TABLE IF EXISTS jornada_faixa;
```

## 0012_tabela_cliente

Exercitada em 2026-12-23 num contêiner descartável, junto com a 0013: reverter, remover os dois registros
e reaplicar.

```sql
-- Apaga TODOS os clientes e os seus dados pessoais. Política, índices e privilégios somem com a tabela.
-- Reverta antes o código que a usa (inclusive o consumidor do evento de vínculo e a CLI
-- `cliente:reconciliar`). Precisa vir antes de reverter a 0008 (referencia `vinculo`). A auditoria do
-- grupo `clientes` continua na tabela da 0008.
DROP TABLE IF EXISTS cliente;
```

## 0013_reconciliacao_clientes

```sql
-- Só insere em `cliente` e em `auditoria`: não há esquema a desfazer. Remover a tabela (0012) apaga os
-- cadastros criados. Para reaplicar só a 0013, remova o registro dela: repetir não duplica cliente.
```

## 0014_tabelas_agendamento

Exercitada em 2026-12-23 num contêiner descartável, junto com a 0015: reverter, remover os dois registros
e reaplicar.

```sql
-- Apaga TODOS os agendamentos, itens e históricos. A restrição de exclusão, a política, os índices e os
-- privilégios somem com as tabelas; a extensão `btree_gist` (0000) fica. Reverta antes o código que as
-- usa. Precisa vir antes de reverter a 0012, a 0010 e a 0009 (referenciam `cliente`, `profissional` e
-- `servico`).
DROP TABLE IF EXISTS agendamento_historico_status;
DROP TABLE IF EXISTS agendamento_item;
DROP TABLE IF EXISTS agendamento;
```

## 0015_tabela_evento_dominio

Exercitada em 2026-12-23 num contêiner descartável, junto com a 0014: reverter, remover os dois registros
e reaplicar.

```sql
-- Apaga TODOS os eventos ainda não consumidos. Política, índice e privilégios somem com a tabela.
-- Reverta antes o código que grava nela. Não depende da 0014.
DROP TABLE IF EXISTS evento_dominio;
```

## 0016_servico_intervalo_inicio

Exercitada em 2026-12-23 num contêiner descartável: reverter e reaplicar.

```sql
-- Perde só o intervalo de início configurado. A restrição e o privilégio somem com a coluna.
-- Reverta antes o código que a usa. Depois, remova o registro da migration para reaplicar.
ALTER TABLE servico DROP COLUMN IF EXISTS intervalo_inicio_minutos;
```

## 0017_edicao_agendamento

Exercitada em 2026-12-23 num contêiner descartável: reverter, remover o registro e reaplicar.

```sql
-- Só privilégios: nenhum dado é perdido. Reverta antes o código da edição, que passaria a falhar.
REVOKE UPDATE ("profissional_id", "inicio", "fim", "observacoes") ON TABLE "agendamento" FROM corteo_app;
REVOKE DELETE ON TABLE "agendamento_item" FROM corteo_app;
```
