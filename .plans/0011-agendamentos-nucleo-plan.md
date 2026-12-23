# Plano — Núcleo do agendamento

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** agendamentos-nucleo
- **Spec:** `.specs/0011-agendamentos-nucleo.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos (spec habilitadora; mapa em `.plans/fase-2-agendamentos-breakdown.md`)
- **Branch sugerida:** feat/0011-agendamentos-nucleo
- **Depende de (planos):** planos da Fase 1: 0005-identidade-vinculos-papeis, 0006-servicos-cadastro, 0007-profissionais-cadastro, 0008-profissionais-horarios, 0009-clientes-cadastro (e, por eles, 0001 e 0002)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Os bloqueios antigos do plano (gates e validação do Advisor) foram resolvidos em 2026-12-23.

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

### 1. Veredito
**Aprovado com correções; nenhum bloqueante (RULES §8).** Aplicadas as correções da §3, o plano vai a `pronto para implementar` e a spec a `pronta`. Este parecer prevalece sobre as seções antigas do plano.

- **Extensão do PostgreSQL: nenhuma nova.** `btree_gist` já está na migration `0000`, feita para esta restrição, e tem classe GiST para `uuid`.
- **Dependência: nenhuma.** Fuso por `Intl` (`shared/fuso.ts`), hash por `node:crypto`. O pg-boss fica para a 0020.
- **"Bloqueios" do plano vencidos:** os gates existem (`QA.md` §3) e este é o parecer.
- **422:** o código só usa 400/409, mas a spec exige 422 em critérios aprovados. Não há conflito: é uma categoria nova (§4.6).
- **Retenção** de agendamento, observações e motivo segue A DEFINIR: não bloqueia o código, é condição para dados reais.
- **PR encadeado:** a 0010 (PR #19) está aberta e com checklist Android pendente. A 0011 é só API e não depende dele. Base do PR: `feat/0010-esqueleto`, ou `main` se o #19 já tiver sido mesclado.
- **Vira bloqueante se:** for preciso apagar ou alterar dado existente, ou a restrição não puder ser criada pelo `corteo_admin`.

Limite: li código e documentos; não executei nada.

### 2. Premissas (não confirmadas, reversíveis)
1. Criar com `inicio <= agora` é 422 para os dois papéis (o mapa já decidiu "nunca no passado").
2. **Lacuna temporária:** a janela do cliente (1 h a 7 dias) só entra na 0012 (R5). Até lá a API aceita o cliente fora dela; registrar em `API.md`.
3. Prazos: o cliente cancela se `inicio - agora >= 2 h` (exatamente 2 h aceita); o administrador, se `agora < inicio` (no instante do início, 422).
4. O intervalo inteiro, com o tempo adicional, cabe em uma janela da data local do início. Nada cruza a meia-noite (ADR 0030).
5. `inicio` é ISO 8601 **com fuso** (`Z` ou `±hh:mm`), em minuto inteiro. A resposta é em UTC.
6. De 1 a 20 serviços, sem repetição. Observações até 300 e motivo até 200 caracteres.
7. A chave de idempotência fica no agendamento, **sem expirar** (substitui as 24 h: não há job para limpar). A repetição devolve 201 com o **estado atual** do agendamento. Tentativa recusada não guarda a chave.
8. Barbeiro e cliente recebem do cliente só `{ nome }`; o `id` do cliente sai só para o administrador.
9. Cliente sem cadastro (evento perdido) ou com cadastro inativo não cria (422). Com cadastro inativo, ainda consulta e cancela os seus.
10. Consulta de agendamento alheio é **404**; cancelamento alheio na mesma barbearia é **403** (critério literal de R8); outra barbearia é sempre 404.
11. O ator não é reconfirmado na transação (como P9 da 0009).

### 3. Correções ao plano
1. **Trava do profissional ausente (ADR 0030 §5).** Sem ela, folga e agendamento simultâneos não se enxergam. É obrigatória na criação (§4.3).
2. **Contratos públicos não existem.** `profissionais` e `clientes` só exportam o módulo Nest; `ServicosDaBarbearia` não devolve preço nem duração. `ConsultarDisponibilidade` abre transação própria e não serve dentro da criação. Ver §4.4.
3. **Caminhos errados.** Migrations ficam em `apps/api/drizzle/`, esquema em `src/infrastructure/esquema/`. `shared/eventos.ts` **já existe** (arquivo, não pasta), com `PublicadorEventos`: estender, não recriar.
4. **Sem tabela `chave_idempotencia`:** colunas em `agendamento`.
5. **Retirar `processado_em`** de `evento_dominio`: haverá vários consumidores (0017, 0020, Fase 3) e a 0020 define a marcação. A coluna é aditiva.
6. **Nomes das colunas:** `duracao_minutos` e `tempo_adicional_minutos` (padrão da 0006). `agendamento_item` precisa de `servico_id` (filtro de R11 e edição da 0014).
7. **Restrição com `tenant_id`** e `CHECK (inicio < fim)`: intervalo vazio nunca conflita e furaria a garantia.
8. **CORS:** incluir `Idempotency-Key` em `allowedHeaders` (`shared/configurar-app.ts`), senão a 0014 falha no navegador.
9. **Filtro de status múltiplo:** a 0016 pede três status juntos e parâmetro repetido é 400 (ADR 0028). Usar lista por vírgula.
10. **`lerListagem` não serve direto** (`busca` e `estado` não se aplicam): extrair a leitura de `ordenar` e reutilizar com `lerPaginacao`.
11. **Fatia 3 tarde demais:** trava e validação de horário entram já na fatia 1.

### 4. Decisões técnicas

#### 4.1 Modelo e migrations
**`0014_tabelas_agendamento`** e **`0015_tabela_evento_dominio`**. SQL à mão após o gerado, com snapshot e entrada no `_journal.json`. O `when` precisa ser **maior que 1798042332142** (o da `0013`), senão o migrador pula a migration. Reversão exercitada em `REVERSAO.md`.

| Tabela | Colunas além de `id` e `tenant_id` | `corteo_app` |
| --- | --- | --- |
| `agendamento` | `cliente_id`, `profissional_id`, `inicio`, `fim` (`timestamptz`), `status`, `origem`, `observacoes`, `motivo_cancelamento`, `criado_por_conta_id`, `chave_idempotencia`, `resumo_pedido`, `criado_em`, `atualizado_em` | `SELECT`, `INSERT`, `UPDATE (status, motivo_cancelamento, atualizado_em)` |
| `agendamento_item` | `agendamento_id`, `servico_id`, `posicao`, `nome`, `preco_centavos`, `duracao_minutos`, `tempo_adicional_minutos` | `SELECT`, `INSERT` |
| `agendamento_historico_status` | `agendamento_id`, `status_anterior` (nulo na criação), `status_novo`, `ator_conta_id`, `ator_papel`, `ocorrido_em` | `SELECT`, `INSERT` |
| `evento_dominio` | `tipo`, `agregado_id`, `dados` (`jsonb`), `ocorrido_em` | `SELECT`, `INSERT` |

- Em todas: `REVOKE ALL … FROM PUBLIC`, `habilitar_isolamento_por_barbearia`, e `REVOKE` do que sobra. FK compostas `(tenant_id, …)`; único `(tenant_id, id)` em `agendamento`. Ninguém apaga.
- `CHECK`: os seis status (`agendado`, `confirmado`, `em_atendimento`, `concluido`, `cancelado`, `cliente_ausente`); origem (`administrador`, `cliente`); limites de texto; motivo só com `cancelado`; chave e resumo juntos ou ambos nulos; preço >= 0, duração > 0, adicional >= 0.
- Índices: `(tenant_id, inicio, id)`, `(tenant_id, profissional_id, inicio)`, `(tenant_id, cliente_id, inicio)`; itens por `(tenant_id, agendamento_id)` e `(tenant_id, servico_id)`; histórico por `(tenant_id, agendamento_id, ocorrido_em)`; único parcial `(tenant_id, criado_por_conta_id, chave_idempotencia)`.

```sql
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_sem_sobreposicao"
  EXCLUDE USING gist (tenant_id WITH =, profissional_id WITH =, tstzrange(inicio, fim, '[)') WITH &&)
  WHERE (status <> 'cancelado');
