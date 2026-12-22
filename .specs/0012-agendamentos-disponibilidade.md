# 0012 — Horários disponíveis

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** agendamentos-disponibilidade
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0011; ADR 0009; `.docs/BUSINESS.md` §6.1; specs 0006 e 0008 (Fase 1)

## 1. Escopo

### Dentro do escopo

- Cálculo e consulta de **horários disponíveis** para um conjunto de serviços, por profissional ou para "qualquer profissional".
- Campo **intervalo de início** no serviço (minutos), configurável pelo administrador na tela do serviço, com valor padrão.
- Escolha automática do profissional para "qualquer profissional": menos atendimentos no dia, empate pela ordem de cadastro.
- Janela do cliente: de 1 hora à frente até 7 dias; sem esse limite para o administrador; sem horários no passado.
- Extensão da criação da 0011 para aceitar "qualquer profissional" e escolher o profissional no momento de confirmar.

### Fora do escopo

- Modelo do agendamento, restrição de exclusão e cancelamento → 0011.
- Jornada, folgas, férias e bloqueios → 0008 (esta spec os consome).
- Atualização ao vivo da lista de horários → 0013.
- Telas de escolha de horário na web e no app → 0014 e 0015.
- Limite de agendamentos por cliente → backlog.

## 2. Contexto

A disponibilidade **configurada** do profissional (jornada, intervalos, folgas, férias, ausências e bloqueios) já existe (0008). Esta spec subtrai dela os agendamentos existentes (0011) e oferece horários de início espaçados pelo **intervalo de início do serviço**: a duração de cada serviço já é por serviço (0006), e o administrador define, também por serviço, de quanto em quanto tempo os inícios são oferecidos (por exemplo, "Barba e corte" só de hora em hora).

A validação final é sempre do servidor na criação: um horário oferecido pode ficar indisponível antes da confirmação (conflito 409, ADR 0009).

Decisões compartilhadas: "qualquer profissional" escolhe quem tem menos atendimentos no dia; cliente até 7 dias; o fuso é o da barbearia.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente (app), administrador (web) e, indiretamente, barbeiro |
| Decisão ou ação que muda | Quem agenda vê apenas horários realmente possíveis e o sistema escolhe o profissional quando pedido |
| Resultado esperado | Lista correta de horários, que respeita jornada, exceções, agendamentos, duração total e intervalo de início |
| Métrica de sucesso | Testes de domínio cobrem as combinações e o resultado coincide com o que a criação aceita |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O serviço ganha o campo intervalo de início em minutos (padrão 15), editável pelo administrador | Must | Given um serviço, When o administrador define 60, Then os inícios oferecidos para ele são de hora em hora |
| R2 | A consulta de horários recebe serviços, data e profissional (ou "qualquer") e devolve inícios livres | Must | Given dois serviços e um profissional, When consulta um dia útil, Then recebe apenas inícios em que cabe a duração total |
| R3 | O início oferecido respeita a jornada, intervalos, folgas, férias, ausências e bloqueios (0008) e os agendamentos não cancelados (0011) | Must | Given um agendamento às 10:00–10:30, When consulta, Then nenhum início sobrepõe esse intervalo |
| R4 | Com vários serviços, o intervalo de início aplicado é o maior entre eles (decidido) e a duração é a soma mais o tempo adicional da 0011 | Must | Given serviços com intervalos 15 e 60, When consulta, Then os inícios são de hora em hora |
| R5 | Para o cliente, só há horários a partir de 1 hora à frente e até 7 dias à frente, no fuso da barbearia; nenhum horário no passado nem com menos de 1 hora de antecedência | Must | Given o oitavo dia, When o cliente consulta, Then recebe lista vazia ou erro de janela; Given 30 minutos para um horário, When o cliente consulta, Then ele não é oferecido; Given o administrador, Then consulta além de 7 dias |
| R6 | Em "qualquer profissional", só entram profissionais ativos que executam todos os serviços escolhidos | Must | Given um profissional que não executa um dos serviços, When consulta "qualquer", Then os horários dele não aparecem |
| R7 | Ao criar com "qualquer profissional", o servidor escolhe quem tem menos atendimentos naquele dia; empate pela ordem de cadastro; se perder a corrida, tenta o próximo candidato | Must | Given dois profissionais livres e um com mais atendimentos, When cria, Then é atribuído ao de menos atendimentos; Given conflito, Then tenta o seguinte |
| R8 | A resposta de criação informa o profissional atribuído | Must | Given "qualquer", When cria, Then a resposta traz o profissional |
| R9 | Nenhum horário é oferecido para cliente, serviço, profissional ou barbearia inativos | Must | Given um serviço desativado, When consulta, Then recebe 422 |
| R10 | Dados isolados por barbearia; consulta liberada a qualquer vínculo ativo | Must | Given outra barbearia, When consulta, Then só vê a própria |

