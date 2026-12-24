# DATA — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, o schema em `apps/api`.
> **Status:** alvo; núcleo de barbearia e isolamento por tenant (spec 0002), tabelas de identidade (specs 0003 e 0004), vínculo e auditoria (spec 0005), categorias e serviços (spec 0006), profissionais (spec 0007), clientes (spec 0009, §12), agendamentos (spec 0011, §13) e intervalo de início do serviço (spec 0012) implementados
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Princípios aprovados

- **PostgreSQL** como banco (ADR 0002); **Drizzle** para acesso e migrations (ADR 0007).
- **Banco único**, `tenant_id` em toda tabela de negócio e **RLS** (ADR 0004).
- **Conta global** com **vínculo por barbearia** (ADR 0005).
- **Datas em UTC**; fuso configurado por barbearia; moeda BRL.
- Histórico financeiro, de assinaturas e de consumo **não é apagado** (`BUSINESS.md` 6.3). Pedido de exclusão do titular **anonimiza** dados pessoais e mantém registros (ADR 0014).
- Conflito de agenda impedido por **restrição de exclusão** por profissional (ADR 0009).
- Tabelas e colunas em **português sem acento** e `snake_case`; `tenant_id` mantém o nome já documentado (decidido em 2026-12-22).
- A barbearia da requisição chega ao banco por **configuração local à transação**, lida pelas políticas RLS; dois papéis de banco: **aplicação** (sem `BYPASSRLS`) e **administrativo** (migrations e jobs). Detalhe no ADR 0020 (`proposto`) e na seção 6 (decidido em 2026-12-22).

## 2. Entidades candidatas

> Lista **derivada dos requisitos** do contexto inicial; não é um modelo aprovado. O modelo detalhado nasce nas specs de cada módulo.

| Módulo | Entidades candidatas |
| --- | --- |
| `identidade-acesso` | usuário (conta global), vínculo com barbearia e papel, sessão, redefinição de senha, consentimento, registro de auditoria; **implementados** conta, consentimento, sessão, refresh da sessão, redefinição de senha e limite de tentativas (§7), vínculo e auditoria (§8) |
| Núcleo | barbearia (tenant), com fuso, código ou link de entrada e identidade visual (logo e cores); **implementado** nome, código, fuso e estado (seção 6), sem identidade visual ainda |
| `clientes` | cliente (por barbearia; **implementado**, §12) |
| `profissionais` | profissional e serviços executados (**implementados**, §10), jornada, intervalo, folga/férias/ausência e bloqueio (**implementados**, §11), percentual de comissão |
| `servicos` | serviço, categoria (**implementados**, §9), exceção de percentual de comissão por serviço |
| `agendamentos` | agendamento, itens de serviço (com **preço e duração no momento da criação**), histórico de status |
| `assinaturas` | plano, serviços incluídos e utilizações, assinatura, consumo de benefício |
| `pagamentos` | cobrança, pagamento, evento recebido do gateway (idempotência) |
| `financeiro` | lançamento de estimativa de comissão, fechamento mensal de comissão |
| `notificacoes` | notificação, dispositivo de push |

## 3. Dados pessoais

| Dado | Coletado | Finalidade |
| --- | --- | --- |
| Nome, e-mail | sim | conta e comunicação (finalidade formal: A DEFINIR) |
| Telefone | sim | A DEFINIR |
| CPF | sim | A DEFINIR (possível exigência do gateway, a conferir) |
| Data de nascimento | sim | A DEFINIR |

**Conta (spec 0003):** a tabela `conta` guarda nome, e-mail (normalizado) e o hash da senha. O cadastro **não** coleta telefone, CPF nem data de nascimento. A `sessao` guarda só um **rótulo grosso do agente** (ex.: "Chrome em Windows", até 40 caracteres), **sem IP e sem origem**; o `User-Agent` bruto não é gravado. O limite de tentativas guarda só um HMAC (sem e-mail nem IP em claro). Detalhes em §7 e `COMPLIANCE.md`.

