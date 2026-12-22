# 0020 — Propagação do tenant, papéis de banco e executor transacional

- **Status:** proposto
- **Data:** 2026-12-22

## Contexto
O ADR 0004 decidiu banco único, `tenant_id` em toda tabela de negócio e RLS como segunda barreira, mas deixou `A DEFINIR` como a barbearia da requisição chega ao banco e com qual papel a aplicação conecta. A spec 0002 precisa fechar isso antes de qualquer tabela de negócio (specs 0003 a 0009). O esqueleto da spec 0001 conectava com o superusuário do contêiner, que ignora a RLS. Decisões e nomes abaixo são **premissa não confirmada** até o responsável aceitar este ADR.

## Decisão
1. **Propagação do tenant:** a barbearia vale só dentro de uma transação, por `select set_config('app.tenant_id', $1, true)` (escopo local à transação) executado logo após o `BEGIN`. A política RLS lê `nullif(current_setting('app.tenant_id', true), '')::uuid`: sem configuração (ausente ou vazia) o predicado é `NULL` e a consulta devolve zero linhas (falha fechada). O nome da configuração é `CONFIGURACAO_BARBEARIA` em `apps/api/src/infrastructure/executor-transacional-postgres.ts`.
2. **Dois papéis de banco**, criados por `pnpm db:papeis` (não por migration):
   - `corteo_app`: `LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION`; só DML nas tabelas, e só `SELECT` em `barbearia`; não é membro de `corteo_admin`. Usado pela API (`DATABASE_URL`).
   - `corteo_admin`: `LOGIN NOSUPERUSER BYPASSRLS` (sem `CREATEROLE`, `CREATEDB` nem `REPLICATION`); `CONNECT` e `CREATE` no banco, `USAGE` e `CREATE` em `public`. Usado por migrations e CLI (`DATABASE_ADMIN_URL`); nunca pela API.
3. **Provisionamento:** `apps/api/scripts/db-papeis.ts` (`pnpm db:papeis`), idempotente, conecta como o superusuário `POSTGRES_*` e lê as senhas das duas URLs (`DATABASE_URL` e `DATABASE_ADMIN_URL`, com usuário fixo `corteo_app` e `corteo_admin`). Ordem obrigatória: `pnpm db:up` → `pnpm db:papeis` → `pnpm db:migrate`. A migration `0001_tabela_barbearia` falha com mensagem clara se os papéis não existirem. Em volume criado antes da spec 0002, o script transfere o schema `drizzle`, sua tabela e sequência ao `corteo_admin` (sem apagar o volume). Senhas entram por `escapeLiteral` do `pg`; o script nunca imprime URL nem senha. A função `provisionarPapeis` é reutilizada pelos testes.
4. **Executor transacional:** a porta `ExecutorTransacional` (`apps/api/src/shared/executor-transacional.ts`) é o único caminho de acesso do papel de aplicação ao banco: `comBarbearia(id, trabalho)` (recusa `id` que não seja UUID antes de tocar o banco) e `semBarbearia(trabalho)` (configuração vazia, para contratos internos sem tenant). A implementação `ExecutorTransacionalPostgres` fica em `apps/api/src/infrastructure/`:
   - usa `pool.connect()` próprio (não `db.transaction` sobre o pool) e `release(erro)` quando BEGIN, configuração, COMMIT ou ROLLBACK falham, de modo que a conexão em estado incerto é descartada e não volta ao pool;
   - registra um ouvinte de `error` no cliente durante a transação (conexão derrubada não derruba o processo) e o remove ao liberar;
   - **falha fechada:** na primeira transação confere `rolsuper` e `rolbypassrls` do `current_user` e recusa (`PapelInseguroError`) se algum for verdadeiro; só memoriza o sucesso.
   - sem `DATABASE_URL`, `ExecutorTransacionalIndisponivel` rejeita qualquer acesso.
