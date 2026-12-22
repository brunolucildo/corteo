# Plano — Agenda do barbeiro (app)

- **Status:** rascunho
- **Slug:** app-agenda-barbeiro
- **Spec:** `.specs/0018-app-agenda-barbeiro.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0018-app-agenda-barbeiro
- **Depende de (planos):** 0010-app-esqueleto-login-plan, 0011-agendamentos-nucleo-plan, 0013-agendamentos-tempo-real-plan (e 0007/0008 da Fase 1 para a associação conta–profissional e a jornada)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

## Contexto
O barbeiro usa o app para acompanhar o dia, mas só vê o que é dele: o vínculo de barbeiro liga-se a um profissional (0007), com jornada e bloqueios da 0008 e agendamentos da 0011. A 0011 R11 já limita o cliente ao nome para o barbeiro; falta o endpoint próprio da agenda (com indisponibilidades e contagem mensal) e as telas.

## Objetivo
O barbeiro vê a própria agenda por dia, semana e mês, a lista dos próximos atendimentos e o detalhe de cada um (sem dados pessoais além do nome), atualizados ao vivo.

## Não-objetivos
Mudança de status e histórico por período (0019); criar/editar agendamentos (backlog); configurar jornada/folgas/bloqueios (0008; o barbeiro só visualiza); notificações (0020); comissão (Fase 3); agenda do administrador (0014).

## Usuários e permissões
Somente vínculo de barbeiro com profissional associado; o endpoint da agenda do barbeiro é só dele (cliente e administrador recebem 403). Do cliente, apenas o nome (sem CPF, e-mail, telefone, nascimento). Barbeiro sem profissional associado vê orientação e nada é carregado. Isolamento por RLS.

## Fluxos e estados
- **Caminho feliz:** abrir "Minha agenda" → ver o dia → abrir um atendimento → ver o detalhe.
- **Vazio:** dia sem atendimentos → estado vazio com a próxima data com atendimento, se houver.
- **Carregando:** esqueleto da agenda; indicadores na troca de visão.
- **Erro:** sem profissional associado, sem rede, perda do ao vivo (recarga manual).
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** "Tentar novamente" em falhas de rede.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O barbeiro vê a própria agenda nas visões dia, semana e mês, com navegação entre datas, no fuso da barbearia | Must | Given a visão semanal, When avança uma semana, Then vê a semana seguinte |
| R2 | A agenda diferencia horários ocupados, livres, intervalos, folgas, férias, ausências e bloqueios | Must | Given um bloqueio, When abre o dia, Then ele aparece como indisponível |
| R3 | A lista "Próximos" mostra os atendimentos do dia em ordem, com cliente, serviços, horário e duração prevista | Must | Given três agendamentos hoje, When abre, Then vê os três em ordem crescente |
| R4 | O detalhe mostra nome do cliente, serviços, duração prevista, horário, status e observações do agendamento | Must | Given um agendamento com observação, When abre o detalhe, Then a observação aparece |
| R5 | O barbeiro só vê agendamentos do profissional ao qual seu vínculo está associado; o endpoint da agenda do barbeiro é só dele | Must | Given dois profissionais, When o barbeiro A consulta, Then não vê os do B; Given um cliente ou administrador, When chama o endpoint da agenda do barbeiro, Then recebe 403 |
| R6 | O app não mostra CPF, data de nascimento, e-mail nem telefone do cliente | Must | Given o detalhe, When inspeciona a resposta e a tela, Then esses dados não aparecem |
| R7 | A agenda se atualiza ao vivo pelo fluxo da 0013 e reconsulta ao reconectar | Should | Given a agenda aberta, When um cliente agenda, Then o novo horário aparece |
| R8 | Conta com vínculo de barbeiro sem profissional associado vê uma mensagem orientando a falar com o administrador | Must | Given um barbeiro sem profissional, When abre a agenda, Then vê a mensagem e nada é carregado |
| R9 | Estados vazio, carregando e erro em cada tela; tema claro e escuro; rótulos de acessibilidade | Should | Given um dia sem atendimentos, When abre, Then vê o estado vazio |
| R10 | Nenhum dado pessoal em log do app | Must | Given o fluxo, When inspeciona os logs, Then não há dados pessoais |

## Contratos de dados
Sem tabela nova. Endpoint novo `GET /v1/agenda-barbeiro` (parâmetros: `visao=dia|semana|mes`, `data`) devolvendo para o profissional do vínculo: agendamentos (id, início, fim, status, serviços com nome e duração, observações, **só `cliente.nome`**), indisponibilidades (intervalos, folgas, férias, ausências, bloqueios, com tipo; sem o texto do motivo — premissa) e, no mês, `contagem_por_dia` de não cancelados; mais `proxima_data_com_atendimento` quando o dia está vazio. Resposta própria com campos mínimos, separada da listagem geral. Cancelados omitidos; Em atendimento, Concluído e Cliente ausente aparecem. **PII:** nome do cliente e observações, só neste endpoint; fora de log.

## Integrações
SSE da 0013 (eventos `agendamento.*` e `disponibilidade.alterada` do profissional → reconsulta). Sem sistema externo. Falha: perda do SSE → recarga manual; sem profissional → R8; 403 para outros papéis.

## Decisões e premissas
- Decisão (spec §11): barbeiro vê o nome e nenhum outro dado pessoal; visão mensal = contagem por dia; Cancelados não aparecem.
- Premissa (spec): se o profissional for desativado, a agenda segue legível; Em atendimento, Concluído e Cliente ausente aparecem.
- Premissa (reversível): o motivo de bloqueios/ausências (0008) não vai ao app do barbeiro (só o tipo); impacto: privacidade; se o responsável quiser mostrá-lo, é extensão aditiva.
- Premissa (reversível): o app calcula as faixas "livres" a partir das janelas configuradas menos os agendamentos devolvidos pelo servidor (o servidor devolve jornada e ocupados; o app não decide conflito).
- Premissa (reversível): a visão de semana usa a mesma resposta de `dia` repetida (uma chamada por semana com 7 dias); mês usa só `contagem_por_dia`.
- Dúvida em aberto: notificar o barbeiro de mudanças de agenda é 0020 — fora desta spec, não bloqueante.

## Abordagem
1. Implementar no módulo `agendamentos` o caso de uso e o endpoint da agenda do barbeiro, reutilizando a listagem da 0011 e a disponibilidade da 0008 por contrato público, com DTO mínimo.
2. Garantir 403 para outros papéis e coleção vazia/estado "sem profissional" para barbeiro sem associação.
3. Criar a navegação do barbeiro no app e a visão do dia com a lista de próximos.
4. Criar semana e mês (contagem por dia que abre o dia) e o detalhe do atendimento.
5. Integrar o SSE da 0013; estados, tema e acessibilidade.
6. Testes de integração (papéis e privacidade) e de componente; checklist manual.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: `GET /v1/agenda-barbeiro?visao=dia` e tela "Minha agenda" do dia com a lista dos próximos | R1 (dia), R3, R5 | Integração (PostgreSQL real): barbeiro A não vê os do B; cliente/administrador → 403; E2E API Playwright: agenda do dia por papel; componente: três agendamentos em ordem | pendente |
| 2 | Privacidade: DTO mínimo e detalhe | R4, R6 | Integração/teste de contrato: resposta sem CPF, nascimento, e-mail, telefone; componente: detalhe mostra observação e duração prevista | pendente |
| 3 | Indisponibilidades e livres na visão do dia | R2 | Integração: folga/férias/ausência/bloqueio/intervalo no dia; componente: bloqueio aparece como indisponível, Cancelado oculto | pendente |
| 4 | Semana e mês (contagem por dia → abre o dia) | R1 | Integração: contagem exclui Cancelados; componente: avançar semana; tocar um dia do mês abre o dia | pendente |
| 5 | Barbeiro sem profissional e vazio com próxima data | R8, R9 | Integração: sem profissional → resposta vazia/indicador; componente: mensagem e nada carregado; dia vazio mostra próxima data | pendente |
| 6 | Ao vivo | R7 | Componente: evento do SSE faz a agenda reconsultar e o novo horário aparece; reconexão reconsulta | pendente |
| 7 | Acessibilidade, logs e fechamento | R9, R10 | Componente: tema escuro e rótulos; log sem PII; checklist manual de `QA.md` §5 (Android e iOS); `API.md` atualizado | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{application,presentation}/agenda-barbeiro/` — caso de uso, DTO mínimo, controller
- `apps/api/src/modules/profissionais/` — contrato público (profissional do vínculo, disponibilidade configurada) se faltar
- `apps/mobile/app/(barbeiro)/{agenda,atendimento/[id]}` e `src/agenda-barbeiro/` — telas e hooks
- testes de integração da API e de componente do mobile
- `.docs/API.md` — endpoint e privacidade

