# Plano — Cadastro de clientes

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** clientes-cadastro
- **Spec:** `.specs/0009-clientes-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0009-clientes-cadastro
- **Depende de (planos):** 0005-identidade-vinculos-papeis-plan (convenção de lista da 0006: após 0008 na sequência do mapa)
- **Bloqueios herdados da spec:** nenhum bloqueante; finalidade, base legal e retenção de telefone, CPF e data de nascimento seguem A DEFINIR (campos opcionais).

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

### 1. Veredito
**Aprovado com correções; nenhum bloqueante (RULES §8).** Depois de transcrever as seções 2 a 5, o plano pode ir a `pronto para implementar`. Promova também a spec, que está em `rascunho` (as 0007 e 0008 estão `pronta`).

Pontos que examinei como possíveis bloqueantes:
- **Backfill com dado pessoal (SKILL §3/§4):** não bloqueia. A spec (R4) e o plano o exigem. Ele só insere, copia apenas o nome que a barbearia já vê em Acessos e se desfaz com `DROP`. Se for ampliado (copiar e-mail, fundir ou apagar registros), **passa a bloquear**.
- **Finalidade, base legal e retenção:** seguem A DEFINIR, e a spec as marca como não bloqueantes (campos opcionais, sem usuários reais). São **condição para usar dados reais**; registrar no PR e em COMPLIANCE.
- **Permissões:** a matriz de SECURITY §2.3 já define "só administrador".
- **Auditoria:** o grupo `clientes` não está entre os 4 aprovados em SECURITY §6, mas o R11 o pede. Vira premissa, como na 0007.

### 2. Premissas não confirmadas (citar no PR)
- **P1** Entrar por código **nunca** se liga a um cadastro manual, nem com e-mail igual. Nenhum dos dois e-mails é verificado, e ligar exporia telefone e CPF a outra pessoa na 0034. Pode haver duplicata; associar ou fundir fica no backlog.
- **P2** O cadastro automático copia **só o nome** da conta. O e-mail da conta não é copiado nem exibido; o administrador vê só `temConta`.
- **P3** Cadastro e vínculo têm estados independentes: desativar o cliente não tira o acesso, e desativar ou mudar o papel do vínculo não altera o cadastro. Voltar a ser cliente não duplica nem reativa.
- **P4** CPF único na barbearia **incluindo inativos**; limpar o campo o libera.
- **P5** Telefone em E.164: sem `+`, só número brasileiro com DDD (10 ou 11 dígitos), gravado como `+55…`; com `+`, 8 a 15 dígitos. Telefone, e-mail e nome podem se repetir.
- **P6** Nascimento de 1900-01-01 até "hoje" **no fuso da barbearia**.
- **P7** A lista mostra telefone e e-mail, mas não o nascimento. Máscara `***.***.***-NN`.
- **P8** A busca não cobre CPF e diferencia acento (ADR 0028).
- **P9** Vale a última gravação (coerente com a 0034). O ator não é reconfirmado na transação (como na 0008). A leitura do CPF completo não é auditada.
- **P10** O backfill inclui vínculos de cliente inativos; o cadastro nasce ativo.

### 3. Correções ao plano
1. Branch real: `feat/0009-clientes`. Web em `apps/web/app/(area)/area/clientes/`, não `(admin)`. Testes ao lado do código e em `e2e/{api,web}/clientes.spec.ts`.
2. Não há `down`: a reversão manual vai em `apps/api/drizzle/REVERSAO.md`.
3. **"Migration reexecutável" não existe na prática:** o Drizzle a aplica uma vez. O evento também não tem garantia de entrega, e repetir o código dá `409`; um evento perdido deixaria a pessoa **sem cadastro para sempre**. Vínculos criados entre a migration e o deploy também ficariam de fora. Incluir a CLI idempotente `cliente:reconciliar`.
4. "Sem acento" na busca contraria o ADR 0028 e `listagem-sql.ts`: seguir o código.
5. O evento não traz o ator. Incluir `atorContaId` em `VinculoDeClienteCriado` (só identificador): a própria conta em `EntrarPorCodigo`, o administrador em `AlterarAcesso`. Ajustar os testes existentes.
6. "Sem ADR" não se sustenta: há modelo novo, contrato entre módulos e consumidor de evento. Criar o **ADR 0031** (`proposto`).
7. Máscara, só-administrador, auditoria e ausência de PII em log entram **desde a primeira fatia que expõe o dado**, não nas fatias 4 e 6.
8. Erro de validação é **400** com `erros[]` (convenção do código), não 422.

### 4. Decisões técnicas
#### Modelo
**`0012_tabela_cliente`** (idx 12), com todas as colunas de uma vez:
- `id, tenant_id, conta_id null, nome, telefone null, email null, cpf null, data_nascimento date null (mode 'string'), ativo, criado_em, atualizado_em`.
- `UNIQUE (tenant_id, id)`, para as FKs da 0011 em diante. FK composta `(tenant_id, conta_id)` → `vinculo(tenant_id, conta_id)`, como em `profissional`.
- Únicos parciais: `cliente_cpf_unique (tenant_id, cpf) WHERE cpf IS NOT NULL` e `cliente_conta_unique (tenant_id, conta_id) WHERE conta_id IS NOT NULL`. Índice por tenant.
- CHECKs: nome 1 a 120 aparado; `cpf ~ '^[0-9]{11}$'`; `telefone ~ '^[+][0-9]{8,15}$'`; e-mail 3 a 254 em minúsculas; nascimento >= 1900-01-01 (sem `now()`).
- `REVOKE ALL FROM PUBLIC`; `habilitar_isolamento_por_barbearia('cliente')`; `REVOKE UPDATE, DELETE`; `GRANT UPDATE` só em nome, telefone, email, cpf, data_nascimento, ativo e atualizado_em. `conta_id` é imutável para a aplicação.
- Compatível com o ADR 0014: PII só em colunas anuláveis e no nome, que é substituível.

**`0013_reconciliacao_clientes`** (idx 13, custom, com snapshot):
- `INSERT … SELECT` de `vinculo` (papel cliente) com `conta`, `ON CONFLICT (tenant_id, conta_id) WHERE conta_id IS NOT NULL DO NOTHING`.
- Nome em NFC, aparado, espaços colapsados, até 120.
- Na mesma instrução (CTE), audita `cliente.criado` com `ator_tipo='cli'`.

**Journal:** `when` crescente e maior que `1798038145492`; valor menor faz o Drizzle **pular a migration em silêncio**.

#### Normalização e domínio
- **Nome:** `shared/texto.ts`.
- **E-mail:** mover `identidade-acesso/domain/email.ts` para `shared/email.ts` e ajustar os 4 imports, porque um módulo não importa camada interna de outro.
- **Data:** `lerData` é interna de `profissionais` e começa em 2000; criar um leitor próprio em `clientes/domain`.
- **CPF:** aceita com ou sem pontuação, grava 11 dígitos, confere os verificadores e recusa sequência repetida. `mascararCpf` fica no domínio (a 0034 reutiliza).
- **"Hoje":** `dataLocal(relogio.agora(), fuso)` com `ConsultarFusoDaBarbearia` na mesma transação. O domínio recebe `hoje`.

#### Concorrência
- `PATCH` trava a linha (`FOR NO KEY UPDATE`), compara e grava só a diferença. Sem mudança: 200, sem auditar nem tocar em `atualizadoEm`.
- `23505` em `cliente_cpf_unique` vira erro de domínio **relançado**, porque a transação já abortou. O `detail` do PostgreSQL contém o CPF: nunca logar nem repassar.
- Cadastro automático com `onConflictDoNothing({ target, where })`: evento repetido ou simultâneo gera um cliente e uma auditoria.

#### Contratos entre módulos
- `identidade-acesso` exporta `ConsultarNomeDaConta.executar(tx, { barbeariaId, contaId })`: lê com `JOIN` em `vinculo`, devolve só o nome e só se houver vínculo na barbearia. Não usar `ObterConta`, que devolve o e-mail e abre outra conexão.
- `clientes` tem o caso de uso `GarantirClienteDaConta`, assinado em `onModuleInit` por `PublicadorEventos.assinar`. Falha não desfaz a entrada (o publicador já registra só o tipo do erro).
- `clientes/index.ts` exporta só o módulo. A 0011 criará o que precisar (travar cliente ativo, cliente da conta) e poderá reutilizar `GarantirClienteDaConta`.
- CLI `cliente:reconciliar`: `src/cli/reconciliar-clientes.ts` + `clientes/infrastructure/reconciliacao-clientes-admin.ts` (sufixo `-admin`, exigido pelo dependency-cruiser). Mesma regra da 0013; imprime só a quantidade.

#### API (`/v1/clientes`, `@Papeis('administrador')` em todas, `no-store`)
| Rota | Resposta |
| --- | --- |
| `GET /` (`busca, estado, ordenar=nome\|atualizadoEm, pagina, tamanho`) | itens `{ id, nome, telefone, email, cpfMascarado, ativo, temConta, criadoEm, atualizadoEm }` |
| `GET /{id}` | **única** com `cpf` completo e `dataNascimento` |
| `POST /` | 201 no formato **da lista** (mascarado) |
| `PATCH /{id}` (inclui `ativo`; `null` ou vazio limpa opcional) | 200 no formato da lista |

- Administrador vê tudo da sua barbearia; barbeiro e cliente recebem 403 em todas, inclusive para o próprio cadastro (a 0034 trata). Sem `DELETE`. `contaId` nunca sai na resposta e, se enviado, é ignorado.
- **Busca:** `strpos` em nome e e-mail; no telefone, só se o texto tiver apenas dígitos e pontuação, com 3 ou mais dígitos.
- **Erros:** 400 por campo (`nome, telefone, email, cpf, dataNascimento, ativo`; PATCH vazio em `nome`); 404 único (malformado, inexistente, alheio); 409 em `cpf`: "Já existe um cliente com este CPF nesta barbearia, ativo ou inativo.", sem nome nem id do outro. Mensagens nunca repetem o valor enviado.

#### Auditoria e logs
- Grupo `clientes`, alvo `cliente`: `cliente.criado`, `cliente.alterado`, `cliente.ativado`, `cliente.desativado`. `DetalhesAuditoria` ganha `campos?: string[]` (só **nomes** de campos). Mudar dados e estado juntos gera dois registros. Sem rota de consulta.
- A API já loga o caminho sem query. Registrar em OBSERVABILITY que proxy ou hospedagem futuros não podem logar a query de `/v1/clientes`.

#### Web: precisa criar e editar; nada a remover
- **Criar:** páginas `clientes`, `clientes/novo`, `clientes/[id]` (detalhe, que receberá os históricos da 0014 e da 0026) e `clientes/[id]/editar`; componentes `lista-clientes`, `linha-cliente`, `formulario-cliente`, `pagina-formulario-cliente`, `detalhe-cliente`, `dados-cliente.ts` (+ spec).
- **Editar:** `menu-links.tsx` (link "Clientes"), `filtros-lista.tsx` (rótulo configurável, "Buscar por nome, telefone ou e-mail", e modo sem URL), `packages/cliente-api/src/index.ts` (4 funções e tipos).
- **A busca de clientes não vai para a URL da página** (histórico e log do servidor web): fica no estado do componente e volta à página 1 ao mudar. `pagina` e `estado` seguem na URL.
- CPF completo só no detalhe e na edição; nunca em URL, título, aviso ou `localStorage`. `autoComplete="off"`. `PATCH` só com o que mudou. Data formatada sem fuso do navegador.
- Textos: "Nenhum cliente" com ação de criar; "Nada encontrado"; ao desativar, avisar que não apaga dados nem tira o acesso da conta; opcionais marcados como tal, sem inventar finalidade.

#### Documentos
ADR 0031; DATA (§3 e modelo), API, SECURITY §2.3 e §6, COMPLIANCE §3 (campos, quem vê, pendências), OBSERVABILITY, ARCHITECTURE (consumidor e módulo), DESIGN, TESTING, AGENTS (estado e CLI), REVERSAO (0012 e 0013).

### 5. Fatias
| # | Fatia | Requisitos | Testes |
| - | --- | --- | --- |
| 1 | Migration 0012, módulo, criar e listar por nome, só administrador, auditoria de criação | R1, R8, R9, R11 | Unit: nome. App: 401, 403 por papel, marcações. Integração: catálogo/RLS, grants, FK composta, A×B. E2E API |
| 2 | Telefone, e-mail, CPF e nascimento; máscara; detalhe completo | R1, R2, R3, R6, R10 | Unit (TDD): CPFs **gerados**, máscara, telefone, data. Integração: CPF repetido (inclusive com inativo) 409, aceito em outra barbearia, dois POST simultâneos (201 e 409), "hoje" perto da meia-noite em fuso ≠ UTC. App: CPF completo só no `GET /{id}` |
| 3 | Editar, limpar campo, ativar e desativar | R1, R7, R11 | Integração: sem mudança não audita; `campos` sem valores; PATCH simultâneos; inativo legível; alheio 404 |
| 4 | Busca, estado, ordenação, paginação | R5 | Integração: 50 clientes; telefone com máscara; `%` literal; CPF na busca não encontra |
| 5 | Evento (`atorContaId`), `GarantirClienteDaConta`, migration 0013, CLI | R4 | Unit: ator nos dois publicadores. Integração: evento repetido e simultâneo; falha não desfaz o vínculo; e-mail igual **não** liga; papel → cliente cria, e voltar não duplica; 0013 sobre base com vínculos ativos, inativos e de outros papéis; CLI duas vezes (a segunda cria 0). E2E API: entra por código e aparece na lista |
| 6 | Web | R12 | Unit: `dados-cliente`. E2E web: criar, buscar, ver, editar, desativar, vazio, "Nada encontrado", erro de rede, descarte, 409 no campo; URL sem o termo buscado |
| 7 | Varredura de PII, ADR, documentos, reversão | R10, todos | App e integração: sentinelas fictícias ausentes de log, erro e auditoria em 400, 409, 500 e falha do consumidor. Reverter e reaplicar 0012 e 0013 em contêiner. Suíte completa |

**Atenção:** os `*.app.spec.ts` que sobem o `AppModule` passam a ter o consumidor assinado; com dublês, ele pode falhar e só gerar `falha_consumidor_evento`. Fornecer dublê do repositório de clientes onde o log é conferido.

**Limites desta validação:** li código e documentos; não rodei testes, gates nem migrations.

## Contexto
O cliente é um registro **por barbearia**, ligado ou não a uma conta. Dados pessoais: nome, e-mail, telefone, CPF, data de nascimento (`DATA.md` §3). Módulo `clientes`; consome o evento "vínculo de cliente criado" da 0005.

## Objetivo
Administrador cria, edita, busca, ativa e desativa clientes; quem entra por código ganha cadastro automaticamente; CPF mascarado na lista e completo só no detalhe; sem dado pessoal em logs e auditoria.

## Não-objetivos
Entrada por código e vínculo (0005); histórico de agendamentos (Fase 2), planos e inadimplência (Fase 3); edição pelo próprio cliente; exclusão/anonimização (backlog, ADR 0014); importação em massa.

## Usuários e permissões
Somente administradores acessam as rotas de cliente (barbeiro e cliente → 403). `X-Barbearia`, `tenant_id` e RLS; o administrador nunca vê cliente de outra barbearia, mesmo para a mesma conta.

## Fluxos e estados
- Feliz: criar cliente (ou recebê-lo por código) → buscar → editar → desativar.
- Vazio: "Nenhum cliente"; busca sem resultado "Nada encontrado". Carregando: esqueleto e botões bloqueados.
- Erro: validação por campo (CPF, data, e-mail), conflito de CPF, falha de rede. Cancelamento: descartar edição com aviso.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O administrador cria e edita clientes (nome obrigatório; telefone, e-mail, CPF e data de nascimento opcionais) | Must | Given nome válido, When salva, Then o cliente é listado; Given nome vazio ou e-mail em formato inválido, Then é recusado |
| R2 | CPF, quando informado, é validado (formato e dígitos verificadores) e é único por barbearia | Must | Given CPF inválido ou repetido na barbearia, When salva, Then é recusado |
| R3 | Data de nascimento, quando informada, não pode estar no futuro | Must | Given data futura, When salva, Then é recusada |
| R4 | Quando uma conta ganha vínculo de cliente (evento da 0005), o cliente correspondente é criado com nome da conta e ligado a ela; vínculos anteriores à spec são reconciliados por migration | Must | Given uma conta que entra por código, When o vínculo é criado, Then existe um cliente ligado a essa conta; Given vínculos já existentes, When a migration roda, Then cada um tem cliente |
| R5 | A listagem tem busca por nome, telefone e e-mail, filtro por estado e paginação (convenção da 0006) | Must | Given 50 clientes, When busca por parte do nome, Then recebe o recorte correto |
| R6 | CPF aparece mascarado na listagem e completo apenas no detalhe, visível ao administrador | Must | Given a listagem, When inspeciona a resposta, Then o CPF vem mascarado |
| R7 | Ativar e desativar cliente; desativar não apaga dados nem histórico | Must | Given um cliente desativado, When consulta ativos, Then ele não aparece; o registro permanece legível |
| R8 | Somente administradores acessam o cadastro de clientes | Must | Given um barbeiro ou cliente, When chama a rota, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS | Must | Given clientes em A e B, When A lista, Then não vê os de B |
| R10 | Nenhum dado pessoal do cliente aparece em log, mensagem de erro ou registro de auditoria | Must | Given os fluxos, When inspeciona logs e auditoria, Then só há identificadores |
| R11 | Criação, edição e mudança de estado são auditadas (identificadores, sem dado pessoal) | Should | Given uma edição, When ocorre, Then existe registro sem os valores dos campos pessoais |
| R12 | Telas web de listagem, busca, criação, edição e detalhe, com estados vazio, carregando e erro | Should | Given nenhum cliente, When abre a lista, Then vê o estado vazio com ação de criar |

## Contratos de dados
- `cliente`: `id`, `tenant_id`, `conta_id` (nullable), `nome`, `telefone`, `email` (contato, não é o da conta), `cpf` (11 dígitos normalizados), `data_nascimento`, `ativo`, timestamps. PII: todos os campos pessoais. Únicos parciais: `(tenant_id, cpf) where cpf is not null`; `(tenant_id, conta_id) where conta_id is not null` (idempotência do evento).
- Resposta de lista: `cpf` mascarado (ex.: `***.***.***-NN`, formato final na fatia 5); detalhe: completo, só para administrador. Telefone e e-mail na lista conforme necessidade da busca (premissa: exibidos, pois a tela do administrador é o fim da cadeia).
- Auditoria (mecanismo da 0005): ids e nomes de **campos** alterados, nunca valores.
- Dados de teste: CPFs gerados e fictícios; nenhuma pessoa real. Retenção e base legal: A DEFINIR (COMPLIANCE.md); sem apagamento nesta spec.
- Busca por telefone/e-mail/nome: normalização (sem acento, caixa); índice a definir (volumes A DEFINIR em `DATA.md`).

## Integrações
Evento `VinculoDeClienteCriado` (0005): consumidor idempotente em `clientes/application`; nome da conta via contrato público de `identidade-acesso`. Na Fase 1 o evento é em processo; a perda de evento é coberta pela reconciliação (migration, e teste que roda o reconciliador de forma idempotente). Falha do consumidor não desfaz o vínculo (registrar sem PII e reprocessar); a garantia híbrida vem na 0020.

## Decisões e premissas
- Decisão (2026-12-22): CPF e nascimento ficam só no cliente, não na conta; CPF único por barbearia; CPF mascarado na lista e completo no detalhe.
- Premissa: a migration de reconciliação cria o cliente para vínculos de **papel cliente** existentes, usando nome da conta; reexecutável (idempotente). Na prática não há dados reais ainda (Fase 1).
- Premissa: e-mail/telefone do cliente não são verificados nem únicos. Reversível.
- Premissa: validação de CPF implementada no `domain` (sem dependência nova).
- Sem ADR novo previsto. Atualizar `COMPLIANCE.md` listando campos coletados e a pendência de base legal.

## Abordagem
1. Migration de `cliente` com RLS e índices únicos parciais, e migration de reconciliação (rodável de novo).
2. Domínio com TDD: CPF (formato e dígitos), data de nascimento, e-mail, estado, máscara.
3. Repositório, casos de uso (criar, editar, ativar/desativar, listar, detalhar) e consumidor do evento.
4. Controllers `/v1/clientes` restritos a administrador; convenção de lista da 0006; auditoria sem PII.
5. Telas web (lista com busca, formulário, detalhe).
6. Testes de integração (isolamento, papéis, evento, logs) e E2E.

## Fatias de implementação
> Executada a numeração da "Reconciliação com o Advisor" (§5), com 7 fatias: 1 a 5 (API), 6 (web) e 7 (documentos, ADR e reversão), todas **feitas**.
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: criar e listar clientes (nome obrigatório) com RLS e só-administrador | R1, R8, R9 | Unitário: nome vazio; integração: isolamento A×B; E2E API: admin cria e lista; barbeiro e cliente → 403 | feito |
| 2 | Validações de CPF, e-mail e data de nascimento; unicidade de CPF por barbearia | R1, R2, R3 | Unitário (TDD): CPFs gerados válidos/ inválidos; integração: CPF repetido recusado, repetido em outra barbearia aceito | feito |
| 3 | Edição, ativação/desativação preservando dados | R7 | Integração: desativado fora dos ativos e legível | feito |
| 4 | Listagem com busca, filtro de estado, paginação e CPF mascarado (detalhe completo) | R5, R6 | Integração: 50 clientes; resposta da lista sem CPF completo; detalhe completo só para administrador | feito |
| 5 | Consumidor do evento de vínculo e reconciliação por migration | R4 | Integração: entrada por código cria cliente (idempotente se o evento repetir); migration cria cliente para vínculos existentes; E2E API: cliente entra por código e aparece na lista | feito |
| 6 | Auditoria e logs sem dado pessoal | R10, R11 | Integração: registro de auditoria sem valores; varredura dos logs dos testes sem nome, e-mail, telefone ou CPF | feito |
| 7 | Telas web | R12 | E2E Playwright web: criar, buscar, editar, desativar; vazio; "Nada encontrado" | feito |

## Arquivos previstos
- `apps/api/src/modules/clientes/{domain,application,infrastructure,presentation}/`
- `apps/api/src/modules/identidade-acesso/application/` — contrato público (nome da conta; evento consumido)
- `apps/api/drizzle/*` — tabela e reconciliação; `apps/web/app/(admin)/clientes/`; `packages/cliente-api` regenerado
- `apps/api/test/clientes/*`, `e2e/clientes.*`; `.docs/DATA.md`, `.docs/COMPLIANCE.md`, `.docs/API.md`

## Testes
- Unitário: CPF, data, e-mail, máscara, estado.
- Integração (PostgreSQL real): isolamento, papéis, evento idempotente, reconciliação, auditoria e logs sem PII.
- E2E (Playwright, API e web): criar, buscar, editar, desativar; entrada por código → aparece na lista.
- Manual: ler a resposta HTTP da lista e do detalhe; conferir logs do ambiente local.

## Riscos e rollback
- Risco: coleta sem finalidade definida → campos opcionais e pergunta aberta. Risco: vazamento de CPF → máscara, regra de logs, teste de inspeção.
- Risco: divergência entre cliente e vínculo → reconciliação idempotente e teste do evento.
- Reverter: migrations com `down` (a de reconciliação só insere em `cliente`; remover a tabela a desfaz); consumidor desligável sem afetar o vínculo.

## Critério de pronto
Siglas: **U** unitários em `modules/clientes/domain`, **A** `clientes.app.spec.ts`, **I** `clientes.integration.spec.ts`, **M** `reconciliar-clientes.integration.spec.ts`, **EA** `e2e/api/clientes.spec.ts`, **EW** `e2e/web/clientes.spec.ts`.

- [x] Critérios de aceite R1–R12 e os 7 da spec verificados com evidência:
  - R1: U `cliente.spec.ts`; A (400 por campo); EA; EW (criar, editar). R2: U `cpf.spec.ts`; I (repetido, inativo, outra barbearia, simultâneos); A (409); EW. R3: U; I ("hoje" no fuso da barbearia).
  - R4: I (consumidor: repetido, simultâneo, e-mail igual não liga, falha não desfaz o vínculo); M (`0013` e CLI); EA (entra por código; papel volta a cliente).
  - R5: I (50 clientes, telefone, `%` e `_`, CPF não encontra, estado, ordenação); EW (busca fora da URL, paginação). R6: A; EA; EW (mascarado na lista, completo no detalhe).
  - R7: I (inativo legível; sem mudança não audita); EW (desativar e reativar). R8: A (401, 403); EA; EW ("Acesso restrito" para cliente e barbeiro). R9: I (catálogo, A×B, grants, FK).
  - R10: A (sentinelas fora de log e resposta, inclusive em 500); I (log do consumidor). R11: I (`campos` só com nomes; dois registros). R12: EW (vazio, "Nada encontrado", erro de rede, descarte, não encontrado).
  - Spec §6: busca pelo nome após cadastrar (EW); entrada por código (EA); CPF repetido (I); lista sem CPF completo (A, EA); duas barbearias (I); logs sem dado pessoal (A, I); E2E de criar, buscar, editar e desativar (EW).
- [x] Gates 2 e 3 de `QA.md` passando; isolamento e papéis na suíte (609 + 39 unitários e de app, 385 de integração, 170 E2E). O gate 1 roda no commit, ainda não feito; o CI só roda com o PR.
- [x] `DATA.md`, `COMPLIANCE.md`, `API.md`, `SECURITY.md`, `OBSERVABILITY.md`, `ARCHITECTURE.md`, `DESIGN.md`, `TESTING.md`, `QA.md`, `DEVELOPMENT.md` e `AGENTS.md` atualizados.
- [x] ADR 0031 escrito (`proposto`; falta o aceite do responsável). Substitui o "sem ADR" das seções antigas.
- [x] Reversão das migrations `0012` e `0013` exercitada em contêiner descartável e reaplicada (mesmas políticas e índices; o vínculo de cliente voltou a ter cadastro).
- [x] Nenhum dado real (CPFs gerados); logs e auditoria sem dado pessoal.
- [ ] Conferência manual das telas e da resposta HTTP (não registrada).
- [ ] Finalidade, base legal e retenção: A DEFINIR; condição para dados reais (`COMPLIANCE.md` §3.3).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Resolvida (2026-12-23) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Resolvida (2026-12-23) | Bruno Lucildo |
| Finalidade, base legal e retenção de telefone, CPF e nascimento | LGPD | Não (campos opcionais) | Bruno Lucildo |
| Telefone e e-mail exibidos na lista do administrador | privacidade | Não (premissa) | Bruno Lucildo |
