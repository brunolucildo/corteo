# Plano — Administrador no app: agenda e dashboard

- **Status:** rascunho
- **Slug:** 0037-app-admin-agenda
- **Spec:** `.specs/0037-app-admin-agenda.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência (`.plans/fase-4-app-experiencia-breakdown.md`)
- **Branch sugerida:** feat/0037-app-admin-agenda (a partir da branch da 0036; se mesclada, da `main` atualizada)
- **Depende de (planos):** `0010-app-esqueleto-login`, `0011-agendamentos-nucleo`, `0013-agendamentos-tempo-real`, `0014-agenda-administrativa`, `0019-atendimento-status`, `0028-dashboard-administrativo`, `0033-push-envio` (só pela ordem do mapa; nenhum requisito usa push)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Herdada do mapa: condições de Expo/FCM/APNs (0033) bloqueiam a 0033, que antecede esta spec na ordem; esta não usa push

## Contexto
O administrador hoje só usa a web; a 0010 R7 o orienta a "usar a web". O responsável decidiu um conjunto enxuto no app: acompanhar agenda e dashboard em leitura e confirmar ou cancelar agendamentos. As regras e os endpoints já existem (cancelamento 0011, confirmação 0019, agenda 0014, dashboard 0028, SSE 0013); o app só os consome. Estado atual: nada implementado.

## Objetivo
Quem tem vínculo ativo de administrador vê, no app, a navegação do administrador com agenda geral (dia, semana, mês), detalhe, dashboard, e confirma ou cancela agendamentos; o cancelamento libera o horário e a web reflete ao vivo.

## Não-objetivos
- Criar, editar ou trocar profissional de agendamentos (web, 0014).
- Aprovar solicitações, inadimplentes e registro de pagamento (0038).
- Push ou notificação dirigida ao administrador (backlog).
- Mudar status Em atendimento ou Concluído pelo administrador no app.
- E2E nativo (0041); duplicar regra de negócio no app.

## Usuários e permissões
- Administrador: vê a navegação do administrador, agenda geral, dashboard; confirma e cancela. Papel vem do vínculo da barbearia selecionada (ADR 0005); conta com papéis diferentes em barbearias diferentes muda a navegação ao trocar a barbearia (R9).
- Barbeiro e cliente: não veem a navegação; os endpoints administrativos de confirmar e cancelar respondem 403 (R8).
- Isolamento por barbearia com RLS (ADR 0004); `X-Barbearia` em todas as chamadas; sem CPF, e-mail nem data de nascimento do cliente no app (R3).

## Fluxos e estados
- Feliz: agenda → escolher dia → abrir agendamento → confirmar ou cancelar (com confirmação explícita e motivo opcional).
- Vazio: dia sem agendamentos mostra estado vazio. Carregando: esqueletos; botões bloqueados durante o envio.
- Erro: 422 (transição inválida), 409 (mudança concorrente), 403, sem rede (a ação não é enviada nem presumida).
- Retry: confirmar e cancelar repetidos são idempotentes (mesma chave); SSE reconecta e reconsulta (R7).

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Conta com vínculo de administrador ativo vê a navegação do administrador; as demais não | Must | Given um vínculo de cliente, When abre o app, Then não vê a navegação do administrador |
| R2 | A agenda geral mostra dia, semana e mês (contagem por dia) com filtro por profissional e por status, em leitura | Must | Given o filtro por profissional, When aplica, Then vê só os agendamentos dele |
| R3 | O detalhe do agendamento mostra cliente (nome), serviços, profissional, horário, status, observações e histórico de status, sem CPF nem outros dados sensíveis | Must | Given um agendamento, When abre o detalhe, Then não há CPF nem data de nascimento |
| R4 | O administrador confirma um agendamento Agendado pelo app, com as regras da 0019 | Must | Given um Agendado, When confirma, Then o status vira Confirmado |
| R5 | O administrador cancela um agendamento (Agendado ou Confirmado) antes do atendimento, com confirmação explícita e motivo opcional (texto curto, guardado no agendamento pela 0011 R7, visível só ao administrador; não vai ao cliente nem à notificação), e o horário é liberado | Must | Given um Confirmado, When cancela com motivo, Then o status vira Cancelado, o horário volta a ser oferecido e o motivo consta no detalhe do administrador; Given o cancelamento sem motivo, Then é aceito; Given o mesmo agendamento, When o cliente o consulta, Then não vê o motivo |
| R6 | O dashboard mostra os indicadores principais (agendamentos do dia, próximos, concluídos, cancelamentos e ausências, assinaturas ativas e inadimplentes, faturamento do mês, MRR, pendentes) com os mesmos números da web | Must | Given dados conhecidos, When compara com a web, Then os números coincidem |
| R7 | A agenda e o dashboard se atualizam ao vivo pelo fluxo da 0013 e reconsultam ao reconectar | Should | Given a agenda aberta, When um cliente agenda, Then o item aparece |
| R8 | Somente administradores usam os endpoints de confirmar e cancelar administrativos; ações geram auditoria sem dados pessoais | Must | Given um barbeiro, When chama o cancelamento administrativo, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS; troca de barbearia disponível para quem tem mais de um vínculo | Must | Given dois vínculos, When troca de barbearia, Then a agenda muda |
| R10 | Estados vazio, carregando e erro; tema claro e escuro; acessibilidade AA; nenhum dado pessoal em log do app | Should | Given um dia sem agendamentos, When abre, Then vê o estado vazio |

## Contratos de dados
- Sem tabelas novas. Consome `agendamento` e histórico de status (0011/0019); o motivo do cancelamento é o campo da 0011 R7, visível só ao administrador (nunca ao cliente nem na notificação).
- Possível visão resumida de agenda/detalhe para o celular (campos mínimos, sem CPF/e-mail/nascimento): só se a resposta atual da 0014 exigir; então atualizar `API.md` e o OpenAPI (ADR 0011).
- Auditoria de confirmar/cancelar sem dados pessoais (`SECURITY.md` §6). Retenção: nada novo; nenhum dado pessoal em log do app.

## Integrações
- API interna `/v1` com cliente tipado gerado (ADR 0011); SSE da 0013 (biblioteca de SSE no React Native e autenticação do fluxo ainda `A DEFINIR` em `API.md`: usar a escolha feita na 0013/0015).
- Falha: sem rede ou timeout → o app não presume o resultado, reconsulta e repete só com a mesma chave de idempotência; SSE caído → polling de reconsulta ao reconectar.
- Nenhuma integração externa (sem Mercado Pago, sem push).

## Decisões e premissas
- Decisão (spec): o app reaproveita endpoints existentes; criar/editar ficam na web.
- Decisão (spec, 2026-12-22): motivo opcional do cancelamento, só visível ao administrador.
- Decisão (spec/quiz): a 0037 substitui a orientação "usar a web" da 0010 R7 para o vínculo de administrador; o teste de componente correspondente da 0010 é atualizado aqui.
- Premissa (reversível): o administrador não recebe push nesta fase. Impacto: nenhum requisito depende de 0033.
- Premissa: agenda do mês mostra só contagem por dia (R2). Impacto: consulta leve.
- Sem ADR previsto; se surgir visão resumida de API, registrar em `API.md`.

## Abordagem
1. Confirmar na 0014/0028 o formato atual de agenda, detalhe e dashboard; listar o que o app precisa a mais ou a menos (visão resumida).
2. Escrever teste de integração dos papéis nos endpoints de confirmar/cancelar (403 para barbeiro/cliente; 200 para administrador) e auditoria.
3. Criar a navegação condicional por vínculo em `apps/mobile` e atualizar o teste de componente da 0010 (R7).
4. Criar a agenda geral (dia, semana, mês) com filtros por profissional e status e o detalhe sem dados sensíveis.
5. Implementar confirmar e cancelar (modal de confirmação, motivo opcional, chave de idempotência, tratamento 409/422/403).
6. Criar o dashboard em blocos independentes com os mesmos números da web; integrar SSE e reconsulta ao reconectar.
7. Executar o checklist manual do app (`QA.md` §5) e registrar evidência sem dados pessoais.

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: navegação do administrador por vínculo + lista da agenda do dia (leitura) para administrador; barbeiro/cliente não veem | R1, R2 (dia), R9, R10 (vazio/erro) | Componente: navegação por papel e troca de barbearia, lista com estado vazio; integração: papel e RLS na consulta da agenda; atualizar teste da 0010 R7 | pendente |
| 2 | Agenda semana/mês, filtros por profissional e status e detalhe do agendamento sem dados sensíveis | R2, R3 | Componente: filtros, contagem por dia, detalhe sem CPF/nascimento; integração: campos devolvidos não incluem dados sensíveis | pendente |
| 3 | Confirmar agendamento pelo app | R4, R8 | Componente: botão, bloqueio durante envio, 422/409; integração: 403 para barbeiro e cliente, auditoria; E2E Playwright (API): Agendado → Confirmado e visto na consulta da web | pendente |
| 4 | Cancelar com confirmação explícita e motivo opcional; horário liberado | R5, R8 | Integração: motivo guardado e invisível ao cliente, horário volta à disponibilidade, repetição idempotente; componente: fluxo com e sem motivo; E2E Playwright (API): cancelar libera o horário | pendente |
| 5 | Dashboard em leitura com os números da web | R6, R10 | Integração: números idênticos aos da 0028 sobre dados semeados; componente: blocos independentes, estados carregando e erro | pendente |
| 6 | Atualização ao vivo (SSE) e reconsulta ao reconectar | R7 | Componente: item novo aparece ao receber evento; reconexão dispara reconsulta; integração: evento sem dados pessoais | pendente |
| 7 | Acabamento: temas claro e escuro, AA, ausência de dado pessoal em log, checklist manual | R10, R9 | Componente: temas e rótulos; checklist manual Android/iOS com evidência sem dados pessoais | pendente |

## Arquivos previstos
- `apps/mobile/src/` (estrutura de pastas `A DEFINIR`, `DEVELOPMENT.md` §4) — navegação do administrador, telas de agenda, detalhe e dashboard, cliente de SSE
- `apps/api/src/modules/agendamentos/presentation/` — só se for preciso visão resumida ou ajuste de 403/auditoria nos endpoints administrativos
- `packages/` (cliente gerado do OpenAPI) — regenerado se o contrato mudar
- `.docs/API.md` — apenas se surgir visão resumida
- `.plans/0037-app-admin-agenda-plan.md` — marcação das fatias

## Testes
- Unitário: regras já cobertas nas specs de origem; aqui, mapeamento de status e de papel (função pura) quando existir.
- Integração: papéis (cliente/barbeiro/administrador) nos endpoints de confirmar e cancelar, RLS entre duas barbearias, motivo do cancelamento invisível ao cliente, idempotência, auditoria, números do dashboard iguais aos da 0028; PostgreSQL real em contêiner.
- E2E: Playwright só na API: confirmar e cancelar refletem na agenda consultada pela web; E2E nativo é da 0041.
- Manual: testes de componente (navegação, agenda, detalhe, ações, dashboard, SSE) e checklist manual do app em Android e iOS, tema claro/escuro e sem rede.

## Riscos e rollback
- Risco: cancelamento acidental → confirmação explícita e texto repetindo cliente e horário.
- Risco: dashboard pesado no celular → blocos independentes sobre consultas existentes; medição na 0039.
- Risco: conta com papéis diferentes por barbearia → navegação sempre pelo vínculo da barbearia selecionada.
- Risco: conflito com a 0010 R7 → plano atualiza o teste da 0010; sem alterar a 0010 além disso.
- Rollback: mudanças aditivas só no app e, no máximo, uma visão resumida aditiva na API; reverter o PR restaura a mensagem "usar a web" da 0010; sem migration.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência no plano
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] Testes de componente e de integração verdes; checklist manual com evidência sem dados pessoais
- [ ] `API.md` e OpenAPI atualizados, se houve visão resumida
- [ ] Nenhum A DEFINIR bloqueante aberto; nenhum dado pessoal em log

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Formato exato de agenda/detalhe da 0014 e da biblioteca de SSE no React Native (0013/0015): precisam de visão resumida para o app? | contrato e tamanho da resposta | Não (resolvido na fatia 1 lendo o código das specs anteriores) | Dev, validado pelo Advisor |
| Premissa: o administrador não recebe push; a 0033 está só como dependência de ordem | ordem de execução | Não | Bruno Lucildo |