## Testes
- Unitário: composição de livres/ocupados/indisponíveis; filtro de status.
- Integração: PostgreSQL real — papéis, privacidade (contrato), contagem mensal, RLS A×B.
- E2E: Playwright de API para os papéis; o app só com testes de componente (exceção registrada).
- Manual: checklist mobile de `QA.md` §5; criar agendamento como cliente e ver aparecer na agenda do barbeiro.

## Riscos e rollback
- Risco: vazamento de dados pessoais do cliente ao barbeiro → DTO próprio e teste de contrato.
- Risco: visão mensal pesada → só contagem por dia; detalhe por dia.
- Risco: profissional desativado → agenda legível (premissa); testar.
- Rollback: reverter o PR; endpoint e telas são aditivos.

## Critério de pronto
- [ ] R1–R10 e os 7 critérios da §6 verificados.
- [ ] Suíte de componente e integração passando; gates de `QA.md` §3 (comandos A DEFINIR na 0001).
- [ ] Checklist manual do mobile executado e evidência registrada (sem PII).
- [ ] `API.md` atualizado com o endpoint e a regra de privacidade.
- [ ] Sem PII em log.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Mostrar o motivo de bloqueios/ausências ao barbeiro? (default: não, só o tipo) | privacidade | Não | Bruno Lucildo |
| Notificar o barbeiro de mudanças de agenda | 0020 | Não (fora desta spec) | Bruno Lucildo |