> ⚠ A DEFINIR: finalidade e base legal de cada dado pessoal; minimização — impacto: `COMPLIANCE.md` e schema — dono: Bruno Lucildo

**Cliente (spec 0009):** a tabela `cliente` guarda o nome (obrigatório) e, opcionais, telefone, e-mail de contato, CPF e data de nascimento (§12).

## 4. Retenção

> ⚠ A DEFINIR: prazos de retenção por tipo de dado (agendamentos, financeiro, sessões, refresh de sessão, tentativas de login, consentimento, auditoria, logs) — impacto: jobs de limpeza e LGPD — dono: Bruno Lucildo (validar com parecer jurídico). Hoje `sessao`, `sessao_refresh` e `limite_tentativa` **não são apagadas** (a aplicação não tem `DELETE` nas duas primeiras; `limite_tentativa` só apaga o contador no sucesso).

## 5. Lacunas

> **Decidido (2026-12-22):** dinheiro em **inteiro de centavos**, BRL (ADR 0027 `proposto`: colunas `integer` com sufixo `_centavos`).
> ⚠ A DEFINIR: regra de arredondamento (comissão e rateio) — impacto: cálculos de comissão e cobrança — dono: Bruno Lucildo (decidir na spec da Fase 3)
> ⚠ A DEFINIR: índices críticos e volumes esperados — impacto: desempenho da busca de disponibilidade — dono: Bruno Lucildo
> **Parcialmente decidido:** local e CI aplicam as migrations por `pnpm db:migrate` com o papel administrativo (ADR 0019 e 0020).
> ⚠ A DEFINIR: aplicação das migrations e provisionamento dos papéis na demonstração — impacto: operação — dono: Bruno Lucildo
> ⚠ A DEFINIR: estratégia de backup e restauração (depende da hospedagem) — impacto: continuidade — dono: Bruno Lucildo

## 6. Barbearia, isolamento por tenant e papéis de banco (spec 0002, implementado)

Premissas não confirmadas até a aceitação do ADR 0020. Código em `apps/api` (esquema em `src/infrastructure/esquema/`, migrations em `drizzle/`).

### 6.1 Tabela `barbearia` (núcleo, fora da RLS)

`id` (uuid), `nome` (não vazio), `codigo_entrada` (`varchar(8)`, único, `CHECK` de formato: dígitos 2-9 e letras A-Z sem I, L e O), `fuso_horario` (IANA, validado no domínio), `ativa`, `criada_em` e `atualizada_em` (UTC). Sem dado pessoal. Barbearia não é apagada (só `ativa = false`). O papel da aplicação só tem `SELECT`; a escrita é da CLI `barbearia:criar` (papel administrativo). A consulta por código (contrato interno de R8) devolve `{ id, nome, fusoHorario }` só para barbearia ativa; inativa e inexistente são indistinguíveis.

### 6.2 Convenção das tabelas de negócio

- `tenant_id uuid not null references barbearia(id)` e índice em `tenant_id`, pelo helper Drizzle `colunaTenantId()` e `indicePorTenant(nomeTabela, coluna)` (`src/infrastructure/esquema/tenant.ts`).
- RLS habilitada e forçada, com a política `isolamento_por_barbearia` (`FOR ALL TO corteo_app`, `USING` e `WITH CHECK` por `tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid`): sem barbearia definida, zero linhas.
- **Como usar:** na migration da tabela (SQL escrito à mão após o `CREATE TABLE`), chame `SELECT habilitar_isolamento_por_barbearia('nome_da_tabela');`. A função valida a coluna, aplica `ENABLE` e `FORCE`, cria a política e concede `SELECT, INSERT, UPDATE, DELETE` a `corteo_app` (nunca `TRUNCATE`, `REFERENCES` nem `TRIGGER`). Rodar como `corteo_admin` (dono da tabela). Reversão: `apps/api/drizzle/REVERSAO.md`.
- O teste de catálogo (`apps/api/test/verificar-catalogo.ts`) falha se uma tabela de `public` com `tenant_id` não tiver `ENABLE`, `FORCE` e política, ou se uma tabela sem `tenant_id` não estiver na lista explícita `TABELAS_SEM_TENANT` (`barbearia` e as tabelas globais da §7). A única política extra aceita é a de leitura própria de `vinculo` (§8.1).

