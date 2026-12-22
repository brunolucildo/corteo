# Plano — Fidelidade: programa de carimbos

- **Status:** rascunho
- **Slug:** fidelidade-carimbos
- **Spec:** `.specs/0050-fidelidade-carimbos.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0050-fidelidade-carimbos
- **Depende de (planos):** planos das specs 0006 (serviços, serviço ativo da recompensa), 0019 (evento "atendimento concluído" na tabela de eventos) e 0035 (mecanismo de anonimização, Fase 4); infraestrutura de eventos por tabela e jobs (0011, 0020, ADR 0008). Independe das demais specs da Fase 5.
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec (pergunta não bloqueante sobre redução de N, ver abaixo).

## Contexto
O responsável decidiu o cartão de carimbos: todo atendimento Concluído (avulso ou por plano) conta; a cada N, uma recompensa que é um serviço gratuito. O acúmulo ocorre por job a partir do evento da 0019. Usuário: administrador (configura e consulta); o cliente consome na 0051. Estado atual: nada implementado.

## Objetivo
Programa configurável que gera carimbos exatamente uma vez por atendimento Concluído (mesmo com evento repetido), gera recompensas a cada N sem duplicar sob concorrência, e mostra cartão e histórico no detalhe do cliente na web.

## Não-objetivos
- Resgate e cartão no app (0051); pontos por valor, catálogo, desconto percentual, campanhas, aniversariante e indicação.
- Carimbos retroativos de atendimentos anteriores à ativação; expiração de recompensas; mais de uma recompensa por barbearia.

## Usuários e permissões
Administrador configura (cliente e barbeiro 403) e consulta o cartão no detalhe do cliente. O job roda com o papel administrativo de banco, sempre com o tenant do evento (ADR 0004). Anonimização da 0035: o cartão deixa de identificar a pessoa. Auditoria da configuração sem dados pessoais.

## Fluxos e estados
- **Feliz:** administrador liga o programa (N, serviço) → clientes são atendidos → carimbos acumulam → ao completar N, uma recompensa Disponível é gerada e o cartão recomeça, mantendo o excedente.
- **Não contam:** Cliente ausente, Cancelado, e Concluídos fora de períodos de programa ligado (vale o instante da conclusão contra o histórico de liga e desliga).
- **Desligado:** suspende o acúmulo, preserva carimbos e recompensas.
- **Alterar N ou serviço:** vale para o futuro; recompensas já geradas mantêm o serviço original.
- **Erros:** N fora de 2 a 50 (422), serviço inativo (422), sem permissão (403).
- **Vazio/carregando:** cartão vazio, estado "desligado" com "Ativar"; esqueleto; botão salvar bloqueado.
- **Retry:** o job repete sem duplicar (idempotente por agendamento); processamento em série por cliente, transação própria por atendimento.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador liga e desliga o programa e define N (inteiro de 2 a 50) e o serviço gratuito da recompensa (serviço ativo) | Must | Given N 1, When salva, Then recebe 422; Given N 10, Then salva |
| R2 | Com o programa ligado, cada atendimento Concluído do cliente gera um carimbo, uma única vez por agendamento, por job idempotente | Must | Given o evento repetido, When processa duas vezes, Then há um só carimbo |
| R3 | Cliente ausente, Cancelado e atendimentos concluídos fora de um período em que o programa estava ligado não geram carimbo; vale o instante da conclusão, comparado ao histórico de liga e desliga (e não o instante em que o job processa) | Must | Given um atendimento Cliente ausente, When processa, Then não há carimbo; Given um atendimento concluído com o programa desligado e processado depois de religá-lo, When processa, Then não há carimbo |
| R4 | Ao atingir N carimbos, o cartão gera uma recompensa disponível e publica o evento "recompensa gerada" (tabela de eventos, para a notificação da 0051), e recomeça, mantendo o excedente; os carimbos de um mesmo cliente são processados em série | Must | Given 9 carimbos e N 10, When o décimo chega, Then há uma recompensa e o cartão volta a 0; Given dois atendimentos do mesmo cliente processados ao mesmo tempo no limite do cartão, When executam, Then não há recompensa duplicada nem carimbo perdido |
| R5 | O administrador consulta o cartão do cliente (carimbos, recompensas disponíveis e resgatadas) e o histórico, no detalhe do cliente | Must | Given um cliente, When abre o detalhe, Then vê o cartão e o histórico |
| R6 | Alterar N ou a recompensa vale para o futuro: recompensas já geradas mantêm o serviço original; carimbos acumulados não são recalculados | Must | Given N alterado, When consulta uma recompensa antiga, Then ela mantém o serviço original |
| R7 | Desligar o programa suspende o acúmulo e preserva carimbos e recompensas existentes | Must | Given o programa desligado, When um atendimento conclui, Then não há carimbo novo e o cartão permanece |
| R8 | A anonimização do titular usa o mecanismo da 0035: o cartão do cliente deixa de identificar a pessoa (ADR 0014; o histórico agregado pode permanecer sem vínculo identificável) | Must | Given a anonimização, When consulta, Then o cartão não identifica a pessoa |
| R9 | Somente administradores configuram; dados isolados por barbearia com RLS; alterações geram auditoria sem dados pessoais | Must | Given um cliente, When tenta configurar, Then recebe 403 |
| R10 | Tela de configuração e cartão no detalhe do cliente na web, com estados vazio, carregando e erro | Should | Given o programa desligado, When abre a configuração, Then vê o estado desligado com a ação "Ativar" |

## Contratos de dados
- `programa_fidelidade` (um por tenant): `tenant_id`, `ligado`, `n_carimbos`, `servico_recompensa_id`, `atualizado_em`.
- `programa_fidelidade_periodo`: `tenant_id`, `ligado_em`, `desligado_em` (nulo = aberto) — base do R3.
- `carimbo`: `id`, `tenant_id`, `cliente_id`, `agendamento_id` (**único**), `concluido_em`, `cartao_numero`, `criado_em`.
- `recompensa_fidelidade`: `id`, `tenant_id`, `cliente_id`, `servico_id` (congelado), `situacao` (disponivel, reservada, consumida — transições na 0051), `gerada_em`, `agendamento_id` (nulo até reservar).
- `evento_fidelidade` (na tabela de eventos): "recompensa gerada" (só identificadores) para a 0051 R8.
- PII: `cliente_id` apenas; anonimização desvincula o cliente; histórico agregado pode permanecer sem vínculo identificável (ADR 0014).

## Integrações
- **Evento "atendimento concluído" (0019):** consumido por job pg-boss com repetição em falha; consumidor idempotente pela chave única de `agendamento_id`.
- **Concorrência por cliente:** bloqueio da linha do cartão do cliente (advisory lock ou `FOR UPDATE`) para processar em série; teste de dois eventos simultâneos no limite do cartão.
- **0035:** o mecanismo de anonimização ganha o passo do cartão; sem integração externa.

## Decisões e premissas
- Decisão (spec): uma recompensa configurada por barbearia, não expira; só contam concluídos depois de ligar.
- Premissa: histórico de liga e desliga em tabela de períodos, comparado ao instante da conclusão (não ao do job).
- Premissa (sugestão da spec): redução de N abaixo dos acumulados gera as recompensas devidas no próximo carimbo (9 carimbos e N 5 → 1 recompensa e 4 de resto), sem recalcular o passado. Reversível.
- Premissa: cartão e histórico vivem em `clientes` (submódulo `fidelidade`); o evento vem de `agendamentos` por contrato.
- ADR a escrever: "Fidelidade por carimbos: acúmulo idempotente por job, processamento em série por cliente e histórico de períodos do programa" (concorrência, idempotência).

## Abordagem
1. Domínio (TDD): `CartaoFidelidade` (acumular, completar N, excedente, N reduzido) e regra de elegibilidade por período.
2. Migrations Drizzle com RLS e índice único `carimbo(agendamento_id)`.
3. Casos de uso de configuração (liga, desliga, N, serviço) registrando períodos e auditoria.
4. Consumidor do evento de conclusão: elegibilidade, carimbo, recompensa e evento "recompensa gerada", sob bloqueio por cliente.
5. Consulta do cartão e do histórico para o administrador; `GET/PUT /v1/fidelidade/programa`, `GET /v1/clientes/{id}/cartao-fidelidade`.
6. Passo de anonimização do cartão na 0035.
7. Telas web (configuração e cartão no detalhe do cliente); `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: ligar o programa (N, serviço) e gerar carimbo idempotente de um atendimento Concluído | R1, R2, R9 | Unitário: elegibilidade. Integração (PostgreSQL real): N 1 → 422, N 10 salva; evento repetido → um carimbo; cliente 403; RLS. E2E API | pendente |
| 2 | Regras de não contagem e períodos de liga/desliga | R3, R7 | Integração: Cliente ausente e Cancelado sem carimbo; concluído com programa desligado e processado depois de religar → sem carimbo; desligar preserva cartão | pendente |
| 3 | Completar N, recompensa, excedente e concorrência | R4, R6 | Unitário: 9 carimbos e N 10 → recompensa e cartão 0; excedente. Integração: dois atendimentos simultâneos no limite → uma recompensa e nenhum carimbo perdido; evento "recompensa gerada"; alterar N/serviço não muda recompensas antigas | pendente |
| 4 | Cartão e histórico para o administrador | R5 | Integração: cartão (carimbos, disponíveis, resgatadas) e histórico paginado; tenant isolado | pendente |
| 5 | Anonimização do cartão | R8 | Integração: após anonimizar, cartão não identifica a pessoa e carimbos agregados permanecem; sem PII em log | pendente |
| 6 | Telas web de configuração e cartão | R10, R9 | E2E Playwright (web): ativar, ver cartão vazio, atender e ver carimbo (com job executado no teste); estado desligado com "Ativar"; console limpo | pendente |

