# Plano — Barbearias e isolamento por tenant

- **Status:** rascunho
- **Slug:** barbearias-isolamento
- **Spec:** `.specs/0002-barbearias-isolamento.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0002-barbearias-isolamento
- **Depende de (planos):** 0001-plataforma-esqueleto-plan
- **Bloqueios herdados da spec:** nenhum bloqueante; propagação do tenant já decidida (2026-12-22). Herda do 0001 os comandos de gate "A DEFINIR".

## Contexto
O isolamento entre barbearias é a decisão de maior risco (ADR 0004): `tenant_id` em toda tabela de negócio, filtro na aplicação e RLS. Esta spec é habilitadora das 0003 a 0009. A barbearia pertence ao núcleo, não a um dos 9 módulos.

## Objetivo
Entidade barbearia, recurso padronizado de migration que adiciona `tenant_id` + RLS, dois papéis de banco, propagação do tenant por transação, CLI de criação e teste de integração que prova o isolamento (e falha se a RLS for removida).

## Não-objetivos
Contas e login (0003); vínculo, papéis, cabeçalho `X-Barbearia` e primeiro administrador (0005); tela de superadmin; identidade visual; tabelas de negócio (0006, 0007, 0009).

## Usuários e permissões
Responsável pelo projeto roda a CLI com o papel administrativo. A API usa apenas o papel de aplicação (sem `BYPASSRLS`). Nenhuma rota HTTP cria ou lista barbearias. A consulta por código (R8) é contrato interno, sem rota pública.

## Fluxos e estados
- Feliz: CLI com nome e fuso (código opcional) → barbearia ativa → código impresso.
- Vazio: consulta por código sem barbearia → "não encontrada". Carregando: não se aplica.
- Erro: fuso inválido, código duplicado, banco indisponível → mensagem e saída ≠ 0. Retry com mesmo código falha por duplicidade sem efeito colateral.
- Transação sem tenant definido → zero linhas (política falha fechada).

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Existe a entidade barbearia com nome, código de entrada único, fuso horário (IANA) e estado | Must | Given uma barbearia criada, When consulta pelo código, Then retorna nome e fuso; Given dois cadastros com o mesmo código, Then o segundo é recusado |
| R2 | O código de entrada é gerado de forma não previsível, com comprimento fixo (8 caracteres, ver premissas), caixa fixa e sem caracteres ambíguos (0/O, 1/I/L) | Must | Given a criação, When gera o código, Then é único, em caixa fixa e sem caracteres ambíguos |
| R3 | Toda tabela de negócio futura recebe `tenant_id` obrigatório e RLS por um recurso padronizado de migration | Must | Given uma tabela de teste criada com o recurso, When uma sessão de banco de outra barbearia consulta, Then não vê nenhuma linha |
| R4 | A aplicação acessa o banco com um papel sem permissão de contornar a RLS | Must | Given a conexão da aplicação, When tenta desativar a RLS ou ler sem tenant definido, Then não consegue ler dados de nenhuma barbearia |
| R5 | A barbearia da requisição é propagada ao banco dentro do escopo da transação e não vaza entre requisições concorrentes | Must | Given duas requisições simultâneas de barbearias diferentes, When executam, Then cada uma vê apenas os seus dados |
| R6 | Um comando de CLI cria uma barbearia a partir de nome, fuso e (opcional) código; imprime o código gerado | Must | Given o comando, When executa com dados válidos, Then cria a barbearia; Given fuso inválido, Then recusa com mensagem clara |
| R7 | Existe teste de integração de isolamento, com PostgreSQL real, executado na suíte | Must | Given dois tenants com dados, When o teste roda, Then prova leitura, escrita e atualização cruzadas bloqueadas |
| R8 | Consulta de barbearia ativa por código (sem tenant) existe como contrato interno para a entrada de clientes (0005) | Should | Given um código válido e ativo, When consulta, Then retorna id e nome; Given inativo ou inexistente, Then retorna "não encontrada" sem distinguir os dois |

## Contratos de dados
- `barbearia` (núcleo, **fora da RLS**, premissa da spec): `id` (uuid), `nome`, `codigo_entrada` (8 caracteres, único), `fuso_horario` (IANA, validado), `ativa`, `criada_em`/`atualizada_em` (UTC). Dado de negócio da barbearia, sem PII de pessoas.
- Convenção: `tenant_id uuid not null references barbearia(id)` + política RLS `tenant_id = current_setting('app.tenant_id', true)::uuid` + `FORCE ROW LEVEL SECURITY`; nome da configuração é premissa registrada no ADR.
- Papéis de banco: `corteo_app` (sem `BYPASSRLS`, só DML nas tabelas) e `corteo_admin` (migrations, jobs, CLI). Nomes são premissa reversível.
- Alfabeto do código (sem 0/O/1/I/L, caixa alta) em constante de domínio; geração por fonte criptográfica.
- Retenção: barbearia não é apagada (só `ativa=false`).

## Integrações
PostgreSQL apenas. Propagação: `set_config('app.tenant_id', $1, true)` (escopo da transação) no início de cada transação da aplicação; sem tenant, a política devolve zero linhas. Falha de banco: CLI sai ≠ 0; API segue o erro padrão da 0001. Sem retry automático.

## Decisões e premissas
- Decisão (2026-12-22): configuração local à transação; dois papéis de banco; ADR produzido aqui (ARCHITECTURE §6 e DATA §1 já descrevem a decisão; falta o ADR). Código de 8 caracteres sem ambíguos; barbearia inativa não aceita novos vínculos nem requisições.
- Premissa: tabela `barbearia` fora da RLS, acessada só por contratos internos (a RLS vale para dados de negócio).
- Premissa: a lista de fusos válidos vem da base IANA do runtime (`Intl.supportedValuesOf('timeZone')` ou equivalente), sem dependência nova.
- Premissa: uma "unidade de trabalho transacional" única (`ExecutorTransacional`, em `apps/api/src/nucleo/`) é o único caminho de acesso do papel de aplicação; consultas fora dele não existem.
- ADR a escrever: propagação do tenant e papéis de banco (cita ADR 0004). Atualizar `DATA.md` e `ARCHITECTURE.md` (A DEFINIR resolvido) e as consequências do ADR 0004.

## Abordagem
1. Migration (papel administrativo): criar papéis `corteo_app`/`corteo_admin`, tabela `barbearia` e privilégios mínimos.
2. Criar o recurso de migration `habilitarIsolamentoPorBarbearia(tabela)` (SQL à mão: coluna, índice em `tenant_id`, `ENABLE`/`FORCE RLS`, política) e documentá-lo.
3. Implementar `ExecutorTransacional` (abre transação, `set_config` local, executa), com conexões do papel de aplicação.
4. Implementar domínio da barbearia (código, fuso, estado) com TDD e o contrato interno de consulta por código.
5. Criar a CLI `criar-barbearia` (papel administrativo) com validação de fuso e código.
6. Escrever o teste de isolamento com tabela de teste, incluindo concorrência e "RLS removida ⇒ teste falha".
7. Atualizar `DATA.md`, `ARCHITECTURE.md`, `TESTING.md` e registrar o ADR.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: papéis + tabela `barbearia` + recurso de RLS aplicado a uma tabela de teste + executor transacional + leitura cruzada bloqueada | R3, R4, R5 (parcial) | Integração (PostgreSQL real): A não lê linhas de B; sem tenant → zero linhas | pendente |
| 2 | Escrita e atualização cruzadas bloqueadas, `INSERT` com `tenant_id` alheio recusado, tentativa de desativar RLS | R4, R7 | Integração: insert/update/delete cruzados falham; `ALTER TABLE ... DISABLE RLS` negado ao papel de aplicação | pendente |
| 3 | Concorrência: duas requisições simultâneas não vazam tenant no pool | R5, R7 | Integração: N transações paralelas intercaladas de A e B, cada uma vê só o seu; verificação de que a configuração não persiste após o commit | pendente |
| 4 | Domínio da barbearia: código (8, sem ambíguos, caixa fixa), fuso IANA, estado | R1, R2 | Unitário (TDD): alfabeto, comprimento, unicidade por sorteio, fuso inválido | pendente |
| 5 | Persistência e consulta por código (contrato interno) | R1, R8 | Integração: duplicado recusado; ativo retorna id e nome; inativo e inexistente indistinguíveis | pendente |
| 6 | CLI `criar-barbearia` | R6 | Integração/processo: dados válidos cria e imprime código; fuso inválido sai ≠ 0; repetir com mesmo código falha sem alterar dados | pendente |
| 7 | Prova de sensibilidade do teste e documentação/ADR | R7 | Execução do teste com RLS removida da tabela de teste deve falhar (registrar evidência) | pendente |

> E2E Playwright não se aplica (sem HTTP nem tela); a cobertura é de integração com PostgreSQL real. O E2E HTTP do isolamento vem na 0005.

## Arquivos previstos
- `apps/api/drizzle/*` — migrations (papéis, `barbearia`, função/SQL do recurso de RLS)
- `apps/api/src/nucleo/{barbearia,executor-transacional,rls}/` — núcleo (fora dos 9 módulos)
- `apps/api/src/cli/criar-barbearia.ts` — CLI
- `apps/api/test/isolamento/*.int-spec.ts` — testes de integração
- `.docs/DATA.md`, `.docs/ARCHITECTURE.md`, `.docs/TESTING.md`, `.adrs/NNNN-propagacao-do-tenant-e-papeis-de-banco.md`

## Testes
- Unitário: código de entrada, fuso, regras de estado.
- Integração (PostgreSQL real em contêiner, sem simular RLS): isolamento de leitura, escrita, atualização, concorrência; CLI; consulta por código.
- E2E: nenhum nesta spec (justificado acima).
- Manual: rodar a CLI duas vezes com o mesmo código; conferir a saída e o código de saída.

## Riscos e rollback
- Risco: vazamento por configuração em conexão do pool → escopo `local` e teste de concorrência. Risco: rotinas administrativas → papel administrativo só em CLI/migrations/jobs, nunca na API.
- Risco: papéis de banco no ambiente de demonstração e no CI (criação de papéis exige privilégio) → script de provisionamento no Compose; pendência herdada de "como migrations são aplicadas".
- Reverter: migration com `down` que remove tabela e política; papéis removidos manualmente; nenhum dado de negócio existe ainda.

## Critério de pronto
- [ ] Critérios de aceite R1–R8 e os 5 da spec verificados; evidência de que o teste falha sem RLS.
- [ ] Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001) passando; suíte de integração rodada.
- [ ] `DATA.md`, `ARCHITECTURE.md`, `TESTING.md` atualizados; uso do recurso de RLS documentado para as specs seguintes.
- [ ] ADR de propagação do tenant escrito (proposto; aceito pelo responsável).
- [ ] Nenhum dado pessoal em logs; código de entrada não logado com PII.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e concessão de "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Comandos de gate de QA.md ainda A DEFINIR até a 0001 | execução dos gates | Sim até a 0001 concluir | Bruno Lucildo |
| Nomes dos papéis de banco e da configuração (`app.tenant_id`) | migrations | Não (premissa reversível) | Bruno Lucildo |
| Como migrations e provisionamento de papéis rodam no CI e na demonstração | operação | Não | Bruno Lucildo |