```

O Drizzle não representa essa restrição: um teste confere `pg_constraint`.

#### 4.2 Estados
`agendado` ou `confirmado` → `cancelado`. As demais transições são da 0019. Ordem das checagens ao cancelar: existe (404) → é dono (403) → já cancelado (200, sem histórico, evento nem auditoria) → status (422) → prazo (422). Travar o agendamento (`FOR NO KEY UPDATE`) e **ler o relógio depois da trava**.

#### 4.3 Criação e concorrência
Uma transação `comBarbearia`, nesta ordem:
1. Com chave: `pg_advisory_xact_lock(hashtextextended(<tenant:conta:chave>, 0))` e busca da chave **antes de qualquer validação de negócio**. Mesmo resumo devolve o existente; resumo diferente é 422. Sem essa trava, a repetição simultânea receberia 409 contra si mesma.
2. Profissional `FOR NO KEY UPDATE` → serviços `FOR SHARE` em ordem de id (ADR 0029) → cliente `FOR SHARE`.
3. Relógio, passado, serviços executados, disponibilidade.
4. Inserir agendamento, itens, histórico, evento e auditoria.

- **Não consultar conflito antes:** o banco decide. Mapear `23P01` com o nome da restrição (novo auxiliar em `erro-postgres.ts`) para erro de domínio **sem `cause`**: a mensagem do Drizzle traz as observações.
- `23P01` aborta a transação e o executor não aceita savepoint: na 0012, cada candidato de "qualquer profissional" usa transação nova.
- **Ordem global para 0014, 0017 e 0019:** agendamento → profissionais (por id) → serviços → cliente; travar tudo antes do `UPDATE`.
- Espera acima de 2 s vira 503 (limite atual do pool); repetir com a mesma chave é seguro.
- `resumo_pedido`: SHA-256 do pedido normalizado (cliente, profissional, serviços ordenados, início, observações).

#### 4.4 Contratos entre módulos (sempre com `tx`)

| Módulo | Acrescentar |
| --- | --- |
| `servicos` | `ServicosDaBarbearia.travarParaAgendar(ids)`: ativos com nome, preço, duração e adicional |
| `profissionais` | `ProfissionaisDaBarbearia`: `travar`, `executaTodos`, `estaDisponivel(inicio, fim)`, `idDaConta`, `resumir(ids)` (id e nome) |
| `clientes` | `ClientesDaBarbearia`: `travarAtivo`, `idDaConta`, `resumir(ids)` (id e nome, **nada mais**) |

`ProfissionaisModule` e `ClientesModule` passam a exportar. Extrair de `ConsultarDisponibilidade` a leitura das janelas, sem duplicar a regra. Nomes vêm por contrato, sem JOIN entre módulos.

**Fuso e horário de verão:** comparar instantes (`inicioEm <= inicio` e `fim <= fimEm`), nunca `HH:MM`. Antes, **unir janelas encostadas** (`fimEm` igual ao `inicioEm` seguinte): o ADR 0030 avisa que um bloqueio dentro do salto as produz. A duração é tempo real decorrido.

#### 4.5 Eventos e auditoria
- `registrarEvento(tx, …)` em `src/infrastructure/registro-eventos.ts`, no molde de `registrarAuditoria`. Tipos `AgendamentoCriado` e `AgendamentoCancelado` em `shared/eventos.ts`.
- `dados`: `agendamentoId`, `clienteId`, `profissionalId`, `inicio`, `fim`, `atorContaId`, `atorPapel`. O papel é necessário: 0017 e 0020 só avisam o cliente se a ação foi do administrador. **Nunca** observações, motivo ou nome.
- Após o commit, `PublicadorEventos.publicar`; repetição idempotente não publica. A garantia por job é da 0020.
- Auditoria só do administrador: grupo `agendamentos`, ações `agendamento.criado` e `agendamento.cancelado`, sem `detalhes`.

#### 4.6 Rotas, papéis e erros

| Rota | Papéis | Sucesso |
| --- | --- | --- |
| `POST /v1/agendamentos` `{ clienteId?, profissionalId, servicoIds, inicio, observacoes? }`, cabeçalho opcional `Idempotency-Key` | administrador, cliente | 201 detalhe |
| `GET /v1/agendamentos` | os três | 200 lista (ADR 0028) |
| `GET /v1/agendamentos/{id}` | os três | 200 detalhe com histórico |
| `POST /v1/agendamentos/{id}/cancelar` `{ motivo? }` | administrador, cliente | 200 detalhe |

- **`clienteId`:** obrigatório para o administrador. Para o cliente vem do cadastro da conta; enviado e diferente do próprio é 403.
- **Filtros:** `de` e `ate` (`AAAA-MM-DD`, dias inclusivos no fuso da barbearia, pelo início), `profissionalId`, `clienteId`, `servicoId`, `status`; `ordenar=inicio` ou `-inicio`, desempate por `id`. O escopo do papel é sempre somado aos filtros. Barbeiro sem profissional: lista vazia.
- **Projeção:** lista sem observações e sem motivo. Motivo só no detalhe do administrador (o campo nem aparece para os demais). No histórico, ator só para o administrador; os demais veem estado e instante.
- **400:** malformado (campo ausente, tipo, UUID, data sem fuso, serviço repetido, filtro ou chave fora de `^[A-Za-z0-9._-]{8,64}$`).
- **422:** regra violada: observações > 300, motivo > 200 ou enviado pelo cliente, passado, fora da jornada, folga, ausência ou bloqueio (mensagem única, sem revelar a causa), serviço não executado, cliente/profissional/serviço inativo ou inexistente (mesma mensagem), prazo, status, chave reutilizada.
- **409:** só conflito de horário ("Este horário não está mais disponível."), sem dados do outro agendamento.
- Criar `RegraVioladaException` (422) em `requisicao-invalida.ts` e incluí-la em `errosPorCampo`. `Cache-Control: no-store` em tudo.

#### 4.7 Web, app e documentos
**Web e app: não cria, não edita, não remove nada** (telas na 0014 a 0018); só o cliente gerado muda. Atualizar `API.md`, `DATA.md` (§13), `SECURITY.md` §6 e matriz de papéis, `COMPLIANCE.md` (observações e motivo como texto livre), `ARCHITECTURE.md`, `AGENTS.md`, `QA.md`. **ADR 0033 `proposto`:** restrição, ordem das travas, idempotência, tabela de eventos e 400 x 422.

### 5. Fatias

| # | Fatia | Requisitos | Testes |
| --- | --- | --- | --- |
| 1 | Migration `0014`, contratos, `POST` do administrador com trava, snapshot, disponibilidade e 409 | R1 a R4, R6 (horário), R12 | Unitário: 30+20+10 → 11:00, maior adicional, contenção, salto e hora repetida (fuso com horário de verão), janelas encostadas. Integração: sobreposição, borda, `cancelado` libera e os outros cinco status ocupam, catálogo, `pg_constraint`, FK entre barbearias, preço alterado não muda o item. E2E: criar e 409 |
| 2 | Concorrência | R5 | Integração: duas criações → 201 e 409; **restrição sozinha**, com SQL direto (T1 insere, T2 espera, T1 confirma, T2 recebe `23P01`); folga x criação e desativação x criação simultâneas |
| 3 | Criação pelo cliente e demais validações | R1, R6 | Integração: inativos, serviço não executado, passado, 300/301, cliente sem cadastro. App: 400 x 422, matriz de papéis. E2E: barbeiro 403, cliente só para si |
| 4 | Idempotência e CORS | R13 | Integração: repetição em sequência e **simultânea** → um registro, dois 201; conteúdo diferente 422; chave igual em contas ou barbearias diferentes não colide; 409 não prende a chave; repetição após o início passar. E2E: repetição |
| 5 | Cancelamento e histórico | R7 a R9 | Unitário: papel x prazo x status, com exatamente 2 h e exatamente no início. Integração (`RelogioFixo`): 90 min 422, alheio 403, repetição 200 sem novo histórico, dois cancelamentos simultâneos, Concluído 422 (status semeado pelo papel administrativo), motivo. E2E: cancelar e recriar |
| 6 | Migration `0015`, eventos e auditoria | R10 | Integração: gravados juntos, ausentes no rollback (falha forçada no último passo), só administrador audita, `dados` sem texto livre, `UPDATE` e `DELETE` negados |
| 7 | Consulta e listagem por papel | R11, R12 | Integração: cada filtro, status por vírgula, dia no fuso, ordem, paginação, barbeiro sem profissional, A x B. App: chaves exatas da resposta por papel. E2E: as três visões |
| 8 | Fechamento | todos | Sentinelas de observações e motivo em log e erro (também no 500); documentos, ADR 0033, `REVERSAO.md`; gates mais `pnpm test`, `pnpm test:integration`, `pnpm deps:verificar`, `pnpm verificar:contrato` |

- Concorrência, RLS e restrição rodam **fora do gate de merge** (`QA.md` §3): conferir o job `complementar` antes de mesclar.
- No E2E, usar jornada em todos os dias e data alguns dias à frente; o caso de 90 minutos fica só na integração, para não depender da hora de execução.

## Contexto
Não existe modelo de agendamento. A spec cria o registro confiável de quem é atendido, por quem, quando e por quanto, com a restrição de exclusão do PostgreSQL (ADR 0009) como garantia contra conflito. É habilitadora: 0012 a 0019 dependem do modelo, da tabela de eventos e do gravador transacional criados aqui. Sem tela; verificada por testes de integração e E2E de API.

## Objetivo
Pela API, o administrador cria, consulta e cancela agendamentos; o cliente cria e cancela os seus (até 2 h antes); duas criações simultâneas no mesmo horário e profissional resultam em exatamente uma criada; preço e duração ficam congelados; mudanças geram histórico, evento transacional e auditoria.

## Não-objetivos
Cálculo de horários, intervalo de início e "qualquer profissional" (0012); SSE (0013); telas (0014, 0015, 0016); reagendamento (0017); transições Confirmado, Em atendimento, Concluído e Cliente ausente (0019); notificações e processamento dos eventos por job (0020); plano, cobrança e comissão (Fase 3).

## Usuários e permissões
Criar: administrador (qualquer cliente) e cliente (só para si); barbeiro recebe 403. Cancelar: administrador (antes do início) e cliente dono (até 2 h antes); barbeiro 403. Consultar: administrador todos; barbeiro os seus (cliente só com o nome); cliente os seus. Outras barbearias/vínculos: 403 ou 404 sem revelar existência. RLS por `tenant_id` (ADR 0004).

## Fluxos e estados
- **Caminho feliz:** criar (Agendado) → consultar → cancelar se preciso.
- **Vazio:** listagens sem resultado retornam coleção vazia.
- **Carregando:** não se aplica (sem tela).
- **Erro:** 409 conflito de horário; 422 regra violada (jornada, folga, serviço não executado, prazo, observações > 300); 403 papel; 404 inexistente; sempre `problem+json`.
- **Sucesso parcial:** criação, histórico, evento e auditoria na mesma transação; falha desfaz tudo.
- **Cancelamento/retry:** cancelar já Cancelado → 200 sem novo histórico; repetir a criação com a mesma chave devolve o resultado da primeira (R13).
- **Efeito sobre reagendamento:** o evento "agendamento cancelado" é consumido pela 0017 (R13); a 0011 não conhece a solicitação.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O agendamento guarda cliente, profissional, início e fim (UTC), status, observações opcionais (até 300 caracteres) e origem | Must | Given dados válidos, When cria, Then o agendamento existe com status Agendado; Given observações acima de 300 caracteres, Then recebe 422 |
| R2 | Cada item de serviço guarda nome, preço em centavos, duração e tempo adicional do momento da criação | Must | Given um serviço alterado depois, When consulta o agendamento, Then os valores do item não mudaram |
| R3 | O fim é o início mais a soma das durações dos serviços mais o tempo adicional (o maior entre os serviços escolhidos) aplicado uma vez ao final (decidido) | Must | Given serviços de 30 e 20 minutos e adicional de 10, When cria às 10:00, Then o fim é 11:00 |
| R4 | Uma restrição de exclusão no banco impede sobreposição de agendamentos do mesmo profissional, exceto os Cancelados | Must | Given um agendamento 10:00–10:30, When tenta criar outro 10:15–10:45 para o mesmo profissional, Then o banco recusa e a API devolve 409; Given o primeiro Cancelado, Then cria; Given o primeiro 10:00–10:30, When cria outro 10:30–11:00, Then é aceito (intervalos semiabertos) |
| R5 | Duas criações simultâneas no mesmo horário e profissional resultam em exatamente uma criada e uma recusada | Must | Given duas requisições concorrentes, When executam, Then uma recebe 201 e a outra 409 |
| R6 | A criação exige cliente ativo, profissional ativo que execute todos os serviços (ativos) e horário dentro da jornada, sem folga, ausência, férias nem bloqueio (0008) | Must | Given profissional em folga, When cria nesse dia, Then recebe 422 no formato padrão; Given serviço que ele não executa, Then 422 |
| R7 | O cancelamento passa Agendado ou Confirmado a Cancelado e libera o horário; o cancelamento feito pelo administrador aceita motivo opcional (texto curto, guardado no agendamento e lido só pelo administrador: não é exibido ao cliente nem enviado na notificação) | Must | Given um Agendado, When cancela, Then o horário volta a aceitar outro agendamento; Given um motivo informado pelo administrador, When o administrador consulta, Then o motivo consta; Given o mesmo agendamento, When o cliente (dono) o consulta, Then a resposta não traz o motivo; Given um cancelamento sem motivo, Then é aceito; Given um Concluído, When cancela, Then recebe 422 |
| R8 | O cliente cancela apenas o próprio agendamento e até 2 horas antes do início; o administrador cancela antes do horário de início; o barbeiro não cancela | Must | Given 90 minutos antes, When o cliente cancela, Then recebe 422; Given o administrador antes do início, Then cancela; Given o administrador após o horário de início, Then recebe 422; Given um barbeiro, Then recebe 403; Given o agendamento de outro cliente, When o cliente cancela, Then recebe 403 |
| R9 | Cada mudança de status é registrada com status anterior, novo, ator e instante | Must | Given um cancelamento, When consulta o histórico, Then há o registro com o ator |
| R10 | Criação e cancelamento publicam eventos de domínio (agendamento criado, agendamento cancelado), gravados em uma tabela de eventos na mesma transação do dado, e geram auditoria quando feitos pelo administrador | Must | Given uma criação pelo administrador, When a transação confirma, Then o evento está gravado e há registro de auditoria sem dados pessoais; Given a transação desfeita, Then nenhum evento existe |
| R11 | O administrador consulta todos os agendamentos da barbearia; o barbeiro, os seus; o cliente, os seus; listagem por período, profissional, cliente, serviço e status, com ordenação crescente ou decrescente por início e paginação (convenção da 0006), para atender as telas das specs seguintes; a resposta ao barbeiro traz do cliente apenas o nome (sem CPF, e-mail, telefone nem data de nascimento) | Must | Given um barbeiro, When lista, Then vê só os agendamentos dele e, do cliente, só o nome; Given um cliente, Then só os dele; Given um barbeiro sem profissional associado (0007), Then recebe coleção vazia; Given o filtro por status e a ordem decrescente, When lista, Then recebe o recorte ordenado |
| R12 | Dados isolados por barbearia com RLS | Must | Given agendamentos em A e B, When A lista, Then não vê os de B |
| R13 | A criação aceita uma chave de idempotência enviada pelo cliente da API: a repetição da mesma chave não cria outro agendamento e devolve o resultado da primeira | Must | Given duas requisições com a mesma chave e o mesmo conteúdo, When executam, Then existe um só agendamento e a segunda devolve o mesmo resultado (sem 409 contra si mesma) |

## Contratos de dados
Tabelas novas (português, `snake_case`, todas com `tenant_id` e RLS): `agendamento` (cliente_id, profissional_id, inicio, fim em UTC, status, observacoes ≤300, origem, motivo_cancelamento, chave_idempotencia); `agendamento_item` (nome, preco_centavos, duracao_min, tempo_adicional_min — snapshot); `agendamento_historico_status` (anterior, novo, ator, instante); `evento_dominio` (tipo, ids, instante, processado_em — só identificadores, sem PII); `chave_idempotencia` ou coluna única `(tenant_id, chave)` com retenção definida no plano. Restrição de exclusão: `EXCLUDE USING gist (profissional_id WITH =, tstzrange(inicio, fim, '[)') WITH &&) WHERE (status <> 'cancelado')` (extensão `btree_gist`), em SQL manual na migration Drizzle (ADR 0009). **PII:** o agendamento guarda só o `cliente_id`; observações e motivo de cancelamento são texto livre potencialmente pessoal: nunca em log, evento, auditoria ou mensagem de erro; retenção do agendamento: A DEFINIR (`DATA.md` §4).

## Integrações
Sem sistema externo. Internas: módulos `servicos`, `profissionais` (jornada/bloqueios, 0008), `clientes` e `identidade-acesso` (auditoria 0005) apenas por contrato público (ADR 0003). Falha: transação única; erro do banco 23P01 (exclusão) mapeado para 409; chave de idempotência repetida devolve o resultado salvo.

## Decisões e premissas
- Decisão (spec/mapa): só Cancelado libera o horário; tempo adicional é o maior, uma vez; cliente pode ter agendamentos sobrepostos em profissionais diferentes; prazo de 2 h é constante; eventos híbridos (tabela transacional + job; SSE em memória após commit).
- Decisão (spec §11): motivo de cancelamento do administrador opcional, invisível ao cliente.
- Premissa (reversível): intervalos semiabertos `[início, fim)`. Impacto: horários oferecidos na 0012.
- Premissa (reversível): cabeçalho `Idempotency-Key` gerado por tentativa; chave guardada por `(tenant_id, conta, chave)` por 24 h (**substituído** pela premissa 7 da Reconciliação: a chave não expira); reuso da chave com conteúdo diferente → 422. Impacto: 0014 e 0015; registrar em `API.md`.
- Premissa (reversível): limite do motivo de cancelamento 200 caracteres; observações do administrador também ≤300.
- Premissa (reversível): a 0011 entrega um publicador com dois efeitos: grava `evento_dominio` na transação e dispara, após o commit, um barramento em memória (consumido pela 0013). O despacho por job (pg-boss) fica para a 0017/0020 (ver Perguntas abertas).
- Dúvida em aberto: divisão da spec (13 Must) — fatias do plano já a quebram em 6; sem novo PR.

## Abordagem
1. Escrever a migration Drizzle das 5 tabelas, as políticas RLS e a restrição de exclusão (SQL manual), testada em PostgreSQL real.
2. Implementar o domínio com TDD: cálculo do fim, itens com snapshot, estados e regras de cancelamento (prazo, papel), sem dependência de framework.
3. Implementar o caso de uso "criar agendamento" (validações R6 via contratos públicos de `profissionais`/`servicos`/`clientes`, idempotência, mapeamento do 23P01 para 409).
4. Implementar "cancelar" e histórico de status, eventos e auditoria na mesma transação.
5. Implementar a listagem/consulta com filtros, ordenação, paginação e a projeção reduzida para barbeiro e cliente.
6. Gerar OpenAPI, registrar rotas em `API.md` e modelo em `DATA.md`, ADR da restrição e dos eventos.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: migration com `agendamento`+`agendamento_item`+restrição de exclusão; `POST /v1/agendamentos` do administrador com profissional e horário explícitos, cálculo do fim e 409 em sobreposição | R1, R3, R4 | Unitário (TDD): fim com serviços 30+20 e adicional 10; integração (PostgreSQL real): sobreposição recusada, intervalos semiabertos, Cancelado libera; E2E API Playwright: criar e conflito | feita |
| 2 | Snapshot e concorrência | R2, R5 | Integração: alterar serviço não muda o item; duas criações simultâneas (Promise.all) → 201 e 409 | feita |
| 3 | Validações de criação e permissões de criação | R6, R1 (422 observações), R12 | Integração: folga/ausência/férias/bloqueio → 422, serviço não executado → 422, cliente/profissional inativo; barbeiro 403; cliente só para si; teste de isolamento A×B | feita |
| 4 | Idempotência da criação | R13 | Integração: mesma chave+conteúdo → um só registro e mesma resposta; chave com conteúdo diferente → 422; E2E de repetição | feita |
| 5 | Cancelamento, histórico, motivo | R7, R8, R9 | Unitário: matriz papel×prazo×status; integração: 90 min → 422, administrador após início → 422, barbeiro 403, alheio 403, repetição idempotente (200, sem novo histórico), motivo não vaza ao cliente; E2E API | feita |
| 6 | Eventos transacionais e auditoria | R10 | Integração: evento e auditoria gravados na transação e ausentes no rollback; payload sem PII; E2E API cobre criar→conflito→cancelar | feita |
| 7 | Consulta e listagem por papel | R11, R12 | Integração: filtros (período, profissional, cliente, serviço, status), ordem, paginação; barbeiro só os seus e só o nome do cliente; barbeiro sem profissional → vazio; RLS A×B | feita |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{domain,application,infrastructure,presentation}/` — entidade, casos de uso, repositório Drizzle, controller
- `apps/api/src/modules/agendamentos/infrastructure/migrations/` (ou pasta de migrations definida pela 0001) — SQL manual da restrição e RLS
- `apps/api/src/shared/eventos/` (nome a confirmar) — tabela `evento_dominio` e gravador transacional, reutilizados por 0013, 0014, 0017, 0019, 0020
- contratos públicos em `profissionais`, `servicos`, `clientes` (consulta de jornada, serviços executados, ativos) — leitura apenas
- `apps/api/test/` e `e2e/api/` — integração e E2E Playwright
- `.docs/DATA.md`, `.docs/API.md`, `.docs/SECURITY.md` §6 — modelo, rotas, auditoria
- `.adrs/NNNN-agendamentos-restricao-exclusao-e-eventos.md`