### 6.3 Papéis de banco

| Papel | Atributos | Uso |
| --- | --- | --- |
| `corteo_app` | `LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION`; só DML | API e E2E (`DATABASE_URL`), sempre pelo `ExecutorTransacional` |
| `corteo_admin` | `LOGIN NOSUPERUSER BYPASSRLS`; `CONNECT`, `CREATE` no banco; `USAGE`, `CREATE` em `public` | migrations e CLI (`DATABASE_ADMIN_URL`); nunca na API |
| superusuário `POSTGRES_*` | do contêiner | só Compose e `pnpm db:papeis` |

Os papéis são criados por `pnpm db:papeis`, não por migration. Ordem: `pnpm db:up` → `pnpm db:papeis` → `pnpm db:migrate`.

### 6.4 Regras para as tabelas de negócio (specs 0003 a 0009)

1. **FK não respeita a RLS** (a verificação da chave estrangeira ignora as políticas): entre tabelas de negócio, use **FK composta** `(tenant_id, id)`, com `UNIQUE (tenant_id, id)` na tabela referenciada, para impedir referência a linha de outra barbearia.
2. **Unicidade inclui `tenant_id`** (ex.: `UNIQUE (tenant_id, campo)`); uma unicidade global vazaria a existência de valores de outras barbearias.
3. **Views** com `security_invoker = true`, para que a RLS valha para quem consulta; view sem isso roda com o dono e ignora a política.
4. **A RLS não protege contra SQL injection:** a injeção roda com o tenant da transação e pode ler e alterar dados dele. Use sempre parâmetros; identificadores dinâmicos só por `sql.identifier` e nunca de entrada externa.
5. A RLS também não protege contra o papel administrativo (`BYPASSRLS`): jobs e CLI que o usem devem filtrar por `tenant_id` explicitamente.
6. Todo acesso da aplicação passa por `ExecutorTransacional` (`comBarbearia`, `comConta` ou `semBarbearia`); a transação define `app.tenant_id` e `app.conta_id` (a não usada, vazia), nada fica em sessão.

## 7. Tabelas de identidade (spec 0003, implementado)

Premissas não confirmadas até a aceitação dos ADRs 0021, 0022 e 0024. **Todas globais** (sem `tenant_id`, fora da RLS, ADR 0005); cada uma está em `TABELAS_SEM_TENANT` (`test/verificar-catalogo.ts`), com `REVOKE ALL … FROM PUBLIC` e privilégio mínimo a `corteo_app`; acesso por `ExecutorTransacional.semBarbearia` (exceção: a lista de acessos lê o nome em `conta` dentro de `comBarbearia`). Migrations `0003` a `0007`; reversão em `apps/api/drizzle/REVERSAO.md`.