## 5. Fluxos e estados

- **Caminho feliz:** escolhe serviços e profissional (ou qualquer) → consulta a data → recebe os inícios → cria com um deles.
- **Vazio:** sem inícios livres, a resposta é lista vazia com indicação do próximo dia com disponibilidade (se houver na janela).
- **Carregando:** não se aplica à API; as telas tratam o estado.
- **Erro:** serviço inativo, profissional que não executa o serviço, data fora da janela, barbearia inativa; sempre `problem+json`.
- **Sucesso parcial:** horário oferecido que vira conflito na confirmação devolve 409 e a tela reconsulta.
- **Cancelamento/retry:** consulta é idempotente e sem efeito colateral.

## 6. Acceptance Criteria

- [ ] Given jornada 09:00–18:00, intervalo 12:00–13:00 e serviço de 30 minutos com intervalo 15, When consulta, Then os inícios vão de 09:00 a 11:30 e de 13:00 a 17:30 em passos de 15.
- [ ] Given um agendamento existente, When consulta, Then o horário ocupado não é oferecido.
- [ ] Given "qualquer profissional" com cargas diferentes no dia, When cria, Then recebe o de menos atendimentos.
- [ ] Given o cliente, When consulta o oitavo dia, Then não recebe horários.
- [ ] Given a consulta, When compara com a criação, Then todo início oferecido é aceito se nada mudar entre as duas.
- [ ] Given o E2E de API (Playwright), When roda, Then cobre consulta, criação com profissional escolhido e com "qualquer".

## 7. O que fazer

1. Adicionar o campo de intervalo de início ao serviço (migration, módulo `servicos`, tela do serviço da 0006).
2. Implementar a função de domínio de disponibilidade com TDD, reutilizando o cálculo da 0008 e os agendamentos da 0011.
3. Implementar o caso de uso de escolha de profissional e a extensão da criação.
4. Implementar o endpoint `GET /v1/agendamentos/horarios-disponiveis` e atualizar `API.md`.
5. Escrever testes unitários (matriz de combinações), de integração e E2E de API.

## 8. O que não fazer

- Não calcular disponibilidade no cliente: o servidor é a fonte.
- Não ignorar o tempo adicional nem o intervalo de início.
- Não criar tela nova de agendamento aqui (0014 e 0015).
- Não permitir que o cliente veja dados de outros clientes pela consulta.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0011 (agendamentos) e 0008 (disponibilidade configurada) | Executar depois da 0011 |
| Risco | Desempenho da consulta com muitos profissionais e dias | Consulta por um dia; índices por profissional e intervalo; medir antes de otimizar |
| Risco | Divergência entre o que se oferece e o que a criação aceita | Teste que compara as duas regras com a mesma função de domínio |
| Risco | Esta spec altera o serviço da Fase 1 | Mudança aditiva, com padrão 15 e migration retrocompatível |

## 10. Resultado

- **Comando/verificação:** testes unitários de domínio, de integração e E2E de API com Playwright.
- **Evidência esperada:** testes verdes cobrindo jornada, exceções, agendamentos, intervalo e "qualquer profissional".
- **Comportamento observável:** a API devolve horários coerentes e a criação com "qualquer" atribui o profissional pela regra decidida.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): com vários serviços de intervalos diferentes vale o maior | horários oferecidos | — | Bruno Lucildo |
| Decidido (2026-12-22): valor padrão do intervalo de início é 15 minutos | cadastro de serviços | — | Bruno Lucildo |
| Decidido (2026-12-22): o administrador consulta qualquer data futura, sem limite (nunca no passado) | agenda administrativa | — | Bruno Lucildo |
| Decidido (2026-12-22): antecedência mínima de 1 hora para o cliente agendar (o administrador não tem essa restrição); constante do sistema | agenda | — | Bruno Lucildo |
| Decidido (2026-12-22): "atendimentos no dia" conta agendamentos não cancelados do profissional naquela data | critério de escolha | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | Últimas premissas decididas no quiz | Quiz da Fase 2 |
| 2026-12-22 | Antecedência mínima de 1 hora para o cliente (R5, escopo e premissas) | Quiz das pendências não bloqueantes |