5. **Função SQL de RLS:** `habilitar_isolamento_por_barbearia(regclass)` (migration `0002`), chamada na migration de cada tabela de negócio. Valida que a tabela tem `tenant_id uuid NOT NULL`, faz `ENABLE` e `FORCE ROW LEVEL SECURITY`, cria a política `isolamento_por_barbearia` (`FOR ALL TO corteo_app`, com `USING` e `WITH CHECK` iguais) e concede `SELECT, INSERT, UPDATE, DELETE` a `corteo_app`. `SECURITY INVOKER`, `search_path` fixo, `EXECUTE` revogado de `PUBLIC`; nunca concede `TRUNCATE`, `REFERENCES` nem `TRIGGER` e nunca usa `ALTER DEFAULT PRIVILEGES`. A parte de esquema é o helper Drizzle `colunaTenantId()` e `indicePorTenant()` (`apps/api/src/infrastructure/esquema/tenant.ts`).
6. **Regras do código administrativo:** arquivo cujo nome termina em `-admin.ts` (ex.: `repositorio-barbearia-admin.ts`) e tudo em `apps/api/src/cli/` (que abre a conexão em `conexao-admin.ts`) usam o papel administrativo. O dependency-cruiser (`.dependency-cruiser.cjs`) proíbe que código da API fora de `src/cli/` (e fora de `*.spec.ts`) importe `src/cli/` (`api-sem-cli`) ou arquivos `-admin` (`api-sem-conexao-administrativa`). A CLI `barbearia:criar` é a única porta de escrita em `barbearia`.
7. **Núcleo:** a barbearia pertence ao núcleo (`apps/api/src/nucleo/barbearia/`), fora dos nove módulos e fora da RLS; fora do núcleo só a camada `application` é importável (`nucleo-so-por-application`).

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| `SET` de sessão (`set_config(..., false)`) | uma chamada por conexão | vaza o tenant entre requisições no pool | risco de vazamento |
| `SET LOCAL` com `db.transaction` do Drizzle sobre o pool | menos código | não controla a liberação da conexão em falha de COMMIT/ROLLBACK | `pool.connect()` próprio com `release(erro)` |
| Conectar com um só papel (proprietário ou superusuário) | simples | superusuário e `BYPASSRLS` ignoram a RLS; `FORCE` não vale para eles | derrota o ADR 0004 |
| Papéis criados em migration ou em `docker-entrypoint-initdb.d` | um passo a menos | senha em SQL versionado; não cobre volume existente nem CI | script idempotente `db:papeis` |
| Só filtro `tenant_id` na aplicação | sem custo extra | um erro de código vaza dados | ADR 0004 |
| Política com `current_setting(...)::uuid` sem `nullif` | mais curta | configuração vazia vira erro de cast em vez de zero linhas | `nullif` garante falha fechada |
| Função de RLS `SECURITY DEFINER` | executável por papel sem privilégio | eleva privilégio | `SECURITY INVOKER`, executada pelo administrativo |

## Consequências
- Positivas: o vazamento entre barbearias exige duas falhas (filtro e RLS); sem tenant a resposta é vazia; a aplicação não consegue desligar a RLS nem assumir o papel administrativo (provado por testes de integração com PostgreSQL real).
- Negativas: um passo a mais de provisionamento (`db:papeis`); duas URLs de banco e `.env` antigo precisa ser refeito; toda consulta da aplicação passa pelo executor; a RLS **não** protege contra SQL injection (a injeção ocorre dentro do escopo do tenant) nem contra o papel administrativo.
- Impacto em código, operação e time: toda migration de tabela de negócio chama `habilitar_isolamento_por_barbearia`, usa FK composta `(tenant_id, id)` e unicidade com `tenant_id` (`DATA.md`); `DATABASE_URL` passa a ser `corteo_app` e `DATABASE_ADMIN_URL` é nova; o CI roda `pnpm db:papeis` antes das migrations; o teste de isolamento roda no job `complementar`, fora do gate (`QA.md` §3, risco registrado).

> Pendência não bloqueante: confirmar que a hospedagem escolhida (spec de infraestrutura, `A DEFINIR`) permite criar papel com `BYPASSRLS` e dois papéis de login; caso contrário, reavaliar o papel administrativo. Dono: Bruno Lucildo.
