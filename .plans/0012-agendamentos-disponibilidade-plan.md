# Plano — Horários disponíveis

- **Status:** rascunho
- **Slug:** agendamentos-disponibilidade
- **Spec:** `.specs/0012-agendamentos-disponibilidade.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0012-agendamentos-disponibilidade
- **Depende de (planos):** 0011-agendamentos-nucleo-plan (e 0006-servicos-cadastro-plan, 0008-profissionais-horarios-plan da Fase 1)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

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
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: consulta de um profissional e um serviço, um dia, sem exceções, com intervalo 15 | R2, R3 | Unitário (TDD): jornada 09–18, intervalo 12–13, serviço 30 min → inícios 09:00–11:30 e 13:00–17:30; integração com agendamento 10:00–10:30 não oferece sobreposição; E2E API: consulta simples | pendente |
| 2 | Campo de intervalo de início no serviço e regra do maior | R1, R4 | Integração: 60 → horários de hora em hora; 0/negativo/não inteiro → 422; barbeiro 403; migration retrocompatível; unitário: serviços 15 e 60 → 60 | pendente |
| 3 | Exceções da 0008 e duração total com adicional | R2, R3 | Unitário/integração: folga, férias, ausência, bloqueio e intervalo removem janelas; dois serviços + adicional; âncora da grade | pendente |
| 4 | Janela do cliente e do administrador, aplicada também na criação | R5, R9 | Integração: >7 d → 422; 30 min → não oferecido; criação do cliente em 30 min/além de 7 d → 422; administrador >7 d e <1 h OK, passado → 422; entidades inativas → 422 | pendente |
| 5 | "Qualquer profissional": consulta e criação | R6, R7, R8 | Unitário: união dos inícios, filtro por serviços executados; integração: cargas diferentes → atribui ao de menos atendimentos, empate pela ordem de cadastro, corrida perdida tenta o próximo; resposta traz o profissional; E2E API | pendente |
| 6 | Desconsiderar agendamento e próximo dia disponível | R11, R2 | Integração: administrador/dono veem 10:15 liberado; cliente não dono 403; dia vazio devolve o próximo dia na janela ou nenhum | pendente |
| 7 | Isolamento, coerência consulta×criação e fechamento | R10, R3 | Integração: A×B; propriedade: todo início oferecido é aceito pela criação se nada mudou; E2E API consulta + criação explícita + "qualquer"; docs | pendente |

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
- [ ] R1–R11 e os 7 critérios da §6 da spec verificados.
- [ ] Gates de `QA.md` §3 passando (comandos A DEFINIR na 0001).
- [ ] `API.md` (endpoint, parâmetro de desconsiderar, erros 422/403) e `DATA.md` (campo) atualizados.
- [ ] ADR só se a âncora da grade ou a função única virarem decisão estrutural (avaliar na fatia 3).
- [ ] Sem dado pessoal em log.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Âncora da grade de inícios (default: início de cada faixa da jornada) | horários oferecidos | Não | Bruno Lucildo |
| A 0006 não tem o campo; a 0007 pode não filtrar por vários serviços (divergência do mapa, ajuste pendente) | R6 | Não (resolver na fatia 5 com contrato de `profissionais`) | Bruno Lucildo |
