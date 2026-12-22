# Plano — Administrador no app: pendências e financeiro básico

- **Status:** rascunho
- **Slug:** 0038-app-admin-pendencias
- **Spec:** `.specs/0038-app-admin-pendencias.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência (`.plans/fase-4-app-experiencia-breakdown.md`)
- **Branch sugerida:** feat/0038-app-admin-pendencias (a partir da branch da 0037)
- **Depende de (planos):** `0017-reagendamento-solicitacao`, `0022-pagamentos-gateway`, `0023-assinaturas-gestao`, `0025-inadimplencia`, `0026-financeiro-recebimentos`, `0037-app-admin-agenda`, `0013-agendamentos-tempo-real`
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec

## Contexto
O administrador precisa decidir pedidos dos clientes (reagendamento e alteração de plano) e regularizar inadimplentes sem esperar o computador. As regras existem nas specs de origem: aprovar reagendamento revalida o horário (0017), alterar plano vale no próximo ciclo (0023), registro manual segue a 0022/0026. Esta spec é a tela no app e o uso dos endpoints. Estado atual: nada implementado.

## Objetivo
Tela "Pendências" no app do administrador com solicitações pendentes (aprovar/recusar), lista de inadimplentes (além da tolerância, 0025/0026 R4) e registro de pagamento manual, com contador na navegação e atualização ao vivo.

## Não-objetivos
- Reimplementar regras de aprovação, cobrança ou inadimplência (0017, 0022, 0023, 0025).
- Relatórios, filtros avançados, histórico de cobranças (web, 0026/0027).
- Suspender, cancelar ou reativar assinaturas pelo app.
- Notificações dirigidas ao administrador; CPF e dados sensíveis na tela; E2E nativo (0041).

## Usuários e permissões
- Somente administrador vê e usa as telas e os endpoints (R7); barbeiro e cliente recebem 403.
- Isolamento por barbearia com RLS e `X-Barbearia` (R9, ADR 0004); CPF ausente ou mascarado.
- Ações de dinheiro e irreversíveis exigem confirmação explícita que repete nome e valor e geram auditoria sem dados pessoais (R5, R6).

## Fluxos e estados
- Feliz: Pendências → abrir solicitação → aprovar ou recusar (motivo opcional na recusa) → ver resultado; inadimplentes → registrar pagamento (forma e data).
- Vazio: estados vazios separados para pendências e inadimplentes. Carregando: esqueletos; botões bloqueados durante o envio.
- Erro: horário indisponível na aprovação (409, solicitação segue pendente); solicitação Encerrada por outra sessão (409, reconsulta); cobrança já paga (409); 403; sem rede ou tempo esgotado (reconsulta o estado, repete só com a mesma chave de idempotência).
- Contador: conta solicitações pendentes, não inadimplentes (premissa); solicitação Encerrada (0017 R13) sai da lista e do contador.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | A tela "Pendências" lista as solicitações de reagendamento e de alteração de plano pendentes, em uma ordem única e estável (premissa da seção 11), com o contador na navegação | Must | Given 3 pendentes, When abre o app, Then o contador mostra 3 e a lista segue a ordem da premissa; Given uma solicitação de reagendamento que ficou Encerrada (0017 R13), When abre ou reconsulta, Then ela sai da lista e do contador |
| R2 | O administrador aprova ou recusa uma solicitação de reagendamento, com motivo opcional na recusa, e vê o resultado (inclusive o conflito 409 da aprovação) | Must | Given o novo horário ocupado, When aprova, Then vê "horário indisponível" e a solicitação permanece pendente; Given uma solicitação Encerrada por outra sessão, When aprova ou recusa, Then recebe 409, vê que foi encerrada e a lista é reconsultada |
| R3 | O administrador aprova ou recusa uma solicitação de alteração de plano, com motivo opcional na recusa | Must | Given uma solicitação, When aprova, Then o app mostra que a troca vale no próximo ciclo |
| R4 | A lista de inadimplentes mostra cliente (nome), valor em aberto, vencimento mais antigo e dias em atraso, sem CPF | Must | Given dois inadimplentes, When abre, Then os vê com valor e dias de atraso |
| R5 | O administrador registra pagamento manual de uma cobrança em aberto informando forma e data, com confirmação explícita | Must | Given cobrança Vencida, When registra, Then fica Paga e o cliente sai da lista |
| R6 | Toda decisão e registro geram auditoria sem dados pessoais; repetir a mesma ação é idempotente | Must | Given duas aprovações iguais, When ocorrem, Then há um único efeito e um único registro |
| R7 | Somente administradores veem e usam estas telas e endpoints | Must | Given um barbeiro, When chama o endpoint, Then recebe 403 |
| R8 | As listas e o contador se atualizam ao vivo e reconsultam ao reconectar | Should | Given a tela aberta, When um cliente solicita reagendamento, Then a lista e o contador atualizam |
| R9 | Dados isolados por barbearia com RLS; estados vazio, carregando e erro; acessibilidade AA; nenhum dado pessoal em log do app | Must | Given nenhuma pendência, When abre, Then vê o estado vazio |

## Contratos de dados
- Sem tabela nova. Consome solicitações de reagendamento (0017, estados Pendente/Aprovada/Recusada/Encerrada), solicitações de alteração de plano (0023), cobranças Vencidas além da tolerância (0025/0026) e o registro manual (0022).
- Possível endpoint de contagem de pendências e lista unificada ordenada pela data do pedido (premissa) se a API atual não oferecer; então atualizar `API.md`/OpenAPI.
- Auditoria: decisão e registro sem dados pessoais; idempotência por chave por ação. PII exibida: nome do cliente, valor, vencimento, dias de atraso.

## Integrações
- API `/v1` com cliente tipado; SSE da 0013 para lista e contador.
- Registro manual não chama o Mercado Pago (0022); formas de pagamento iguais às da web.
- Falha: timeout/sem rede → sem presumir sucesso, reconsulta e repete com a mesma chave; 409 sempre seguido de reconsulta.

## Decisões e premissas
- Decisão (spec): inadimplente = vencida além da tolerância, inclui assinatura Cancelada com cobrança Vencida (0026 R10).
- Decisão (spec): solicitação Encerrada sai da lista e do contador; decisão sobre ela recebe 409.
- Premissa (a confirmar): ordem das solicitações da mais antiga para a mais recente pela data do pedido. Impacto: só experiência.
- Premissa: contador conta apenas solicitações; formas de pagamento manual = web.
- Sem ADR previsto; se a API ganhar endpoint de contagem, documentar em `API.md`.

## Abordagem
1. Mapear os endpoints existentes de 0017, 0023, 0025/0026 e 0022 e verificar idempotência, 409 e auditoria já previstos; listar lacunas (contagem, lista unificada).
2. Escrever testes de integração dos papéis e dos conflitos (409) antes do cliente.
3. Criar a tela Pendências e o contador na navegação do administrador (0037).
4. Implementar aprovar/recusar reagendamento e alteração de plano com chave de idempotência.
5. Implementar lista de inadimplentes e registro manual com confirmação que repete nome e valor.
6. Integrar SSE, reconsulta ao reconectar e tratamento de rede.
7. Executar checklist manual e registrar evidência.

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: tela Pendências com lista e contador de solicitações de reagendamento pendentes (leitura), só administrador | R1, R7, R9 | Integração: 403 para barbeiro/cliente, RLS entre barbearias, Encerrada fora da lista; componente: lista, contador e estado vazio | pendente |
| 2 | Aprovar e recusar reagendamento (motivo opcional, 409 de horário e de Encerrada) | R2, R6 | Integração: aprovação com horário ocupado mantém pendente, repetição idempotente e uma auditoria; componente: mensagens e reconsulta; E2E Playwright (API): aprovar muda o horário e libera o antigo | pendente |
| 3 | Aprovar e recusar alteração de plano | R3, R6 | Integração: efeito no próximo ciclo, idempotência; componente: mensagem de próximo ciclo | pendente |
| 4 | Lista de inadimplentes (além da tolerância, sem CPF) | R4, R9 | Integração: inclui assinatura Cancelada com cobrança Vencida, exclui dentro da tolerância; componente: valor, vencimento, dias de atraso, vazio | pendente |
| 5 | Registro de pagamento manual com confirmação explícita | R5, R6 | Integração: cobrança Vencida vira Paga e o cliente sai da lista, 409 em cobrança já paga, idempotência; E2E Playwright (API): fluxo registrar e sair da lista; componente: confirmação repete nome e valor | pendente |
| 6 | Atualização ao vivo, reconexão, falhas de rede e acabamento | R8, R9 | Componente: evento atualiza lista e contador, reconexão reconsulta, timeout reconsulta; checklist manual Android/iOS, temas, AA, sem dado pessoal em log | pendente |

## Arquivos previstos
- `apps/mobile/src/` — tela Pendências, contador, telas de decisão e de inadimplentes (pastas `A DEFINIR`)
- `apps/api/src/modules/agendamentos/presentation/`, `assinaturas/presentation/`, `financeiro/presentation/` — só endpoints de contagem/lista unificada, se faltarem
- `packages/` — cliente gerado regenerado se o contrato mudar
- `.docs/API.md` — se houver endpoint novo
- `.plans/0038-app-admin-pendencias-plan.md`

## Testes
- Unitário: lista unificada e ordenação; mapeamento de estados da solicitação (funções puras).
- Integração: papéis, RLS, conflitos 409, idempotência, auditoria sem dados pessoais, inclusão de assinatura Cancelada na lista; PostgreSQL real em contêiner.
- E2E: Playwright (API): aprovação de reagendamento e registro manual de pagamento; E2E nativo fora do escopo (0041).
- Manual: componente + checklist manual em Android e iOS (decidir no aparelho: sem dados pessoais nas evidências).

## Riscos e rollback
- Risco: pagamento registrado no cliente errado → confirmação com nome e valor.
- Risco: decisão concorrente com a web → 409 tratado e reconsulta.
- Risco: ordem de listagem diferente da esperada → premissa a confirmar; trocar a ordenação é mudança de uma linha.
- Rollback: mudanças aditivas no app e, se existir, endpoint aditivo; reverter o PR; sem migration; dados já decididos permanecem (ações irreversíveis são do domínio, não do app).

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] Testes de integração e de componente verdes; checklist manual com evidência sem dados pessoais
- [ ] Ações de dinheiro com confirmação, idempotência e auditoria comprovadas
- [ ] Nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Confirmar a premissa de ordenação (da mais antiga para a mais recente pela data do pedido) | experiência | Não | Bruno Lucildo |
| Existe endpoint de contagem e lista unificada ou será preciso criar? | escopo de API | Não (decidido na fatia 1) | Dev, validado pelo Advisor |
