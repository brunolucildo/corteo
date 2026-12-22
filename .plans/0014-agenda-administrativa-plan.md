# Plano — Agenda administrativa (web)

- **Status:** rascunho
- **Slug:** agenda-administrativa
- **Spec:** `.specs/0014-agenda-administrativa.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0014-agenda-administrativa
- **Depende de (planos):** 0011-agendamentos-nucleo-plan, 0012-agendamentos-disponibilidade-plan, 0013-agendamentos-tempo-real-plan (e planos 0007, 0008, 0009 da Fase 1 para os detalhes e o bloqueio)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

## Contexto
O administrador precisa enxergar e operar toda a agenda pela web sem planilhas. O núcleo (0011), a disponibilidade (0012) e o tempo real (0013) estão prontos; falta a tela e os endpoints administrativos de edição, troca de profissional, aviso de bloqueio sobre agendamentos e contagem mensal. O conflito de horário continua decidido pelo banco.

## Objetivo
O administrador cria, edita, cancela e troca o profissional de agendamentos nas visões dia, semana e mês (geral ou por profissional), vê o histórico no cliente e no profissional, e outra sessão vê as mudanças ao vivo.

## Não-objetivos
Modelo e cancelamento na API (0011); horários disponíveis (0012); decisão de reagendamento (0017); mudança de status do atendimento (0019); dashboard, exportação e relatórios; agenda do barbeiro (0018).

## Usuários e permissões
Somente administradores acessam as telas e os endpoints administrativos (barbeiro 403). Administrador sem limite de 7 dias; cria a qualquer data futura, nunca no passado; edita Agendado ou Confirmado até o início. Isolamento por RLS.

## Fluxos e estados
- **Caminho feliz:** abrir a agenda → visão e filtros → criar, editar ou cancelar → ver a mudança refletida.
- **Vazio:** dia/semana sem agendamentos → estado vazio com "Novo agendamento".
- **Carregando:** esqueleto da grade; botões bloqueados no envio.
- **Erro:** 409 conflito, 422 regra, perda do ao vivo, rede com "Tentar novamente".
- **Sucesso parcial:** edição que troca profissional e horário falha por inteiro se qualquer parte conflitar.
- **Cancelamento/retry:** fechar o formulário descarta, com aviso se houver alterações não salvas.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | A agenda tem visões dia, semana e mês, com navegação entre datas, no fuso da barbearia | Must | Given a visão semanal, When avança uma semana, Then mostra os agendamentos da semana seguinte |
| R2 | A agenda pode ser geral ou de um profissional, com filtros por profissional, serviço e status | Must | Given o filtro por profissional e status, When aplica, Then mostra só os que atendem aos dois |
| R3 | A agenda exibe jornada, intervalos, folgas, férias, ausências e bloqueios do profissional, diferenciando ocupado, livre e indisponível | Must | Given um bloqueio, When abre o dia, Then ele aparece como indisponível |
| R4 | O administrador cria agendamento escolhendo cliente cadastrado (0009), serviços, profissional ou "qualquer" e um horário entre os disponíveis | Must | Given os campos válidos, When confirma, Then o agendamento é criado com status Agendado e aparece na agenda |
| R5 | Conflito de horário recusado pelo servidor aparece com mensagem clara e a lista de horários é recarregada | Must | Given um horário ocupado por outra sessão, When confirma, Then vê "horário indisponível" e a lista atualizada |
| R6 | O administrador edita serviços, profissional, horário e observações de agendamentos Agendado ou Confirmado até o horário de início; itens novos usam os valores vigentes e itens mantidos conservam o valor original; o novo horário segue as regras de criação (jornada, exceções, conflito, nunca no passado) e a consulta de horários desconsidera o próprio agendamento (0012 R11) | Must | Given um item mantido e um novo, When salva, Then o primeiro mantém o preço original e o segundo usa o atual; Given um novo horário que se sobrepõe ao próprio horário atual e está livre, Then é aceito; Given um Em atendimento ou Concluído, When tenta editar, Then recebe 422 |
| R7 | O administrador cancela um agendamento antes do atendimento, com motivo opcional (texto curto, visível só ao administrador; não é exibido ao cliente nem enviado na notificação), e o horário é liberado | Must | Given um Agendado, When cancela, Then o status vira Cancelado e o horário volta a ser oferecido; Given um motivo informado, When o administrador abre o detalhe, Then o vê; Given o cancelamento sem motivo, Then é aceito |
| R8 | O administrador troca o profissional de um agendamento escolhendo entre os livres que executam os serviços | Must | Given um profissional livre, When troca, Then o agendamento muda de profissional sem conflito |
| R9 | Atalho para criar um bloqueio de período na agenda, usando a regra e os endpoints da 0008 | Should | Given a agenda do dia, When cria o bloqueio, Then ele aparece e remove os horários oferecidos; Given um bloqueio que cobre agendamentos existentes, When cria, Then a tela exibe o aviso do R15 listando quais são e os agendamentos permanecem inalterados |
| R10 | O detalhe do cliente (0009) e o do profissional (0007) mostram histórico de agendamentos e atendimentos com paginação | Must | Given um cliente com agendamentos, When abre o detalhe, Then vê o histórico paginado e ordenado do mais recente |
| R11 | A agenda se atualiza ao vivo pelo fluxo da 0013, com reconsulta ao reconectar | Must | Given duas sessões, When uma cria um agendamento, Then a outra o vê sem recarregar |
| R12 | Somente administradores acessam as telas e os endpoints de criação, edição e cancelamento administrativos | Must | Given um barbeiro, When chama a edição, Then recebe 403 |
| R13 | Estados vazio, carregando e erro em todas as telas; acessibilidade AA (foco visível, rótulos, teclado) | Should | Given um dia sem agendamentos, When abre, Then vê o estado vazio com ação de criar |
| R14 | Edição e troca de profissional publicam o evento "agendamento alterado" (só identificadores, gravado na tabela de eventos da 0011 na mesma transação) e geram auditoria sem dados pessoais, como a criação e o cancelamento | Must | Given uma troca de profissional, When a transação confirma, Then há o evento e o registro de auditoria sem valores pessoais; Given a transação desfeita, Then nenhum evento existe |
| R15 | Criar bloqueio, folga, férias ou ausência (endpoints da 0008, estendidos aqui) que cubra agendamentos Agendado ou Confirmado do profissional apenas **avisa**: a resposta lista os agendamentos afetados (identificador e início); o registro é criado mesmo assim e nenhum agendamento é cancelado, movido ou impedido | Must | Given uma folga que cobre dois agendamentos Agendado, When o administrador a cria, Then a folga é criada, a resposta lista os dois e ambos continuam Agendado; Given um bloqueio sem agendamentos no período, Then a resposta não traz aviso; Given um agendamento Cancelado no período, Then ele não consta na lista |
| R16 | O evento "agendamento alterado" (R14) indica se houve mudança de horário ou de profissional (indicadores, sem valores pessoais), para que a 0017 encerre a solicitação de reagendamento pendente (0017 R13, que executa o encerramento; o cancelamento já é coberto pelo evento da 0011); editar só serviços ou observações não indica mudança de horário nem de profissional | Must | Given uma edição que troca o horário, When a transação confirma, Then o evento indica mudança de horário; Given uma troca de profissional, Then o evento indica mudança de profissional; Given uma edição só das observações, Then o evento não indica mudança de horário nem de profissional |

## Contratos de dados
Sem tabela nova; usa `agendamento`, `agendamento_item`, `agendamento_historico_status`, `evento_dominio` (0011). Endpoints novos/estendidos (prefixo `/v1`): `PATCH /agendamentos/{id}` (edição), `POST /agendamentos/{id}/trocar-profissional`, `GET /agendamentos/contagem-por-dia?mes=`, resposta de bloqueio/folga/férias/ausência da 0008 com `agendamentos_afetados[{id, inicio}]`. Evento `agendamento.alterado` com `mudou_horario` e `mudou_profissional` (booleanos). **PII:** listagens administrativas trazem nome do cliente; nunca em log, evento ou auditoria.

## Integrações
Fluxo SSE da 0013 (reconsulta ao reconectar); consulta de horários da 0012 com `desconsiderar_agendamento`; endpoints da 0008. Sem sistema externo. Falha: perda do ao vivo → aviso e recarga manual; 409/422 → mensagens e reconsulta.

## Decisões e premissas
- Decisão (spec): edita Agendado/Confirmado até o início; cria em data futura; visão mensal com contagem por dia; bloqueio sobre agendamentos só avisa; motivo de cancelamento invisível ao cliente; cancelar/trocar profissional/horário encerra a solicitação (executado pela 0017).
- Premissa (reversível, default da spec): a agenda oculta Cancelados por padrão (filtro de status os mostra) e a contagem do mês não os conta.
- Premissa (spec): editar só serviços/observações não encerra a solicitação pendente.
- Premissa (reversível): a grade da agenda é um componente próprio (sem biblioteca de calendário); impacto: dependência nova se mudar — confirmar antes.
- Premissa (reversível): edição com lock otimista não é usada (spec); conflito concorrente vira 409 + reconsulta.
- Dúvida em aberto: direção visual/tokens (A DEFINIR em `DESIGN.md`) — design system neutro; não bloqueante.

## Abordagem
1. Estender a API do módulo `agendamentos`: edição, troca de profissional (mesma transação: validar → atualizar itens/horário → histórico → evento `alterado` com indicadores → auditoria).
2. Estender a 0008 com `agendamentos_afetados` por contrato público de `agendamentos` (consulta por profissional e período, só Agendado/Confirmado).
3. Criar o endpoint de contagem por dia.
4. Montar as telas: grade do dia (caminho fino), formulário de criação, painel de detalhe com editar/cancelar/trocar.
5. Acrescentar semana, mês, filtros, bloqueio (atalho) e histórico nos detalhes de cliente e profissional.
6. Integrar o SSE da 0013 e fechar estados, acessibilidade e E2E.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: visão do dia do administrador (geral), com jornada/bloqueios/ocupado, e criação de agendamento com horário da 0012 | R1 (dia), R3, R4, R5, R12 | Integração: barbeiro 403; E2E Playwright (web+API): abrir o dia, criar, ver na grade, conflito mostra "horário indisponível" e recarrega a lista | pendente |
| 2 | Semana, mês (contagem por dia, clique abre o dia), filtros e Cancelados ocultos | R1, R2 | Integração: contagem exclui Cancelados; E2E: avançar semana, filtro profissional+status | pendente |
| 3 | Cancelamento com motivo opcional | R7, R14 (cancelamento), R12 | Integração: motivo visível só ao administrador, horário volta; auditoria sem PII; E2E: cancelar e reoferecer | pendente |
| 4 | Edição e troca de profissional + evento/auditoria com indicadores | R6, R8, R14, R16 | Unitário: preço mantido vs. vigente; integração: horário sobreposto ao próprio aceito, Em atendimento/Concluído → 422, troca com conflito recusada, evento com `mudou_horario`/`mudou_profissional` e só observações sem indicadores, rollback sem evento; E2E: editar e trocar | pendente |
| 5 | Bloqueio pela agenda e aviso de afetados | R9, R15 | Integração: folga cobrindo 2 Agendados → criada + 2 listados, nada cancelado; sem agendamentos → sem aviso; Cancelado não consta; E2E: atalho de bloqueio e aviso | pendente |
| 6 | Histórico no detalhe do cliente e do profissional | R10 | Integração/E2E: paginado, do mais recente; isolamento A×B | pendente |
| 7 | Ao vivo, estados vazio/carregando/erro e acessibilidade | R11, R13 | E2E: duas sessões, uma cria e a outra vê sem recarregar; reconexão reconsulta; checklist web de `QA.md` §5 (teclado, foco, tema) | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{domain,application,infrastructure,presentation}/` — edição, troca, contagem
- `apps/api/src/modules/profissionais/` — resposta de bloqueio/folga/férias/ausência com afetados (contrato público de `agendamentos`)
- `apps/web/src/app/(admin)/agenda/` — telas (caminho conforme a 0001) e componentes da grade
- `apps/web` — abas de histórico nos detalhes de cliente (0009) e profissional (0007)
- `e2e/web/` e `e2e/api/` — Playwright
- `.docs/API.md`, `.docs/SECURITY.md` §6 (auditoria da edição/troca), `.docs/DESIGN.md` se surgir padrão