| Tabela | Colunas principais | Privilégios de `corteo_app` | Observações |
| --- | --- | --- | --- |
| `conta` | `id`, `nome` (1 a 120), `email` (único, 3 a 254, `CHECK` de e-mail normalizado), `senha_hash` (PHC Argon2id), `criada_em` | `SELECT`, `INSERT`, `UPDATE (senha_hash)` | só a redefinição de senha altera `senha_hash` (spec 0004); `email` e `nome` nunca mudam; nunca apagada |
| `redefinicao_senha` | `id`, `conta_id` (FK, índice), `token_hash` (único, `CHECK` SHA-256 hexadecimal), `criada_em`, `expira_em` (criação + 1 h), `usado_em`, `invalidada_em`; índice único parcial em `conta_id` onde `usado_em` e `invalidada_em` são nulos | `SELECT`, `INSERT`, `UPDATE (usado_em, invalidada_em)` | global, sem RLS; só o hash do token; sem `DELETE` (premissa não confirmada, retenção A DEFINIR); migration `0007` (ADR 0024) |
| `consentimento` | `id`, `conta_id` (FK), `documento` (`termos` ou `privacidade`), `versao`, `aceito_em`; único por (`conta_id`, `documento`, `versao`) | `SELECT`, `INSERT` | um registro por documento no cadastro; texto e versão provisórios (`2026-12-22-provisorio`) |
| `sessao` | `id`, `conta_id` (FK), `agente` (rótulo grosso, 1 a 40), `criada_em`, `expira_em` (30 dias, absoluto), `encerrada_em` | `SELECT`, `INSERT`, `UPDATE (encerrada_em)` | sem IP nem origem; toda consulta filtra por `conta_id` |
| `sessao_refresh` | `hash` (PK, SHA-256 hexadecimal do token), `sessao_id` (FK), `emitido_em`, `usado_em` | `SELECT`, `INSERT`, `UPDATE (usado_em)` | sem coluna de família: a sessão é a família; rotação sob `SELECT … FOR UPDATE` da sessão |
| `limite_tentativa` | `chave` (PK, HMAC-SHA256 hexadecimal), `escopo`, `falhas`, `janela_inicio`, `bloqueado_ate` | `SELECT`, `INSERT`, `DELETE`, `UPDATE (falhas, janela_inicio, bloqueado_ate)` | `chave` e `escopo` nunca mudam; sem e-mail nem IP em claro |

Tempos vêm do `Relogio` injetado, nunca do `now()` do banco, para regra de negócio.

## 8. Vínculo e auditoria (spec 0005, implementado)

Premissas não confirmadas até a aceitação dos ADRs 0025 e 0026. Migration `0008`; reversão em `apps/api/drizzle/REVERSAO.md`. As duas tabelas têm `tenant_id` (FK `barbearia`), RLS habilitada e forçada e `REVOKE ALL … FROM PUBLIC`.

### 8.1 `vinculo`

| Item | Valor |
| --- | --- |
| Colunas | `id`, `tenant_id`, `conta_id` (FK `conta`), `papel` (`cliente`, `barbeiro`, `administrador`; `CHECK`), `ativo`, `criado_em`, `atualizado_em` |
| Unicidade e índices | únicos `(tenant_id, conta_id)` e `(tenant_id, id)`; índices em `conta_id` e em `tenant_id` |
| Privilégios de `corteo_app` | `SELECT`, `INSERT`, `UPDATE (papel, ativo, atualizado_em)`; sem `DELETE` |
| Políticas | `isolamento_por_barbearia` e `leitura_dos_proprios_vinculos` (`FOR SELECT`, `conta_id = app.conta_id`) |

`comConta(contaId)` serve só para ler os próprios vínculos (validar `X-Barbearia` e `GET /v1/vinculos`). Essas leituras fazem `JOIN` com `barbearia` para recusar ou omitir a inativa (exceção de leitura ao núcleo, ADR 0025).

### 8.2 `auditoria`

| Item | Valor |
| --- | --- |
| Colunas | `id`, `tenant_id`, `grupo`, `acao`, `ator_tipo` (`conta` ou `cli`), `ator_conta_id` (FK, nulo para `cli`), `alvo_tipo`, `alvo_id`, `detalhes` (`jsonb` nulo: só `papelAnterior`, `papelNovo`, desde a spec 0007 `contaId` e, desde a 0009, `campos`, só com nomes de campos), `ocorrida_em` |
| Restrições e índice | `CHECK ((ator_tipo = 'conta') = (ator_conta_id IS NOT NULL))`; índice `(tenant_id, ocorrida_em DESC, id)` |
| Privilégios de `corteo_app` | `SELECT`, `INSERT` |

