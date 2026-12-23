# Plano — Horários disponíveis

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** agendamentos-disponibilidade
- **Spec:** `.specs/0012-agendamentos-disponibilidade.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0012-agendamentos-disponibilidade
- **Depende de (planos):** 0011-agendamentos-nucleo-plan (e 0006-servicos-cadastro-plan, 0008-profissionais-horarios-plan da Fase 1)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante. Os bloqueios do plano estão resolvidos: os gates existem (`QA.md` §3) e o Advisor validou o plano em 2026-12-23.

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

### 1. Veredito
**Aprovado com correções; nenhum bloqueante (RULES §8).** Com as correções da §3, o plano vai a `pronto para implementar` e a spec a `pronta`. Este parecer prevalece sobre as seções antigas do plano.

- **Bloqueios antigos vencidos:** os gates existem (`QA.md` §3) e este é o parecer pendente.
- **Dependência nova: nenhuma.** Fuso só por `Intl` (`shared/fuso.ts`).
- **Migration aditiva:** coluna com `DEFAULT 15`, prevista na spec. Não é destrutiva.
- **R1 pede 422, mas o módulo `servicos` responde 400 para número inválido.** Não bloqueia: o critério da spec é explícito e vale só para o campo novo (§4.1). Citar no PR.
- **Vira bloqueante se** for preciso alterar agendamentos existentes ou mudar a matriz de papéis.

Limite: li código e documentos; não executei testes nem `EXPLAIN`.

### 2. Premissas (não confirmadas, reversíveis)
1. **Âncora:** início de cada faixa da jornada, com faixas contíguas unidas antes (como no ADR 0030). Intervalo e bloqueio removem inícios, mas não deslocam a grade.
2. **A criação não exige a grade.** 0014 R6 e 0017 R5 listam as regras de criação sem citá-la, e o critério da §6 só vai num sentido (todo oferecido é aceito). Um cliente que chame a API direto pode marcar 10:07. **Destacar ao responsável.**
3. **Janela do cliente:** `agora + 1 h <= inicio <= agora + 7 × 24 h`, limites inclusos. Na consulta, data local depois de hoje+7 é 422; no próprio dia hoje+7, só saem inícios até o limite por instante.
4. **Passado:** data anterior a hoje é 422 para todos. Hoje, só saem inícios `> agora`.
5. **Barbeiro** consulta sem a janela do cliente e continua sem criar (403).
6. **Próximo dia:** cliente, do dia seguinte ao consultado até hoje+7; administrador e barbeiro, os 7 dias seguintes ao consultado. Sem achado, `null`.
7. **"Qualquer" sem ninguém que execute tudo:** a consulta devolve 200 com lista vazia; a criação, 422.
8. **Carga do dia:** agendamentos não cancelados (inclui `cliente_ausente`) com início na data local do horário pedido. É lida sem trava: dois pedidos simultâneos podem ver a mesma carga.
9. **Cliente sem cadastro ou inativo** recebe 422 na consulta. O administrador não informa cliente na consulta; a criação confere.
10. **Barbearia inativa** é 403 pela guarda, antes do caso de uso (decisão da 0002).

### 3. Correções ao plano
1. **Coluna `intervalo_inicio_minutos`** (API `intervaloInicioMinutos`), não `intervalo_inicio_min`: é o padrão da 0006.
2. **Falta `GRANT UPDATE ("intervalo_inicio_minutos")` a `corteo_app`.** O `UPDATE` de `servico` é por coluna; sem o grant, editar o campo falha.
3. **Índice já existe** (`agendamento_profissional_idx`): não criar outro.
4. **`profissionalId` omitido continua 400** (há teste). "Qualquer" é o literal `profissionalId: "qualquer"`, na consulta e na criação.
5. **Retirar "profissional atribuível" da consulta:** a escolha só ocorre na criação, e prometer um nome enganaria.
6. **"Função única" é inviável ao pé da letra:** a criação não lista horários. Compartilhar as peças: `calcularFim`, `intervaloCabeNasJanelas` e a nova função da janela.
7. **A janela do cliente quebra testes da 0011** (mudança legítima, feita pelo Tester com justificativa):
   - E2E `agendamentos.spec.ts`: `DIA` é hoje+7 às 10:00 e há criação por cliente. Antes das 10:00 cairia fora da janela, isto é, **passaria ou falharia conforme a hora**. Usar hoje+2 e hoje+3.
   - `agendamentos.app.spec.ts` e integração: `AGORA` é 2026-12-22 e o dia é 2027-01-11 (20 dias). Aproximar o relógio fixo nos casos de cliente.
8. **`packages/cliente-api`:** 422 cai em `indisponivel` (`classificarErro`). Mapear para `validacao`, senão o formulário mostra "servidor indisponível".
9. **Rota:** declarar `horarios-disponiveis` **antes** de `:id`, senão é lida como id e dá 404.
10. **ADR é obrigatório** (contrato, modelo e regra de grade): ADR 0034 `proposto`.

### 4. Decisões técnicas

#### 4.1 Serviço
- Migration `0016`: `integer NOT NULL DEFAULT 15`, `CHECK (intervalo_inicio_minutos > 0)`, o grant, snapshot, `when` maior que 1798051176258 no `_journal.json` e reversão exercitada em `REVERSAO.md`.
- Domínio: inteiro de 1 a 1440. Na criação é opcional (ausente = 15); `null` é inválido.
- Só este campo inválido: 422 com `erros`. Junto com outro campo inválido: 400 com todos.
- Incluir o campo no `select` de `atual` em `AlteracaoServicoPostgres`; sem isso, todo envio parece mudança e altera `atualizadoEm`.

#### 4.2 Grade e horário de verão
Função pura em `agendamentos/domain/disponibilidade/`.
- Passos em **minutos locais** desde a âncora, convertidos por `primeiroInstante`.
- **Descartar** a hora inexistente (`minutoLocal(instante)` diferente do pedido); senão surge um início fora da grade ou duplicado.
- Hora repetida: só a primeira ocorrência.
- Duração em tempo real decorrido (`calcularFim`). Comparar instantes, nunca `HH:MM`.
- Um início vale se `[inicio, fim)` cabe nas janelas, não cruza ocupação e respeita passado e janela do cliente.
- Intervalo = maior entre os serviços; ocupação = soma das durações + **maior** adicional.

#### 4.3 Contratos entre módulos (com `tx`, sem trava na consulta)

| Módulo | Acrescentar |
| --- | --- |
| `servicos` | `lerParaConsulta(ids)`: ativos com duração, adicional e intervalo. **Tipo próprio:** `ServicoParaAgendar` é copiado para os itens |
| `profissionais` | `candidatos(servicoIds)`: ativos que executam todos, por `criado_em, id`; `horariosDe(ids, de, ate)`: âncoras e janelas por profissional e data |
| `agendamentos` (repositório) | `ocupacoes(ids, de, ate, exceto?)`: só profissional, início e fim; `cargaDoDia(ids, de, ate)` |

#### 4.4 Desempenho
- **Leitura em lote** (`inArray`) de jornada, intervalos, folgas, ausências, bloqueios e ocupações. A leitura atual faz 5 consultas por profissional; em lote são cerca de 6 no total. `ler` passa a delegar ao lote, sem duplicar a regra.
- Ocupações: limitar `inicio` dos **dois** lados (nada cruza a meia-noite; usar folga de 48 h) para aproveitar o índice.
- Evitar `tstzrange &&` na consulta: sob RLS, operador não `leakproof` pode não usar o índice. Conferir com `EXPLAIN` como `corteo_app`.
- Próximo dia: uma leitura para o período e cálculo que para no primeiro início livre.
- Com passo de 1 minuto são até 1440 conversões `Intl` por profissional e dia: calcular a grade uma vez por âncora e data. Medir com 20 profissionais e registrar o número.

#### 4.5 Criação com "qualquer profissional"
1. **Transação de leitura:** cliente, serviços, passado, janela e candidatos livres, ordenados por carga, `criado_em`, `id`.
2. **Uma transação nova por candidato**, com o fluxo atual completo (trava da chave, busca da chave, travas, regras, inserção). O `23P01` aborta a transação e o executor não aceita savepoint (ADR 0033).
3. **Passa ao próximo** em conflito ou quando o motivo é do profissional (desativado, folga nova, deixou de executar): usar subclasse de `RegraVioladaError`. Cliente, serviço, passado e janela encerram na hora.
4. **Fim da lista:** ninguém executa, ou todos fora do horário configurado, 422; ocupados ou corrida perdida, 409.

- **Idempotência:** o resumo guarda `"qualquer"`, nunca o profissional atribuído. A chave é buscada **antes** da etapa 1 e em cada tentativa; a repetição devolve o mesmo agendamento mesmo com o horário já ocupado ou vencido.
- Evento e auditoria só na transação que confirmou; publicar uma vez.
- A janela do cliente é conferida em `gravar`, com o relógio lido **depois das travas**. Vale também para profissional escolhido e encerra a lacuna da 0011.

#### 4.6 Rota
`GET /v1/agendamentos/horarios-disponiveis?data&servicoIds&profissionalId&desconsiderarAgendamentoId`, três papéis, `no-store`.
- `servicoIds` por vírgula, de 1 a 20 (parâmetro repetido é 400, ADR 0028).
- Resposta: `{ data, fuso, inicios: [{ inicio, hora }], proximoDiaDisponivel }`, com `inicio` em UTC e `hora` em `HH:MM` da barbearia (a 0015 exige o fuso da barbearia no aparelho).
- **400** malformado. **422** passado, janela, inativo ou inexistente (mensagem única), serviço não executado.

| | Cliente | Barbeiro | Administrador |
| --- | --- | --- | --- |
| Inícios livres | de 1 h a 7 dias | qualquer data futura | qualquer data futura |
| Desconsiderar agendamento | só o seu (alheio 403) | 403 | qualquer um |
| Criar | só para si, na janela | 403 | sem janela, nunca no passado |

Agendamento inexistente ou de outra barbearia: 404. A resposta nunca traz cliente, agendamento, causa da indisponibilidade nem quem está livre.

#### 4.7 Web, app e documentos
- **Web: sim, mínimo.** Campo "Intervalo dos horários de início (minutos)" no formulário do serviço, inicial 15 (`dados-servico.ts`, `formulario-servico.tsx`). Sem tela nova.
- **App: nada** (telas na 0015); só o cliente gerado muda.
- **Documentos:** `API.md` (remover a lacuna temporária), `DATA.md`, `SECURITY.md` (matriz), `BUSINESS.md` §6.1 (1 h de antecedência), `ARCHITECTURE.md`, `AGENTS.md`, `QA.md`, ADR 0034.
- **Avisos às próximas:** a 0015 deve reconsultar também em 422 (o início pode vencer entre ver e confirmar). A consulta usa a duração **atual** e recusa serviço inativo; 0014 e 0017 precisam tratar itens mantidos.

### 5. Fatias

Fatias 1 a 6 **feitas** em 2026-12-23.

| # | Fatia | Requisitos | Testes |
| --- | --- | --- | --- |
| 1 | Campo no serviço: migration, API, cliente gerado, 422 e web | R1 | Unitário: 1, 1440, 0, -1, 1,5, `null`, ausente = 15. Integração: grant de `UPDATE` como `corteo_app`, linhas antigas = 15, envio igual não muda `atualizadoEm`. App: 422, 400 misto, barbeiro 403. E2E web: editar para 60 e reabrir |
| 2 | Janela do cliente na criação e ajuste dos testes da 0011 | R5 | Unitário: 59 min, 1 h exata, 7 d exatos, 7 d + 1 min. Integração (`RelogioFixo`): cliente 422; administrador com 30 min e 20 dias passa; passado 422; repetição idempotente fora da janela devolve o existente. E2E: cliente além de 7 dias 422 |
| 3 | Consulta de um profissional: grade, exceções, ocupação e papéis | R2 a R5, R9, R10 | Unitário: 09–18 com intervalo 12–13 (09:00–11:30 e 13:00–17:30); 09:30 com passo 60; bloqueio não desloca; 15 e 60 = 60; adicional; faixas contíguas; salto e hora repetida (America/New_York, 14/03 e 07/11/2027). Integração: folga, ausência, bloqueio, 10:00–10:30, cancelado libera, inativos, A×B. App: 400 x 422, rota não capturada por `:id`. E2E: consulta |
| 4 | "Qualquer profissional" | R6 a R8 | Unitário: união, ordem, quais erros passam ao próximo. Integração: menor carga, empate por cadastro, cancelado não conta, virada do dia local, **corrida real** (duas criações, dois profissionais, dois 201; terceira 409), candidato com folga entre as etapas, repetição em sequência e simultânea com um só registro e evento. E2E: criar com "qualquer" |
| 5 | Desconsiderar agendamento e próximo dia | R11, R2 | Integração: 10:15 liberado para administrador e dono; não dono 403; barbeiro 403; outra barbearia 404; próximo dia dentro da janela, ausente e com férias |
| 6 | Coerência, desempenho e fechamento | R3, R10 | Integração: **todo** início oferecido é aceito (relógio fixo, vários cenários, cancelando entre um e outro); número de consultas não cresce com profissionais; `EXPLAIN`. E2E completo. Documentos e ADR 0034 |

**E2E:** datas sempre relativas a hoje no fuso da barbearia (hoje+2), jornada em todos os dias da semana e nenhum caso que dependa da hora da execução. Limites exatos e horário de verão ficam em unitário e integração, com relógio fixo.

### 6. Riscos
- **Muitos candidatos disputados:** cada tentativa pode esperar até 2 s pela trava e virar 503; repetir com a mesma chave é seguro.
- **Rollback:** reverter o código antes da coluna; perde-se só o intervalo configurado.

## Contexto
A disponibilidade **configurada** (jornada, intervalos, folgas, férias, ausências, bloqueios) existe na 0008; os agendamentos, na 0011. Falta subtrair uma da outra, oferecer inícios espaçados pelo **intervalo de início do serviço** e escolher o profissional em "qualquer profissional". A validação final é sempre do servidor na criação (409, ADR 0009).

## Objetivo
`GET /v1/agendamentos/horarios-disponiveis` devolve inícios livres coerentes com o que a criação aceita; a criação aceita "qualquer profissional" e atribui quem tem menos atendimentos no dia; o serviço ganha o campo de intervalo de início (padrão 15).

## Não-objetivos
Modelo do agendamento, restrição e cancelamento (0011); jornada e exceções (0008); atualização ao vivo (0013); telas (0014, 0015); limite de agendamentos por cliente (backlog).

## Usuários e permissões
Consulta: qualquer vínculo ativo da barbearia (R10). Edição do intervalo de início: só administrador (barbeiro 403). Parâmetro de agendamento a desconsiderar: só administrador e dono do agendamento. Cliente: janela de 1 h a 7 dias; administrador sem esse limite, nunca no passado. Isolamento por RLS.

## Fluxos e estados
- **Caminho feliz:** escolhe serviços e profissional (ou qualquer) → consulta a data → recebe inícios → cria com um deles.
- **Vazio:** lista vazia com indicação do próximo dia com disponibilidade dentro da janela (se houver).
- **Carregando:** não se aplica à API.
- **Erro:** serviço/profissional/cliente/barbearia inativo (422), data fora da janela (422), profissional que não executa o serviço; sempre `problem+json`.
- **Sucesso parcial:** horário oferecido que vira conflito na confirmação → 409 e a tela reconsulta.
- **Cancelamento/retry:** consulta idempotente, sem efeito colateral.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O serviço ganha o campo intervalo de início em minutos inteiros (padrão 15), editável somente pelo administrador | Must | Given um serviço, When o administrador define 60, Then os inícios oferecidos para ele são de hora em hora; Given 0, negativo ou não inteiro, Then recebe 422; Given um barbeiro, When tenta editar, Then recebe 403 |
| R2 | A consulta de horários recebe serviços, data e profissional (ou "qualquer") e devolve inícios livres | Must | Given dois serviços e um profissional, When consulta um dia útil, Then recebe apenas inícios em que cabe a duração total, com o tempo adicional |
| R3 | O início oferecido respeita a jornada, intervalos, folgas, férias, ausências e bloqueios (0008) e os agendamentos não cancelados (0011) | Must | Given um agendamento às 10:00–10:30, When consulta, Then nenhum início sobrepõe esse intervalo |
| R4 | Com vários serviços, o intervalo de início aplicado é o maior entre eles (decidido) e a duração é a soma mais o tempo adicional da 0011 | Must | Given serviços com intervalos 15 e 60, When consulta, Then os inícios são de hora em hora |
| R5 | Para o cliente, só há horários a partir de 1 hora à frente e até 7 dias à frente, no fuso da barbearia; nenhum horário no passado nem com menos de 1 hora de antecedência; a criação pelo cliente aplica a mesma janela; ninguém consulta nem cria no passado | Must | Given uma data além de 7 dias à frente, When o cliente consulta, Then recebe 422 `problem+json` de janela; Given 30 minutos para um horário, When o cliente consulta, Then ele não é oferecido; Given o cliente cria para daqui a 30 minutos ou além de 7 dias, Then recebe 422; Given o administrador, Then consulta e cria além de 7 dias e com menos de 1 hora, mas nunca no passado (422) |
| R6 | Em "qualquer profissional", só entram profissionais ativos que executam todos os serviços escolhidos; um início é oferecido se ao menos um deles estiver livre | Must | Given um profissional que não executa um dos serviços, When consulta "qualquer", Then os horários dele não aparecem; Given só o profissional B livre às 10:00, When consulta "qualquer", Then 10:00 é oferecido |
| R7 | Ao criar com "qualquer profissional", o servidor escolhe quem tem menos atendimentos naquele dia; empate pela ordem de cadastro; se perder a corrida, tenta o próximo candidato | Must | Given dois profissionais livres e um com mais atendimentos, When cria, Then é atribuído ao de menos atendimentos; Given conflito, Then tenta o seguinte |
| R8 | A resposta de criação informa o profissional atribuído | Must | Given "qualquer", When cria, Then a resposta traz o profissional |
| R9 | Nenhum horário é oferecido para cliente, serviço, profissional ou barbearia inativos | Must | Given um serviço desativado, When consulta, Then recebe 422 |
| R10 | Dados isolados por barbearia; consulta liberada a qualquer vínculo ativo | Must | Given outra barbearia, When consulta, Then só vê a própria |
| R11 | A consulta aceita, opcionalmente, o identificador de um agendamento a desconsiderar, para edição, troca de profissional (0014) e solicitação de reagendamento (0017); só vale para o administrador e para o dono do agendamento | Must | Given um agendamento 10:00–10:30, When o administrador consulta com esse agendamento desconsiderado, Then 10:15 é oferecido; Given um cliente que não é o dono, When informa o agendamento, Then recebe 403 |

## Contratos de dados
Alteração aditiva: `servico.intervalo_inicio_min` (inteiro > 0, padrão 15, migration retrocompatível). Sem tabela nova: a consulta lê jornada/exceções (0008) e agendamentos (0011) por contratos públicos. Resposta: lista de inícios (ISO com fuso da barbearia), `proximo_dia_disponivel` opcional, profissional atribuível quando "qualquer" (identificadores e nome de exibição, sem PII). Criação ganha `profissional_id` opcional/`qualquer`. Índice por `(tenant_id, profissional_id, inicio)` a medir. Sem PII nova.

## Integrações
Sem sistema externo. Módulos `servicos`, `profissionais` (jornada e serviços executados) e `agendamentos`, por contrato público. Falha: candidato perde a corrida (23P01) → próximo candidato; esgotados → 409.

## Decisões e premissas
- Decisão (spec): maior intervalo de início com vários serviços; padrão 15; antecedência mínima 1 h (constante); "atendimentos no dia" = agendamentos não cancelados na data local da barbearia; administrador sem limite de 7 dias, nunca no passado.
- Premissa (reversível, default da spec): grade ancorada no início de cada faixa da jornada do dia (não do relógio nem do fim de bloqueio). Impacto: horários oferecidos com jornada em 09:30 e intervalo 60.
- Premissa (reversível): janela do cliente por instante (agora+1 h até agora+7 d); "oitavo dia" = data posterior a hoje+7.
- Premissa (reversível): o intervalo ocupado inteiro (com adicional) precisa caber numa janela livre da 0008.
- Premissa (reversível): a função de domínio de disponibilidade é única e usada pela consulta e pela validação da criação (evita divergência).
- Dúvida em aberto: desempenho com muitos profissionais (medir antes de otimizar) — não bloqueante.

## Abordagem
1. Migration do campo `intervalo_inicio_min` e extensão do módulo `servicos` (DTO, validação, permissão de administrador).
2. Escrever a função de domínio `calcularInicios` com TDD (matriz jornada × intervalos × exceções × agendamentos × intervalo de início × tempo adicional).
3. Implementar o caso de uso de consulta e o endpoint com janela por papel e parâmetro de desconsiderar.
4. Implementar a escolha automática (contagem no dia, empate por ordem de cadastro, retry no próximo candidato) e estender a criação da 0011.
5. Reutilizar a mesma função de domínio na validação da criação; teste de coerência consulta × criação.
6. Atualizar `API.md` e OpenAPI; E2E de API.

## Fatias de implementação

Substituída pelas 6 fatias da reconciliação (§5); o conteúdo foi entregue.
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: consulta de um profissional e um serviço, um dia, sem exceções, com intervalo 15 | R2, R3 | Unitário (TDD): jornada 09–18, intervalo 12–13, serviço 30 min → inícios 09:00–11:30 e 13:00–17:30; integração com agendamento 10:00–10:30 não oferece sobreposição; E2E API: consulta simples | feita |
| 2 | Campo de intervalo de início no serviço e regra do maior | R1, R4 | Integração: 60 → horários de hora em hora; 0/negativo/não inteiro → 422; barbeiro 403; migration retrocompatível; unitário: serviços 15 e 60 → 60 | feita |
| 3 | Exceções da 0008 e duração total com adicional | R2, R3 | Unitário/integração: folga, férias, ausência, bloqueio e intervalo removem janelas; dois serviços + adicional; âncora da grade | feita |
| 4 | Janela do cliente e do administrador, aplicada também na criação | R5, R9 | Integração: >7 d → 422; 30 min → não oferecido; criação do cliente em 30 min/além de 7 d → 422; administrador >7 d e <1 h OK, passado → 422; entidades inativas → 422 | feita |
| 5 | "Qualquer profissional": consulta e criação | R6, R7, R8 | Unitário: união dos inícios, filtro por serviços executados; integração: cargas diferentes → atribui ao de menos atendimentos, empate pela ordem de cadastro, corrida perdida tenta o próximo; resposta traz o profissional; E2E API | feita |
| 6 | Desconsiderar agendamento e próximo dia disponível | R11, R2 | Integração: administrador/dono veem 10:15 liberado; cliente não dono 403; dia vazio devolve o próximo dia na janela ou nenhum | feita |
| 7 | Isolamento, coerência consulta×criação e fechamento | R10, R3 | Integração: A×B; propriedade: todo início oferecido é aceito pela criação se nada mudou; E2E API consulta + criação explícita + "qualquer"; docs | feita |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/domain/disponibilidade/` — função pura de cálculo (TDD)
- `apps/api/src/modules/agendamentos/{application,presentation}/` — consulta, escolha de profissional, endpoint
- `apps/api/src/modules/servicos/{domain,application,infrastructure,presentation}/` — campo e permissão
- `apps/api/src/modules/profissionais/` — contrato público de serviços executados/ordem de cadastro (leitura)
- `apps/web` — campo no formulário do serviço (0006), mínimo
- `.docs/API.md`, `.docs/DATA.md` — endpoint e campo
- E2E em `e2e/api/` (Playwright)