## Testes
- Unitário: domínio (fim, estados, prazo de cancelamento por papel).
- Integração: PostgreSQL real em contêiner — restrição, concorrência, RLS, idempotência, eventos/rollback.
- E2E: Playwright (API) — criar, conflito, cancelar, permissões.
- Manual: consulta ao OpenAPI gerado e conferência de `problem+json` nos erros (checklist API de `QA.md` §5).

## Riscos e rollback
- Risco: restrição de exclusão exige `btree_gist` e SQL manual no Drizzle → testar a migration do zero e com dados.
- Risco: clock/fuso nos prazos de 2 h → relógio injetável (TESTING §4).
- Risco: vazamento de observações/motivo em log → teste de log estruturado.
- Rollback: migration reversível (drop das 5 tabelas e das políticas) enquanto não há dados reais; revert do PR.

## Critério de pronto

Evidências de 2026-12-23. Contagens finais de teste informadas na aprovação do Tester: 879 unitários e de app (740 na API, 39 web, 31 cliente-api, 69 mobile) e 435 de integração.

- [x] R1–R13 e os 8 critérios da §6 da spec verificados por teste (unitário, app, integração e E2E).
- [x] Testes obrigatórios de `TESTING.md` §5 (isolamento, conflito de agenda) na suíte: integração, grupos "sobreposição", "concorrência" e "grants, RLS e chaves estrangeiras".
- [x] Gates de `QA.md` §3 passando: `lint`, `format:check`, `typecheck`, `build`, `test` (740 API, 39 web, 31 cliente-api, 69 mobile), `test:integration` (435), `deps:verificar`, `verificar:contrato` e `test:e2e` (193).
- [x] `DATA.md` (§13), `API.md` (rotas, `Idempotency-Key`, lacuna da janela do cliente), `SECURITY.md` (matriz e §6), `COMPLIANCE.md`, `ARCHITECTURE.md`, `AGENTS.md`, `QA.md` e `TESTING.md` atualizados.
- [x] ADR 0033 (`proposto`) criado; reversão das migrations `0014` e `0015` exercitada em contêiner descartável.
- [x] Sem PII em log, evento, auditoria ou erro: sentinelas em `agendamentos.app.spec.ts` (inclusive no 500) e na integração (evento e auditoria).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Resolvida (2026-12-23) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Resolvida (2026-12-23) | Bruno Lucildo |
| Nome do cabeçalho e retenção da chave de idempotência | `API.md`, 0014/0015 | Não (premissa acima) | Bruno Lucildo |
| Retenção de `evento_dominio` processado (definida no plano da 0020) | operação | Não | Bruno Lucildo |
| Retenção de agendamentos e observações (LGPD) | `DATA.md` §4 | Não | Bruno Lucildo |