Sem dado pessoal. Nada é apagado (retenção A DEFINIR).

## 9. Categorias e serviços (spec 0006, implementado)

Premissas não confirmadas até a aceitação dos ADRs 0027 e 0028. Migration `0009`; reversão em `apps/api/drizzle/REVERSAO.md`. As duas tabelas têm `tenant_id`, RLS habilitada e forçada com a política padrão (nenhuma extra), `REVOKE ALL … FROM PUBLIC`, único `(tenant_id, id)` e índice em `tenant_id`. Sem dado pessoal. Nada é apagado; o valor anterior não é guardado (a Fase 2 copia preço e duração ao agendar). Datas vêm do `Relogio`. O catálogo não é auditado.

| Item | `categoria_servico` | `servico` |
| --- | --- | --- |
| Colunas | `id`, `tenant_id`, `nome`, `ativa`, `criado_em`, `atualizado_em` | `id`, `tenant_id`, `categoria_id`, `nome`, `descricao` (nulo), `preco_centavos`, `duracao_minutos`, `tempo_adicional_minutos`, `intervalo_inicio_minutos` (padrão 15), `ativo`, `criado_em`, `atualizado_em` |
| Unicidade parcial | `(tenant_id, lower(nome)) WHERE ativa` | `(tenant_id, lower(nome)) WHERE ativo` |
| Referência | — | FK composta `(tenant_id, categoria_id)`, com índice |
| `CHECK` | nome não vazio | nome não vazio, preço ≥ 0, duração > 0, tempo adicional ≥ 0, intervalo de início > 0 |
| `UPDATE` de `corteo_app` | `nome`, `ativa`, `atualizado_em` | `categoria_id`, `nome`, `descricao`, `preco_centavos`, `duracao_minutos`, `tempo_adicional_minutos`, `intervalo_inicio_minutos`, `ativo`, `atualizado_em` |

A coluna `intervalo_inicio_minutos` e o seu grant vêm da migration `0016` (spec 0012, ADR 0034); linhas antigas ficam com 15.

`corteo_app` também tem `SELECT` e `INSERT`; nunca `DELETE`. Os tetos (nome 120, descrição 500, preço 10.000.000, minutos 1440) valem no domínio, não no banco.

**Concorrência:** desativar categoria trava a linha (`FOR NO KEY UPDATE`) e depois conta os serviços ativos; criar, reativar ou trocar de categoria trava a categoria com `FOR SHARE` e confere se está ativa. A ordem é serviço, depois categoria.

## 10. Profissionais (spec 0007, implementado)

Premissas não confirmadas até a aceitação do ADR 0029. Migration `0010`; reversão em `apps/api/drizzle/REVERSAO.md`. As duas tabelas têm `tenant_id`, RLS habilitada e forçada com a política padrão e `REVOKE ALL … FROM PUBLIC`. Datas vêm do `Relogio`.

| Item | `profissional` | `profissional_servico` |
| --- | --- | --- |
| Colunas | `id`, `tenant_id`, `nome_exibicao`, `ativo`, `conta_id` (nulo), `criado_em`, `atualizado_em` | `tenant_id`, `profissional_id`, `servico_id`, `criado_em` |
| Chaves e índices | único `(tenant_id, id)`; único parcial `(tenant_id, conta_id) WHERE conta_id IS NOT NULL`; índice em `tenant_id` | PK `(tenant_id, profissional_id, servico_id)`; índice `(tenant_id, servico_id)` |
| Referências | FK composta `(tenant_id, conta_id)` para `vinculo` | FK compostas para `profissional` e `servico` |
| `CHECK` | nome não vazio | — |
| Privilégios de `corteo_app` | `SELECT`, `INSERT`, `UPDATE (nome_exibicao, ativo, conta_id, atualizado_em)`; sem `DELETE` | `SELECT`, `INSERT`, `DELETE`; sem `UPDATE` |

