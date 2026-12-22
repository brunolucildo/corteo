# Plano — Núcleo do agendamento

- **Status:** rascunho
- **Slug:** agendamentos-nucleo
- **Spec:** `.specs/0011-agendamentos-nucleo.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos (spec habilitadora; mapa em `.plans/fase-2-agendamentos-breakdown.md`)
- **Branch sugerida:** feat/0011-agendamentos-nucleo
- **Depende de (planos):** planos da Fase 1: 0005-identidade-vinculos-papeis, 0006-servicos-cadastro, 0007-profissionais-cadastro, 0008-profissionais-horarios, 0009-clientes-cadastro (e, por eles, 0001 e 0002)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: comandos de gate A DEFINIR (0001); validação do Advisor pendente.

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
- Premissa (reversível): cabeçalho `Idempotency-Key` gerado por tentativa; chave guardada por `(tenant_id, conta, chave)` por 24 h; reuso da chave com conteúdo diferente → 422. Impacto: 0014 e 0015; registrar em `API.md`.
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
| 1 | Caminho mais fino: migration com `agendamento`+`agendamento_item`+restrição de exclusão; `POST /v1/agendamentos` do administrador com profissional e horário explícitos, cálculo do fim e 409 em sobreposição | R1, R3, R4 | Unitário (TDD): fim com serviços 30+20 e adicional 10; integração (PostgreSQL real): sobreposição recusada, intervalos semiabertos, Cancelado libera; E2E API Playwright: criar e conflito | pendente |
| 2 | Snapshot e concorrência | R2, R5 | Integração: alterar serviço não muda o item; duas criações simultâneas (Promise.all) → 201 e 409 | pendente |
| 3 | Validações de criação e permissões de criação | R6, R1 (422 observações), R12 | Integração: folga/ausência/férias/bloqueio → 422, serviço não executado → 422, cliente/profissional inativo; barbeiro 403; cliente só para si; teste de isolamento A×B | pendente |
| 4 | Idempotência da criação | R13 | Integração: mesma chave+conteúdo → um só registro e mesma resposta; chave com conteúdo diferente → 422; E2E de repetição | pendente |
| 5 | Cancelamento, histórico, motivo | R7, R8, R9 | Unitário: matriz papel×prazo×status; integração: 90 min → 422, administrador após início → 422, barbeiro 403, alheio 403, repetição idempotente (200, sem novo histórico), motivo não vaza ao cliente; E2E API | pendente |
| 6 | Eventos transacionais e auditoria | R10 | Integração: evento e auditoria gravados na transação e ausentes no rollback; payload sem PII; E2E API cobre criar→conflito→cancelar | pendente |
| 7 | Consulta e listagem por papel | R11, R12 | Integração: filtros (período, profissional, cliente, serviço, status), ordem, paginação; barbeiro só os seus e só o nome do cliente; barbeiro sem profissional → vazio; RLS A×B | pendente |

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
- [ ] R1–R13 e os 8 critérios da §6 da spec verificados por teste.
- [ ] Testes obrigatórios de `TESTING.md` §5 (isolamento, conflito de agenda) na suíte.
- [ ] Gates de `QA.md` §3 passando (comandos A DEFINIR na 0001).
- [ ] `DATA.md` (modelo), `API.md` (rotas, `Idempotency-Key`, catálogo de eventos) e `SECURITY.md` §6 atualizados.
- [ ] ADR da restrição de exclusão/eventos criado.
- [ ] Sem PII em log, evento, auditoria ou erro.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Nome do cabeçalho e retenção da chave de idempotência | `API.md`, 0014/0015 | Não (premissa acima) | Bruno Lucildo |
| Retenção de `evento_dominio` processado (definida no plano da 0020) | operação | Não | Bruno Lucildo |
| Retenção de agendamentos e observações (LGPD) | `DATA.md` §4 | Não | Bruno Lucildo |