## Testes
- Unitário: regras de edição (valores mantidos/vigentes, estados editáveis), indicadores do evento.
- Integração: PostgreSQL real — edição, troca, afetados, contagem, RLS, auditoria.
- E2E: Playwright web e API — criar, editar, cancelar, trocar profissional, filtros, bloqueio, ao vivo.
- Manual: checklist web de `QA.md` §5 (responsividade, teclado, contraste, temas, console).

## Riscos e rollback
- Risco: tela grande demais → entregar dia e criação primeiro (fatia 1); se a fatia 2 estourar, devolver ao `breakdown-specs`.
- Risco: edição concorrente → 409 e reconsulta.
- Risco: 12 Must e 3 áreas (API, web, 0008) → fatias verticais e PR único revisável por fatia.
- Rollback: reverter o PR; os endpoints novos são aditivos e a extensão da 0008 só acrescenta campo à resposta.

## Critério de pronto
- [ ] R1–R16 e os 7 critérios da §6 verificados.
- [ ] Gates de `QA.md` §3 passando (comandos A DEFINIR na 0001), com E2E Playwright cobrindo criar, editar, cancelar, trocar e ao vivo.
- [ ] `API.md` (rotas novas, evento com indicadores, aviso de afetados) atualizado; auditoria registrada em `SECURITY.md` §6.
- [ ] Checklist web de `QA.md` §5 executado.
- [ ] Sem PII em log/evento/auditoria.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Agenda oculta Cancelados por padrão? (default: sim) | grade e contagem | Não | Bruno Lucildo |
| Biblioteca de calendário/grade (dependência nova) | web | Não (default: componente próprio) | Bruno Lucildo |
| Direção visual e tokens (A DEFINIR em `DESIGN.md`) | aparência | Não | Bruno Lucildo |