O teto de 120 no nome e de 200 serviços vale no domínio, não no banco. Trocar os serviços insere e apaga só a diferença. O dado pessoal é o nome de exibição e a ligação à conta (`COMPLIANCE.md` §3.2).

**Concorrência:** quem altera trava o profissional e depois os serviços (`FOR SHARE`, em ordem de id) ou os vínculos. A unicidade da conta é do índice parcial.

## 11. Horários dos profissionais (spec 0008, implementado)

Premissas não confirmadas até a aceitação do ADR 0030. Migration `0011`; reversão em `apps/api/drizzle/REVERSAO.md`. As cinco tabelas têm `id`, `tenant_id`, `profissional_id` e `criado_em`, FK composta `(tenant_id, profissional_id)` para `profissional`, índice em `tenant_id`, RLS habilitada e forçada com a política padrão e `REVOKE ALL … FROM PUBLIC`. Horas são minutos locais (`integer`) e datas são `date`, sem fuso.

| Tabela | Colunas próprias | `CHECK`, unicidade e índice | Privilégios de `corteo_app` além de `SELECT`, `INSERT` e `DELETE` |
| --- | --- | --- | --- |
| `jornada_faixa`, `jornada_intervalo` | `dia_semana`, `inicio_minuto`, `fim_minuto` | dia 0 a 6; `0 <= inicio < fim <= 1440`; índice `(tenant_id, profissional_id, dia_semana)` | nenhum (sem `UPDATE`: o dia é apagado e inserido) |
| `folga` | `data`, `atualizado_em` | único `(tenant_id, profissional_id, data)` | `UPDATE (data, atualizado_em)` |
| `ausencia` | `tipo`, `data_inicio`, `data_fim`, `motivo`, `atualizado_em` | tipo `ferias` ou `ausencia`; início até o fim; motivo obrigatório em `ausencia`; índice `(tenant_id, profissional_id, data_fim)` | `UPDATE` das colunas editáveis |
| `bloqueio` | `data`, `inicio_minuto`, `fim_minuto`, `motivo`, `atualizado_em` | minutos como na jornada; índice `(tenant_id, profissional_id, data)` | `UPDATE` das colunas editáveis |

Não há restrição de exclusão: sobreposição, contenção e tetos valem no domínio, com o profissional travado. Exceção removida é apagada; nada expira e a jornada não é versionada. `motivo` é texto livre e pode conter dado pessoal (`COMPLIANCE.md` §3.2).

**Concorrência:** toda escrita trava o profissional (`FOR NO KEY UPDATE`) antes de ler e validar. A spec 0011 usa a mesma trava ao criar agendamentos (ADR 0030; §13).

## 12. Clientes (spec 0009, implementado)

Premissas não confirmadas até a aceitação do ADR 0031. Migrations `0012` (tabela) e `0013` (reconciliação); reversão em `apps/api/drizzle/REVERSAO.md`. **Dado pessoal.** Tabela `cliente` com `tenant_id`, RLS habilitada e forçada e `REVOKE ALL … FROM PUBLIC`.

| Item | Valor |
| --- | --- |
| Colunas | `id`, `tenant_id`, `conta_id` (nulo), `nome`, `telefone`, `email` (de contato), `cpf`, `data_nascimento` (`date`), `ativo`, `criado_em`, `atualizado_em`; telefone, e-mail, CPF e nascimento são anuláveis |
| Chaves e índices | único `(tenant_id, id)`; únicos parciais `(tenant_id, cpf)` e `(tenant_id, conta_id)` quando preenchidos (inativos contam); índice em `tenant_id` |
| Referências | FK composta `(tenant_id, conta_id)` para `vinculo` |
| `CHECK` | nome de 1 a 120 aparado; CPF com 11 dígitos; telefone em E.164; e-mail de 3 a 254 em minúsculas; nascimento a partir de 1900-01-01 (o limite "hoje" é do domínio) |
| Privilégios de `corteo_app` | `SELECT`, `INSERT`, `UPDATE (nome, telefone, email, cpf, data_nascimento, ativo, atualizado_em)`; sem `DELETE`; `conta_id` e `tenant_id` imutáveis |

