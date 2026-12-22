# 0002 — Barbearias e isolamento por tenant

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** barbearias-isolamento
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0001; ADRs 0004, 0005, 0007; `.docs/ARCHITECTURE.md` §6, `DATA.md`, `SECURITY.md` §5, `TESTING.md`

## 1. Escopo

### Dentro do escopo

- Entidade **barbearia** (tenant): nome, código de entrada único, fuso horário, estado ativa ou inativa.
- Convenção de `tenant_id` em toda tabela de negócio e recurso reutilizável para habilitar a RLS numa tabela.
- Papel de banco da aplicação **sem** privilégio de contornar a RLS.
- Mecanismo que leva a barbearia da requisição até o banco (escopo da transação).
- Comando (CLI) executado pelo responsável para criar uma barbearia.
- Teste de integração obrigatório de isolamento entre barbearias.

### Fora do escopo

- Contas, login e sessões → 0003.
- Vínculo conta–barbearia, papéis, cabeçalho de barbearia nas rotas e criação do primeiro administrador → 0005.
- Tela de superadmin para criar barbearias → backlog (decidido: só CLI).
- Identidade visual da barbearia (logo e cores) → backlog.
- Tabelas de negócio (serviços, profissionais, clientes) → 0006, 0007, 0009.

## 2. Contexto

O isolamento entre barbearias é a decisão de maior risco do projeto (ADR 0004): banco único, `tenant_id` em toda tabela de negócio, filtro na aplicação e RLS no PostgreSQL. Esta spec é **habilitadora**: as specs 0003 a 0009 dependem dela. Sem ela, cada módulo reinventaria o isolamento. A barbearia pertence ao **núcleo** (`DATA.md` §2), não a um dos 9 módulos de negócio.

Decisões compartilhadas: o tenant é identificado por cabeçalho em cada requisição e validado contra os vínculos da conta (implementado em 0005); a barbearia é criada manualmente pelo responsável por CLI, sem tela.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Responsável pelo projeto (cria barbearias); indiretamente todos os papéis |
| Decisão ou ação que muda | Uma barbearia passa a existir como unidade isolada de dados |
| Resultado esperado | Nenhuma consulta de uma barbearia enxerga dados de outra, provado por teste |
| Métrica de sucesso | O teste de isolamento passa e falha se a RLS for removida |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Existe a entidade barbearia com nome, código de entrada único, fuso horário (IANA) e estado | Must | Given uma barbearia criada, When consulta pelo código, Then retorna nome e fuso; Given dois cadastros com o mesmo código, Then o segundo é recusado |
| R2 | O código de entrada é gerado de forma não previsível, com comprimento fixo (8 caracteres, ver premissas), caixa fixa e sem caracteres ambíguos (0/O, 1/I/L) | Must | Given a criação, When gera o código, Then é único, em caixa fixa e sem caracteres ambíguos |
| R3 | Toda tabela de negócio futura recebe `tenant_id` obrigatório e RLS por um recurso padronizado de migration | Must | Given uma tabela de teste criada com o recurso, When uma sessão de banco de outra barbearia consulta, Then não vê nenhuma linha |
| R4 | A aplicação acessa o banco com um papel sem permissão de contornar a RLS | Must | Given a conexão da aplicação, When tenta desativar a RLS ou ler sem tenant definido, Then não consegue ler dados de nenhuma barbearia |
| R5 | A barbearia da requisição é propagada ao banco dentro do escopo da transação e não vaza entre requisições concorrentes | Must | Given duas requisições simultâneas de barbearias diferentes, When executam, Then cada uma vê apenas os seus dados |
| R6 | Um comando de CLI cria uma barbearia a partir de nome, fuso e (opcional) código; imprime o código gerado | Must | Given o comando, When executa com dados válidos, Then cria a barbearia; Given fuso inválido, Then recusa com mensagem clara |
| R7 | Existe teste de integração de isolamento, com PostgreSQL real, executado na suíte | Must | Given dois tenants com dados, When o teste roda, Then prova leitura, escrita e atualização cruzadas bloqueadas |
| R8 | Consulta de barbearia ativa por código (sem tenant) existe como contrato interno para a entrada de clientes (0005) | Should | Given um código válido e ativo, When consulta, Then retorna id e nome; Given inativo ou inexistente, Then retorna "não encontrada" sem distinguir os dois |