## Arquivos previstos
- `apps/api/src/modules/clientes/{domain,application,infrastructure,presentation}/fidelidade/*` — cartão, configuração, consumidor do evento.
- Migration Drizzle (tabelas e RLS); registro do job/consumidor pg-boss.
- Ajuste no fluxo de anonimização da 0035 (`apps/api/src/modules/identidade-acesso` ou `clientes`, conforme o plano da 0035).
- `apps/web/**` — configuração e cartão; `.docs/API.md`, `.docs/COMPLIANCE.md` (tratamento do cartão na anonimização).

## Testes
- Unitário: regra do cartão, N reduzido, elegibilidade.
- Integração (PostgreSQL real): idempotência do consumidor, concorrência por cliente, RLS, anonimização, períodos.
- E2E (Playwright, web e API): configuração e acúmulo.
- Manual: checklist web de `QA.md` §5. Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: carimbo duplicado ou perdido em evento repetido/concorrente. Mitigação: índice único e bloqueio por cliente.
- Risco: relógio/fuso na comparação com períodos. Mitigação: instante em UTC e relógio injetável.
- Risco: anonimização deixar vínculo. Mitigação: teste dedicado (R8).
- Rollback: desligar o programa e o consumidor; migrations de tabelas novas (carimbos e recompensas geradas ficam preservados, sem efeito).

## Critério de pronto
- [ ] Todos os Must (R1 a R9) com teste verde; R10 verificado.
- [ ] Testes de idempotência, concorrência por cliente, anonimização e isolamento passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Sem dado pessoal em log; `API.md` e `COMPLIANCE.md` atualizados; ADR criado.
- [ ] Checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| N reduzido abaixo dos carimbos acumulados: gerar as recompensas devidas no próximo carimbo (default da spec) | R6 | Não | Bruno Lucildo |
| Cartão em `clientes/fidelidade` (submódulo) | estrutura | Não | Bruno Lucildo |