**Reconciliação:** a `0013` cria o cadastro (ativo, só com o nome saneado da conta) de cada vínculo de papel cliente, ativo ou inativo, e audita com `ator_tipo` `cli`. A CLI `cliente:reconciliar` repete a mesma regra; nenhuma das duas duplica.

**Concorrência:** a edição trava o cliente (`FOR NO KEY UPDATE`) e grava só a diferença; CPF e conta são garantidos pelos índices parciais.

## 13. Agendamentos (spec 0011, implementado)

Premissas não confirmadas até a aceitação do ADR 0033. Migrations `0014` e `0015`; reversão em `apps/api/drizzle/REVERSAO.md`. Todas as tabelas têm `tenant_id`, RLS e FKs compostas `(tenant_id, …)`.

| Tabela | Conteúdo | Papel da aplicação |
| --- | --- | --- |
| `agendamento` | `cliente_id`, `profissional_id`, `inicio`, `fim` (`timestamptz`), `status`, `origem` (`administrador` ou `cliente`), `observacoes`, `motivo_cancelamento`, `criado_por_conta_id`, `chave_idempotencia`, `resumo_pedido`, `criado_em`, `atualizado_em` | `SELECT`, `INSERT`, `UPDATE` só de `status`, `motivo_cancelamento`, `atualizado_em`, `profissional_id`, `inicio`, `fim` e `observacoes` (os quatro últimos pela migration `0017`) |
| `agendamento_item` | serviço, posição e a cópia do momento: nome, preço em centavos, duração e tempo adicional | `SELECT`, `INSERT`, `DELETE` (`0017`; sem `UPDATE`) |
| `agendamento_historico_status` | situação anterior e nova, conta e papel do ator, instante | `SELECT`, `INSERT` |
| `evento_dominio` | `tipo`, `agregado_id`, `dados` (`jsonb`), `ocorrido_em` | `SELECT`, `INSERT` |

