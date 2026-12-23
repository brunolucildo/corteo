# Plano — Cadastro de serviços e categorias

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** servicos-cadastro
- **Spec:** `.specs/0006-servicos-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0006-servicos-cadastro
- **Depende de (planos):** 0005-identidade-vinculos-papeis-plan
- **Bloqueios herdados da spec:** nenhum bloqueante; granularidade mínima de horário (Fase 2) fica em aberto, não bloqueante.

## Contexto
Primeira spec de negócio: o módulo `servicos` é a referência de estrutura para os demais (`ARCHITECTURE.md` §5.3). O serviço é item vendável com preço fixo; duração e tempo adicional definem o tempo ocupado na agenda (Fase 2).

## Objetivo
Administrador mantém categorias e serviços na web; qualquer vínculo ativo consulta os serviços ativos; a convenção de paginação, filtros e ordenação nasce aqui e é documentada em `API.md`.

## Não-objetivos
Profissionais por serviço (0007); percentual de comissão por serviço e serviços em planos (Fase 3); congelamento de preço no agendamento (Fase 2); fotos; exclusão física.

## Usuários e permissões
Administrador: cria, edita, ativa, desativa. Cliente e barbeiro (vínculo ativo): só consultam ativos. Sem vínculo: 403. Tudo com `X-Barbearia`, `tenant_id` e RLS.

## Fluxos e estados
- Feliz: criar categoria → criar serviço → listar → editar → desativar.
- Vazio: "Nenhum serviço cadastrado" com ação; "Crie uma categoria primeiro". Carregando: esqueleto e botões bloqueados.
- Erro: validação por campo, nome duplicado, categoria com serviços ativos, falha de rede com repetir. Cancelamento: descarta alterações com aviso.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O administrador cria e edita serviços com nome, descrição, categoria, preço em centavos de real, duração em minutos e tempo adicional em minutos | Must | Given dados válidos, When salva, Then o serviço aparece na listagem; Given preço negativo ou duração menor ou igual a zero, Then é recusado |
| R2 | O nome do serviço é único por barbearia entre os serviços ativos | Must | Given um nome já usado entre ativos, When salva, Then é recusado |
| R3 | O administrador cria, edita, ativa e desativa categorias; um serviço pertence a uma categoria | Must | Given uma categoria com serviços ativos, When tenta desativá-la, Then a desativação é recusada com mensagem indicando que há serviços ativos (decidido) |
| R4 | Serviços e categorias não são excluídos; apenas desativados, preservando o histórico | Must | Given um serviço, When desativa, Then deixa de aparecer na consulta de ativos e continua legível por identificador |
| R5 | A listagem tem busca por nome e filtros por categoria e estado, com paginação por página e tamanho (padrão 20, máximo 100), convenção que esta spec documenta em `API.md` | Must | Given 30 serviços, When filtra por categoria e busca, Then recebe o recorte paginado |
| R6 | Qualquer vínculo ativo consulta os serviços ativos; só o administrador altera | Must | Given um cliente, When chama a consulta, Then recebe os ativos; When tenta criar, Then 403 |
| R7 | Os dados de cada barbearia são isolados por `tenant_id` e RLS | Must | Given serviços em A e B, When A lista, Then não vê os de B (teste de isolamento do módulo) |
| R8 | Telas web de listagem, criação e edição, com estados vazio, carregando e erro | Should | Given nenhuma categoria, When abre o cadastro de serviço, Then é orientado a criar uma categoria |
| R9 | A consulta de um serviço devolve preço, duração e tempo adicional vigentes e a data da última alteração, para a Fase 2 copiá-los ao agendamento | Must | Given um serviço com preço alterado, When consulta por identificador, Then recebe o preço atual e a data da alteração |

## Contratos de dados
- `categoria_servico`: `id`, `tenant_id`, `nome`, `ativa`, timestamps. Nome único por barbearia entre ativas (índice parcial) — premissa, a spec só exige unicidade para serviço.
- `servico`: `id`, `tenant_id`, `categoria_id` (obrigatória), `nome`, `descricao`, `preco_centavos` (inteiro ≥ 0), `duracao_minutos` (> 0), `tempo_adicional_minutos` (≥ 0), `ativo`, `criado_em`, `atualizado_em` (UTC; é a "data da última alteração", R9). Índice único parcial `(tenant_id, lower(nome)) where ativo`.
- Sem PII. Histórico: nenhuma exclusão; o valor anterior não é guardado (a Fase 2 copia ao agendar). Retenção: indefinida.
- Convenção de lista (em `API.md`): `?pagina=1&tamanho=20` (máx. 100), resposta `{ itens, pagina, tamanho, total }`, ordenação `?ordenar=campo` e `-campo` com campos permitidos por rota, padrão por nome. Nomes finais são premissa; as 0007 e 0009 reutilizam.

## Integrações
> **Substituído** pela Reconciliação: não há contrato público nem eventos nesta spec; `modules/servicos/index.ts` exporta só `ServicosModule`.

Nenhuma externa. Contrato público do módulo (consulta de serviço ativo por id e listagem de ativos) para a 0007 e a Fase 2, sem expor camadas internas.

## Decisões e premissas
- Decisão (2026-12-22): dinheiro em inteiro de centavos BRL; duração e tempo adicional em minutos inteiros; nome único só entre ativos; categoria obrigatória; desativar categoria com serviços ativos é recusado; paginação página/tamanho (20/100); filtros e ordenação definidos aqui.
- Premissa: R9 (valores vigentes + data) como reescrito no refine (confirmar com o responsável se basta, spec marca "confirmar").
- Premissa: ordenação padrão por nome ascendente; `total` exato (volumes pequenos). Reversível.
- ADR a escrever: dinheiro em centavos e convenção de lista (paginação/filtro/ordenação) — a spec §9 exige registro do dinheiro. Atualizar `API.md` §3 e `DATA.md` §5 (arredondamento segue A DEFINIR, Fase 3).

## Abordagem
> **Substituído em parte** pela Reconciliação: a convenção de lista fica em `apps/api/src/shared/` (não em `compartilhado/`).

1. Migrations de `categoria_servico` e `servico` com o recurso de RLS da 0002 e índices parciais.
2. Domínio com TDD: validações de preço, duração, nome e estado; regra de categoria com serviços ativos.
3. Repositórios (interface em `domain`, implementação Drizzle em `infrastructure`) executando via `ExecutorTransacional`.
4. Casos de uso (um por fluxo) e controllers `/v1/servicos` e `/v1/categorias-servico` com guarda de papel (administrador altera; vínculo ativo consulta).
5. Convenção de paginação reutilizável (DTO/utilitário em `compartilhado/`), documentada em `API.md`.
6. Telas web com cliente gerado.
7. Testes de integração (incluindo isolamento) e E2E.

## Reconciliação com o Advisor (2026-12-22)
Sem pendência bloqueante. **Prevalece** sobre as demais seções (inclusive caminhos e "down" de migration).

### Premissas não confirmadas (citar no PR)
P1 não administrador recebe 404 para serviço inativo por id. P2 serviço ativo exige categoria ativa, inclusive ao reativar. P3 nome de categoria único entre ativas, sem diferenciar maiúsculas. P4 preço zero aceito. P5 tetos no domínio: nome 120, descrição 500, preço 10.000.000 centavos, duração e adicional 1.440. P6 edição concorrente: vale a última gravação; PATCH só dos campos enviados. P7 busca ignora maiúsculas, não acentos. P8 catálogo não é auditado (não-objetivo). P9 R9 atendido com valores vigentes e `atualizadoEm`. Sem contrato público nem eventos nesta spec: `modules/servicos/index.ts` exporta só `ServicosModule`.

### Código real
- Paginação já existe em `apps/api/src/shared/paginacao.ts`; novo `shared/listagem.ts` acrescenta busca, estado e ordenação.
- Testes ao lado do código (`*.spec.ts`, `*.app.spec.ts`, `*.integration.spec.ts`); E2E em `e2e/api/servicos.spec.ts` e `e2e/web/servicos.spec.ts`; web em `app/(area)/area/` e `componentes/`. Reversão manual em `apps/api/drizzle/REVERSAO.md`. Cliente à mão: `packages/cliente-api/src/index.ts`.
- Mover (sem mudar comportamento): `identidade-acesso/infrastructure/erro-postgres.ts` → `src/infrastructure/`; `objeto` e `texto` de `presentation/requisicao.ts` → `src/shared/corpo-requisicao.ts`. Registrar `ServicosModule` em `app.module.ts`.
- Teste do parser de dinheiro: `vitest` (já usado na API) como devDependency da web, com script `test`.

### Modelo e migration 0009
- `categoria_servico(id, tenant_id, nome, ativa, criado_em, atualizado_em)`; `servico(id, tenant_id, categoria_id, nome, descricao null, preco_centavos, duracao_minutos, tempo_adicional_minutos, ativo, criado_em, atualizado_em)`. `colunaTenantId()`, `indicePorTenant()`, datas do `Relogio` sem default.
- Únicos `(tenant_id, id)` nas duas; parciais `servico_nome_ativo_unique` `(tenant_id, lower(nome)) WHERE ativo` e `categoria_servico_nome_ativa_unique` `WHERE ativa`; FK composta `(tenant_id, categoria_id)` e índice. CHECK: preço >= 0, duração > 0, adicional >= 0, nome não vazio.
- Gerar com `drizzle-kit generate` e completar o SQL como na 0008; `when` do journal **maior que 1797994253271**. Por tabela: `REVOKE ALL FROM PUBLIC`, `habilitar_isolamento_por_barbearia`, `REVOKE UPDATE, DELETE` e `GRANT UPDATE` só nas colunas editáveis (serviço: categoria_id, nome, descricao, preco_centavos, duracao_minutos, tempo_adicional_minutos, ativo, atualizado_em; categoria: nome, ativa, atualizado_em). Nenhuma política extra. REVERSAO: `servico` antes de `categoria_servico`.

### Domínio, concorrência, erros
- Casos de uso um por fluxo; visibilidade por papel na `application` (recebe `vinculo.papel`); `presentation` não importa `domain`. Nome: NFC, trim, espaços colapsados, sem controles; descrição aceita quebra de linha, vazia vira null; recusar NUL também em `busca`. Números só inteiros do JSON; devolver todos os erros de campo. PATCH sem mudança: 200 sem mexer em `atualizado_em`.
- Desativar categoria: `FOR NO KEY UPDATE` na categoria, depois contar serviços ativos. Criar/reativar/trocar categoria: `FOR SHARE` na categoria e conferir `ativa`. Alterar serviço: trava serviço, depois categoria. Serviço inativo pode manter categoria inativa; categoria nova precisa ser ativa. `23505` traduzido com `violaRestricaoUnica` **fora** do `comBarbearia`. Filtro explícito por `tenant_id` além da RLS.
- 400 por campo: inválido, ou `categoriaId` malformado/inexistente/alheia/inativa ao criar ou trocar (mesma mensagem). 404 único: id malformado, inexistente, alheio ou inativo para não administrador. 409 (`ConflitoDeCampoException`): nome (`nome`), categoria com serviços ativos (`ativa`), reativar com categoria inativa (`categoriaId`).

### API e listagem
- `GET/POST /v1/servicos`, `GET/PATCH /v1/servicos/{id}`, idem `/v1/categorias-servico`; sem DELETE. Leitura: três papéis; escrita: administrador. Uma marcação por método; `no-store`; 201 nasce ativo.
- DTO serviço: `id, nome, descricao, categoria {id,nome}, precoCentavos, duracaoMinutos, tempoAdicionalMinutos, ativo, criadoEm, atualizadoEm`; categoria: `id, nome, ativa, criadoEm, atualizadoEm`. Entrada `categoriaId`; no PATCH `null` só em `descricao`; corpo sem campo é 400.
- Lista: `?pagina&tamanho&busca&estado=ativos|inativos|todos&ordenar=campo|-campo` (+`categoriaId` em serviços). `estado` padrão `ativos`; outro valor para não administrador: 403. Ordenação em lista permitida (serviço: nome, precoCentavos, duracaoMinutos, atualizadoEm; categoria: nome, atualizadoEm), padrão nome, desempate por id; nome com `COLLATE "pt-BR-x-icu"`. Busca até 120, `strpos(lower(nome), lower($1)) > 0`; parâmetro repetido 400.

### Web
`/area/servicos`, `/novo`, `/[id]`, `/area/categorias`; menu só para administrador, "Acesso restrito" para os demais. Seguir `lista-acessos.tsx` e extrair guarda de administrador e paginação (manter `barbearias.spec.ts` verde). Filtros e página na URL. `componentes/dinheiro.ts` faz parse por texto (aceita `45`, `45,9`, `45,90`, `1.234,56`; recusa `45,999`, `-1`, `abc`). Edição envia só o alterado; seletor com categorias ativas (tamanho 100) + a atual; confirmação ao cancelar e `beforeunload`; vazios distintos; não exibir `atualizadoEm`.

### ADRs e documentos
0027 (dinheiro em centavos) e 0028 (convenção de listagem), `proposto`. Atualizar API, DATA, DESIGN §9, TESTING, DEVELOPMENT §0.1, SECURITY §2.3, AGENTS, `.adrs/README.md`, REVERSAO.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Mover utilitários; migration 0009; criar categoria e serviço; listar ativos paginado e consultar por id | R1, R3, R6, R7, R9 | Unit.: nome, preço, duração, decimal, texto. App: 401/400/403/404. Integração: catálogo, vazamento, FK composta, sem DELETE nem UPDATE de tenant_id. E2E API: admin cria, cliente lista, cliente cria 403, A×B | concluída (351 unit, 205 integração, 101 E2E) |
| 2 | Editar; unicidade entre ativos | R1, R2, R3, R9 | Integração: duplicado com caixa/acento 409, nome de inativo liberado, A×B, criações simultâneas, `atualizadoEm`. E2E API | concluída (366 unit, 217 integração, 102 E2E) |
| 3 | Ativar/desativar; regras categoria–serviço | R3, R4 | Unit.; integração: recusas 409 e corridas. E2E API: inativo some para o cliente; DELETE 404 | concluída (385 unit, 234 integração, 103 E2E) |
| 4 | Busca, filtros, ordenação | R5 | Unit. listagem; integração: 30 serviços, `%`/`_`, ordem ICU, empate, 101 → 400, 403 | concluída (385 unit, 234 integração, 103 E2E) |
| 5 | Web: categorias e base compartilhada | R3, R8 | E2E web, inclusive regressão de Acessos | concluída (385 + 24 unit, 234 integração, 116 E2E) |
| 6 | Web: serviços | R1, R2, R5, R8 | Unit. dinheiro; E2E web | concluída (385 + 24 unit, 234 integração, 116 E2E) |
| 7 | ADRs, documentos, REVERSAO exercitada, revisão | R5, R7 | Suíte completa, verificar:contrato | concluída (`format:check` verde; reversão da 0009 exercitada em contêiner descartável; 385 + 24 unit, 234 integração, 116 E2E) |

## Arquivos previstos
> **Substituído** pela Reconciliação e pelo código: `apps/api/src/shared/listagem.ts` (não `compartilhado/paginacao/`); web em `apps/web/app/(area)/area/{servicos,categorias}/` e `apps/web/componentes/` (não `app/(admin)/`); testes ao lado do código (não `apps/api/test/servicos/`); E2E em `e2e/api/servicos.spec.ts` e `e2e/web/servicos.spec.ts`.

- `apps/api/src/modules/servicos/{domain,application,infrastructure,presentation}/` — módulo de referência
- `apps/api/src/compartilhado/paginacao/` — convenção de lista; `apps/api/drizzle/*` — migrations
- `apps/web/app/(admin)/servicos/` e `.../categorias/`; `packages/cliente-api` regenerado
- `apps/api/test/servicos/*`, `e2e/servicos.*`; `.docs/API.md`, `.docs/DATA.md`, `.adrs/*`

## Testes
- Unitário: preço/duração/nome, regra de categoria.
- Integração: persistência, unicidade, RLS/isolamento, paginação.
- E2E (Playwright, API e web): criar, editar, desativar, filtrar; 403 de cliente.
- Manual: tema claro/escuro, teclado, formulário com preço em reais exibido a partir de centavos.

## Riscos e rollback
- Risco: decisão de dinheiro vale para todo o financeiro → ADR. Risco: estrutura vira referência → seguir §5.3 à risca e revisar com o Advisor.
- Risco: conversão reais↔centavos na UI com ponto flutuante → função única de parse/format testada.
- Reverter: ~~migrations com `down`~~ (substituído: SQL manual em `apps/api/drizzle/REVERSAO.md`); módulo isolado, sem dependentes ainda (0007 vem depois).

## Critério de pronto
- [x] Critérios de aceite R1–R9 e os 5 da spec verificados com evidência: testes de `modules/servicos/` (unit, app, integração) e E2E `e2e/api/servicos.spec.ts` e `e2e/web/servicos.spec.ts` (criar, editar, desativar, filtrar, 403 de cliente, isolamento A×B).
- [x] Gates 1–3 de `QA.md` passando; teste de isolamento do módulo na suíte. Evidência na árvore final: lint, format, typecheck, build, 385+24 unit, 238 integração, 116 E2E; o gate 1 roda no commit.
- [x] `API.md` (paginação, filtros, ordenação: §1.3) e `DATA.md` (§9) atualizados.
- [x] ADRs 0027 (dinheiro) e 0028 (listagem) escritos como `proposto`; **aceite do responsável pendente**.
- [x] Sem PII (catálogo não tem dado pessoal); nenhuma exclusão física (sem rota `DELETE` e sem privilégio `DELETE`, provado na integração).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Confirmar as premissas P1 a P9 | regras do catálogo | Não (registrar no PR) | Bruno Lucildo |