## Testes
- Unitário: matriz de disponibilidade (domínio).
- Integração: PostgreSQL real — consulta com agendamentos, janela, "qualquer", RLS.
- E2E: Playwright (API); a web só ganha o campo, com um caso de formulário se a 0006 já tiver E2E.
- Manual: conferir no OpenAPI gerado e no fuso de uma barbearia de teste.

## Riscos e rollback
- Risco: divergência oferta × criação → função única e teste de propriedade.
- Risco: desempenho → consulta de um dia e índice; medir antes de otimizar.
- Risco: altera o serviço da Fase 1 → mudança aditiva com padrão 15.
- Rollback: reverter o PR e a migration (drop da coluna) — sem dependência de dados enquanto a 0014/0015 não existem.

## Critério de pronto
- [x] R1–R11 e os 7 critérios da §6 da spec verificados (unitário, app, integração e E2E).
- [x] Gates de `QA.md` §3 passando; 914 testes unitários e de app, 470 de integração e 197 E2E.
- [x] `API.md`, `DATA.md` e os demais documentos da §4.7 atualizados.
- [x] ADR 0034 (`proposto`) registrado.
- [x] Sem dado pessoal em log.

## Resultado

- **Desempenho:** 20 profissionais, passo de 1 minuto: 21 a 23 ms; 13 consultas. O plano de `ocupacoes` depende das estatísticas da tabela.
- **Desvios:** contratos extras `ProfissionaisDaBarbearia.consultar` e `ClientesDaBarbearia.estaAtivo`; em "qualquer", se todos os candidatos forem recusados durante as tentativas (mesmo por regra, como folga nova), a resposta é `409`; `proximoDiaDisponivel` só vem quando a data não tem inícios.

## Pendências para o PR

1. **Destacar ao responsável:** a criação não exige a grade; um cliente que chame a API direto pode marcar 10:07.
2. **Destacar:** intervalo de início inválido responde `422`, e os demais campos de serviço, `400`.
3. Confirmar as premissas da §2 e aceitar ou não o ADR 0034.
4. Commit, push, abertura do PR e CI remoto (o responsável revisa e mescla).
5. Ao atualizar um ambiente existente, rodar `pnpm db:migrate` (migration `0016`) antes da API nova; no rollback, reverter o código antes da coluna.
6. Próximas specs: a 0015 reconsulta também em `422`; a 0014 e a 0017 tratam serviços mantidos que ficaram inativos ou mudaram de duração.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus): **resolvida** em 2026-12-23 | — | Não | — |
| Comandos dos gates: **resolvido** (`QA.md` §3) | — | Não | — |
| Âncora da grade de inícios (default: início de cada faixa da jornada) | horários oferecidos | Não | Bruno Lucildo |
| Campo na 0006 e filtro por vários serviços: **resolvido** (migration `0016` e `candidatos`) | — | Não | — |
