# Plano — Meus agendamentos (app do cliente)

- **Status:** rascunho
- **Slug:** app-meus-agendamentos
- **Spec:** `.specs/0016-app-meus-agendamentos.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0016-app-meus-agendamentos
- **Depende de (planos):** 0015-app-agendar-cliente-plan, 0011-agendamentos-nucleo-plan (e 0013-agendamentos-tempo-real-plan para o ao vivo)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

## Contexto
O cliente já agenda pelo app (0015), mas não vê o que marcou nem cancela. A API de listagem e cancelamento (0011) existe; as regras (2 h, status, motivo invisível) são do servidor. Esta spec entrega as telas Próximos, Histórico, Detalhe e o próximo agendamento no início.

## Objetivo
O cliente acompanha seus agendamentos, cancela dentro do prazo (o horário volta a ser oferecido) e vê o próximo no início do app, com atualização ao vivo.

## Não-objetivos
Regras e API de cancelamento (0011); reagendamento (0017 — o botão e o estado entram lá); criação (0015); perfil e histórico completo no perfil (Fase 4); planos e pagamentos (Fase 3); avaliação.

## Usuários e permissões
Cliente com vínculo ativo; vê só os próprios agendamentos e só os da barbearia selecionada. O detalhe não traz o motivo do cancelamento do administrador nem o ator do histórico de status.

## Fluxos e estados
- **Caminho feliz:** abrir "Próximos" → abrir o detalhe → cancelar com confirmação.
- **Vazio:** "Próximos" → "Nenhum horário marcado" + "Agendar"; "Histórico" vazio → mensagem simples.
- **Carregando:** esqueleto da lista; botão de cancelar bloqueado no envio.
- **Erro:** fora do prazo (422), agendamento já alterado por outra pessoa, sem rede.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** repetir o cancelamento é idempotente; confirmação evita toque acidental.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | A tela "Próximos" lista os agendamentos em aberto do cliente (status Agendado, Confirmado e Em atendimento, decidido em §11) em ordem crescente de data, com data, hora, serviços, profissional e status | Must | Given dois agendamentos futuros, When abre, Then vê os dois em ordem crescente; Given um Em atendimento, Then ele consta; Given um Agendado cujo horário já passou sem ação da barbearia, Then ele continua em "Próximos" |
| R2 | A tela "Histórico" lista os agendamentos com status Concluído, Cancelado e Cliente ausente em ordem decrescente, com paginação | Must | Given 30 itens passados, When rola, Then carrega por páginas; Given um Cancelado futuro, Then consta no histórico |
| R3 | O detalhe mostra serviços com preço e duração do momento da criação, profissional, horário, status, observações e histórico de status (só estado e instante, sem identificar quem agiu) | Must | Given um serviço alterado depois, When abre o detalhe, Then vê os valores originais; Given o histórico de status, When inspeciona a resposta, Then não há identificação do ator; Given um agendamento cancelado pelo administrador com motivo, When o cliente abre o detalhe, Then vê o status Cancelado e não vê o motivo (nem na resposta da API) |
| R4 | O cliente cancela um agendamento Agendado ou Confirmado, com confirmação explícita, até 2 horas antes do início | Must | Given 3 horas antes, When confirma o cancelamento, Then o status vira Cancelado e o item sai de "Próximos" |
| R5 | Fora do prazo, o botão de cancelar fica indisponível e o app explica a regra e o que fazer | Must | Given 90 minutos antes, When abre o detalhe, Then o cancelamento está indisponível com a explicação |
| R6 | O cliente só vê os próprios agendamentos e só os da barbearia selecionada | Must | Given dois vínculos, When troca de barbearia, Then a lista muda |
| R7 | A tela inicial mostra o próximo agendamento do cliente, com atalho para o detalhe e para agendar | Should | Given um agendamento futuro, When abre o app, Then o início mostra o próximo; Given nenhum, Then mostra o atalho para agendar |
| R8 | As listas se atualizam ao vivo pelo fluxo da 0013 (alteração, cancelamento ou mudança de status feitos por outra pessoa) | Should | Given a lista aberta, When o administrador cancela, Then o item muda de status |
| R9 | Estados vazio, carregando e erro em cada tela; tema claro e escuro; rótulos de acessibilidade | Should | Given nenhum agendamento, When abre "Próximos", Then vê o estado vazio com ação "Agendar" |
| R10 | Nenhum dado pessoal em log do app | Must | Given o fluxo, When inspeciona os logs, Then não há dados pessoais |

## Contratos de dados
Sem tabela nova. Consome a listagem do cliente (`GET /v1/agendamentos` com filtros de status e ordenação, 0011 R11), o detalhe (visão do cliente, sem motivo e sem ator) e `POST /v1/agendamentos/{id}/cancelar`. **Ajuste de contrato provável na 0011:** a resposta do detalhe ao cliente deve omitir `motivo_cancelamento` e o ator do histórico (R3) — verificar no plano/PR da 0011; se faltar, é uma pequena extensão aditiva do módulo `agendamentos` nesta spec, registrada no plano antes de codar. Estado local: apenas cache de leitura em memória. **PII:** observações e horários do cliente; não logar.

## Integrações
API própria e SSE da 0013 (eventos `agendamento.alterado/cancelado/status_alterado` → reconsulta da lista). Falha: SSE indisponível → recarga manual; cancelamento 422 → explicação da regra; rede → "Tentar novamente".

## Decisões e premissas
- Decisão (spec): Em atendimento aparece em Próximos; histórico = Concluído, Cancelado e Cliente ausente; cancelamento pelo cliente sem motivo; motivo do administrador invisível ao cliente.
- Decisão (spec): a regra de 2 h é do servidor; o app só reflete a resposta (botão indisponível quando o detalhe indica "pode cancelar = falso").
- Premissa (reversível): o detalhe devolve um indicador `pode_cancelar` calculado pelo servidor (evita duplicar a regra); se a 0011 não o fornecer, é extensão aditiva no `agendamentos`, registrada aqui antes de codar. Impacto: contrato da 0011.
- Premissa (reversível): o "próximo agendamento" do início usa a mesma listagem de Próximos com `limite=1`.
- Dúvida em aberto: consequência de faltas repetidas — fora do escopo (backlog), não bloqueante.

## Abordagem
1. Criar a navegação do cliente (abas/rotas) integrando o fluxo da 0015.
2. Implementar a lista "Próximos" (status em aberto, ordem crescente) e "Histórico" (paginação infinita, ordem decrescente).
3. Implementar o detalhe e o cancelamento com confirmação e estados de erro.
4. Implementar o card do próximo agendamento no início.
5. Integrar o SSE da 0013 às listas e ao detalhe.
6. Estados, tema, acessibilidade, teste de PII em log e checklist manual.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: tela "Próximos" lista os agendamentos em aberto do cliente da barbearia ativa, em ordem crescente | R1, R6 | Componente: dois futuros em ordem, Em atendimento consta, Agendado com horário passado permanece; trocar de barbearia muda a lista | pendente |
| 2 | Detalhe com valores do momento da criação e histórico sem ator | R3 | Componente: valores originais; sem ator nem motivo na resposta usada; integração leve: contrato da visão do cliente (resposta da API local) | pendente |
| 3 | Cancelamento com confirmação e regra de 2 h | R4, R5 | Componente: 3 h antes confirma e sai de Próximos; 90 min → botão indisponível com explicação; repetição idempotente; erro 422 tratado | pendente |
| 4 | Histórico paginado | R2 | Componente: 30 itens carregam por páginas; Cancelado futuro consta no histórico | pendente |
| 5 | Próximo agendamento no início | R7 | Componente: com agendamento mostra o próximo e atalhos; sem agendamento mostra "Agendar" | pendente |
| 6 | Ao vivo | R8 | Componente: evento de cancelamento do administrador muda o status; reconexão reconsulta | pendente |
| 7 | Estados, tema, acessibilidade, logs e fechamento | R9, R10 | Componente: vazio/carregando/erro, tema escuro, rótulos; log sem PII; checklist manual de `QA.md` §5; conferência manual: cancelar no app e ver o horário reoferecido na 0012 | pendente |

## Arquivos previstos
- `apps/mobile/app/(cliente)/{proximos,historico,agendamento/[id]}` — telas
- `apps/mobile/app/(cliente)/inicio` — card do próximo agendamento (altera a tela inicial da 0010 para o papel cliente)
- `apps/mobile/src/agendamentos/` — hooks de listagem, cancelamento e SSE; componentes de item/status
- `apps/api/src/modules/agendamentos/presentation/` — somente se faltar `pode_cancelar` ou a omissão de motivo/ator na visão do cliente (extensão aditiva, ver Contratos)
- `.docs/API.md` — se houver extensão
- testes de componente do mobile

## Testes
- Unitário: mapeadores de status → grupo (Próximos/Histórico), formatação no fuso da barbearia.
- Integração: se houver extensão da API, testes de integração com PostgreSQL real da visão do cliente (sem motivo/ator) e do `pode_cancelar`.
- E2E: nenhum no app (exceção registrada). Playwright de API cobre a regra de 2 h já na 0011.
- Manual: checklist mobile de `QA.md` §5; cancelar pelo app e consultar horários pela 0012.

## Riscos e rollback
- Risco: horário do aparelho ≠ barbearia confunde o prazo → exibir no fuso da barbearia e decidir no servidor.
- Risco: cancelamento acidental → confirmação explícita.
- Risco: vazar motivo/ator ao cliente → teste de contrato na resposta usada pelo app.
- Rollback: reverter o PR; a extensão da API, se houver, é aditiva.

## Critério de pronto
- [ ] R1–R10 e os 5 critérios da §6 verificados.
- [ ] Suíte de componente passando; gates de `QA.md` §3 passando (comandos A DEFINIR na 0001).
- [ ] Checklist manual do mobile executado e evidência registrada (sem dados pessoais).
- [ ] `API.md` atualizado se houve extensão; sem ADR novo salvo decisão estrutural.
- [ ] Sem PII em log.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| O detalhe da 0011 devolve `pode_cancelar` e omite motivo/ator ao cliente? (senão, extensão aditiva aqui) | contrato | Não (premissa acima) | Bruno Lucildo |
| Consequência de faltas repetidas (Cliente ausente) | regra de negócio | Não (backlog) | Bruno Lucildo |