## 5. Fluxos e estados

- **Caminho feliz:** o responsável roda o comando, a barbearia nasce ativa e o código é impresso.
- **Vazio:** sem barbearias, consultas por código retornam "não encontrada".
- **Carregando:** não se aplica (sem tela).
- **Erro:** dados inválidos, código duplicado ou banco indisponível → comando falha com mensagem e código de saída diferente de zero.
- **Sucesso parcial:** não se aplica; a criação é uma única transação.
- **Cancelamento/retry:** repetir o comando com o mesmo código falha por duplicidade, sem efeito colateral.

## 6. Acceptance Criteria

- [ ] Given duas barbearias com linhas em uma tabela de negócio de teste, When uma requisição da barbearia A lê, Then não recebe linhas da B.
- [ ] Given a barbearia A, When tenta inserir uma linha com `tenant_id` da B, Then o banco recusa.
- [ ] Given o papel da aplicação, When tenta ler sem barbearia definida, Then recebe zero linhas ou erro.
- [ ] Given o comando de criação, When roda duas vezes com o mesmo código, Then a segunda falha sem alterar dados.
- [ ] Given o teste de isolamento, When a RLS é removida da tabela de teste, Then o teste falha.

## 7. O que fazer

1. Modelar a barbearia e a migration correspondente.
2. Criar o recurso de migration que adiciona `tenant_id` e habilita a RLS numa tabela; documentar o uso para as specs seguintes.
3. Criar os dois papéis de banco (aplicação, sem `BYPASSRLS`; administrativo, para migrations e jobs) e a propagação da barbearia por configuração local à transação (`set_config` com escopo de transação), lida pelas políticas RLS; registrar em ADR.
4. Criar a CLI de criação de barbearia.
5. Escrever o teste de integração de isolamento.
6. Atualizar `DATA.md` e `ARCHITECTURE.md` com a decisão de propagação.

## 8. O que não fazer

- Não criar tela, rota pública nem rota de administração para criar barbearias.
- Não conceder ao papel da aplicação `BYPASSRLS` nem usar superusuário na aplicação.
- Não confiar apenas no filtro da aplicação: a RLS é obrigatória.
- Não logar o código de entrada junto de dados pessoais.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0001: banco, migrations, suíte de integração e CI | Executar depois da 0001 |
| Risco | Vazamento de tenant entre requisições por contexto compartilhado em pool de conexões | Propagação restrita à transação e teste de concorrência (R5) |
| Risco | Rotinas internas (migrations, jobs) que precisam enxergar todos os tenants | Usar o papel administrativo decidido; nenhum caminho da API o usa |

## 10. Resultado

- **Comando/verificação:** suíte de integração com PostgreSQL real, incluindo o teste de isolamento; execução da CLI.
- **Evidência esperada:** teste verde; teste falhando quando a RLS é removida.
- **Comportamento observável:** a CLI cria uma barbearia e imprime o código; consultas cruzadas entre barbearias retornam vazio.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): a barbearia é definida por configuração local à transação e lida pela RLS; dois papéis de banco (aplicação sem `BYPASSRLS`; administrativo para migrations e jobs). O ADR é produzido no plano | segurança de todo o sistema | — | Bruno Lucildo |
| Decidido (2026-12-22): código de entrada com 8 caracteres alfanuméricos sem ambíguos | digitação no app | — | Bruno Lucildo |
| Decidido (2026-12-22): a barbearia inativa não aceita novos vínculos nem requisições | estado da barbearia | — | Bruno Lucildo |
| Premissa: tabela da barbearia fica fora da RLS, acessada apenas por contratos internos | modelo de dados | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | R2 sem termo vago ("curto o bastante"); barbearia situada no núcleo | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