- **Sem sobreposição:** `agendamento_sem_sobreposicao` (`EXCLUDE USING gist` por barbearia, profissional e `tstzrange(inicio, fim, '[)')`), exceto `cancelado`. O Drizzle não a representa: um teste confere `pg_constraint`.
- **`CHECK`:** `inicio < fim`, seis situações, origem, observações até 300, motivo até 200 e só com `cancelado`, chave e resumo juntos, valores não negativos.
- **Idempotência:** único parcial `(tenant_id, criado_por_conta_id, chave_idempotencia)`; a chave fica enquanto o agendamento existir.
- **Concorrência:** travas na ordem agendamento, profissionais (por id), serviços e cliente (ADR 0033).
- **Evento:** `dados` tem só `agendamentoId`, `clienteId`, `profissionalId`, `inicio`, `fim`, `atorContaId` e `atorPapel`. O controle de consumo chega na spec 0020. `AgendamentoAlterado` (spec 0014) acrescenta `anterior` (`profissionalId`, `inicio`, `fim`), `mudouHorario` (o início mudou) e `mudouProfissional`.
- **Edição (spec 0014):** trava o agendamento, os profissionais atual e novo (por id) e os serviços novos; o item removido é apagado e o novo entra com posição após a maior. Nada vai para o histórico, que é só de situação.
- **Horários disponíveis (spec 0012):** sem tabela nem índice novos. `ocupacoes` lê por lista de profissionais, com `inicio` limitado dos dois lados, sobre `agendamento_profissional_idx`. Medido com PostgreSQL real, 20 profissionais e passo de 1 minuto: 21 a 23 ms e 13 consultas; o plano de `ocupacoes` depende das estatísticas da tabela (conferido com `analyze`).

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Tabelas `conta`, `consentimento`, `sessao`, `sessao_refresh` e `limite_tentativa`: globais, sem RLS, grants por coluna; `sessao` com rótulo do agente e sem origem; refresh só como SHA-256 | premissa não confirmada (ADRs 0021 e 0022) | spec 0003 | identidade | Bruno Lucildo |
| `redefinicao_senha` global, sem `DELETE` para `corteo_app` e `UPDATE (senha_hash)` em `conta` | premissa não confirmada (ADR 0024) | spec 0004 | recuperação de senha | Bruno Lucildo |
| `vinculo` com política extra de leitura por conta, `auditoria` só de inserção e leitura | premissa não confirmada (ADRs 0025 e 0026) | spec 0005 | autorização e LGPD | Bruno Lucildo |
| `categoria_servico` e `servico`: nome único entre ativos, FK composta, sem `DELETE` | premissa não confirmada (ADRs 0027 e 0028) | spec 0006 | catálogo e agenda | Bruno Lucildo |
| `profissional` e `profissional_servico`: conta ligada ao vínculo por FK composta, única por barbearia; só a ligação com serviço é apagável | premissa não confirmada (ADR 0029) | spec 0007 | agenda e LGPD | Bruno Lucildo |
| Horários: minutos locais e datas sem fuso, cinco tabelas com FK composta, sem restrição de exclusão nem versionamento | premissa não confirmada (ADR 0030) | spec 0008 | agenda e LGPD | Bruno Lucildo |
| Clientes: conta opcional ligada ao vínculo, CPF único por barbearia, sem `DELETE`, reconciliação por migration e CLI | premissa não confirmada (ADR 0031) | spec 0009 | agenda e LGPD | Bruno Lucildo |
| Retenção de `redefinicao_senha`, `sessao`, `sessao_refresh`, `limite_tentativa` e `consentimento` | A DEFINIR | spec 0003 | LGPD e jobs | Bruno Lucildo |
| PostgreSQL | decidido (confirmado) | confirmação 2026-12-22 | todo o projeto | — |
| Drizzle | decidido | R3, 2026-12-22 | acesso a dados | — |
| Banco único com `tenant_id` e RLS | sugestão aprovada | R4, 2026-12-22 | segurança | — |
| Conta global com vínculo | sugestão aprovada | R4, 2026-12-22 | identidade | — |
| Dados pessoais coletados: nome, e-mail, telefone, CPF, data de nascimento | decidido | R5C, 2026-12-22 | PII | — |
| Anonimização no pedido de exclusão | sugestão aprovada | R5C, 2026-12-22 | exclusão | — |
| Lista de entidades candidatas | premissa derivada dos requisitos | contexto inicial | specs | — |
| Finalidade e base legal por dado | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Retenção | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Dinheiro: inteiro em centavos, BRL | decidido | quiz da Fase 1, 2026-12-22 | financeiro | — |
| Arredondamento do dinheiro | A DEFINIR | R2 | financeiro | Bruno Lucildo |
| Índices e volumes | A DEFINIR | — | desempenho | Bruno Lucildo |
| Backup | A DEFINIR | contexto §7 | continuidade | Bruno Lucildo |
| Tabela `barbearia` fora da RLS, código de 8 caracteres sem ambíguos, só `SELECT` para a aplicação | premissa não confirmada (ADR 0020) | spec 0002 | núcleo | Bruno Lucildo |
| Configuração `app.tenant_id`, papéis `corteo_app` e `corteo_admin`, função `habilitar_isolamento_por_barbearia` | premissa não confirmada (ADR 0020) | spec 0002 | RLS e migrations | Bruno Lucildo |
| Hospedagem permite papel com `BYPASSRLS` | A DEFINIR (pendência não bloqueante do ADR 0020) | spec 0002 | operação | Bruno Lucildo |
| Agendamento com restrição de exclusão, itens copiados, histórico, idempotência e `evento_dominio` | premissa não confirmada (ADR 0033) | spec 0011 | specs 0012 a 0020 | Bruno Lucildo |
