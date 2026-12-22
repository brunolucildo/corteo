# 0019 — Status do atendimento

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** atendimento-status
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0014 e 0018; ADR 0013; `.docs/BUSINESS.md` §3 e §6.5

## 1. Escopo

### Dentro do escopo

- Máquina de **status** do agendamento: Agendado, Confirmado, Em atendimento, Concluído, Cancelado e Cliente ausente.
- Transições feitas pelo **barbeiro** (no app) e pelo **administrador** (na agenda da web).
- **Evento de domínio de atendimento concluído**, para a Fase 3 calcular a estimativa de comissão.
- **Histórico de atendimentos** do barbeiro por período (app) e consulta de clientes atendidos.
- Registro do histórico de status e auditoria das transições feitas pelo administrador.

### Fora do escopo

- Criação e cancelamento básicos → 0011; edição e troca de profissional → 0014.
- Cancelamento pelo cliente → 0016.
- Cálculo da estimativa de comissão, fechamento mensal e consumo de plano → Fase 3 (esta spec só publica o evento).
- Notificações das mudanças → 0020.
- Penalidades por Cliente ausente → backlog.

## 2. Contexto

O agendamento nasce **Agendado**. O barbeiro ou o administrador o **confirma**; no dia, o barbeiro marca **Em atendimento**, **Concluído** ou **Cliente ausente**. Ao concluir, o valor do atendimento entra na estimativa de comissão do barbeiro (Fase 3, ADR 0013): aqui só se publica o evento, com os preços dos itens do momento da criação, sem calcular nada.

Decisões compartilhadas: eventos de domínio no mesmo processo; auditoria dos agendamentos; barbeiro só atua nos próprios atendimentos; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Barbeiro (atua pelo app) e administrador (atua pela web) |
| Decisão ou ação que muda | O estado real de cada atendimento passa a ser registrado por quem o conduz |
| Resultado esperado | Status confiável, com histórico, e base pronta para a comissão da Fase 3 |
| Métrica de sucesso | Concluir um atendimento publica o evento uma única vez, mesmo sob repetição |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | As transições válidas são: Agendado → Confirmado; Confirmado → Em atendimento; Em atendimento → Concluído; Agendado ou Confirmado → Cancelado (0011); Confirmado → Cliente ausente | Must | Given um Agendado, When tenta ir direto a Concluído, Then recebe 422 |
| R2 | Barbeiro e administrador confirmam um agendamento (Agendado → Confirmado) | Must | Given um Agendado, When o barbeiro confirma, Then o status vira Confirmado |
| R3 | O barbeiro só altera o status dos próprios atendimentos; o administrador, de qualquer um | Must | Given outro profissional, When o barbeiro tenta confirmar, Then recebe 403 |
| R4 | "Em atendimento" pode ser marcado a partir de 15 minutos antes do início (inclusive); "Cliente ausente" só após o início; as duas regras valem para o barbeiro e para o administrador | Must | Given 20 minutos antes, When o barbeiro tenta marcar Em atendimento, Then recebe 422; Given exatamente 15 minutos antes ou 10 minutos antes, Then aceita; Given antes do horário, When o barbeiro ou o administrador tenta marcar Cliente ausente, Then recebe 422 |
| R5 | Concluído, Cancelado e Cliente ausente são estados finais; nenhum retorna a outro estado | Must | Given um Concluído, When tenta reabrir, Then recebe 422 |
| R6 | Cada transição grava o histórico (de, para, ator, instante), publica o evento "status alterado" (só identificadores e os estados de e para, na tabela de eventos da 0011) e é idempotente quando repetida com o mesmo destino | Must | Given duas chamadas iguais, When ocorrem, Then há um só registro de histórico e um só evento de status; Given Cliente ausente, When marcado, Then o evento "status alterado" para Cliente ausente é publicado |
| R7 | Ao concluir, publica-se também o evento "atendimento concluído" com identificadores, profissional, data (do atendimento) e preços dos itens, uma única vez, sem dados pessoais | Must | Given a conclusão repetida, When ocorre, Then só um evento é publicado; Given o evento, When inspeciona o conteúdo, Then não há nome, e-mail, telefone nem CPF |
| R8 | Transições feitas pelo administrador geram auditoria sem dados pessoais | Must | Given uma confirmação pelo administrador, When ocorre, Then há registro de auditoria |
| R9 | No app, o barbeiro vê as ações possíveis do atendimento conforme o estado e confirma antes de ações finais; ações fora da janela de tempo (R4) ficam indisponíveis com explicação | Must | Given um Confirmado, When abre o detalhe, Then vê "Iniciar", "Cliente ausente" e não vê "Concluir"; Given um Confirmado 30 minutos antes do início, Then "Iniciar" e "Cliente ausente" estão indisponíveis com a explicação |
| R10 | Na agenda da web, o administrador vê o status e aciona as transições permitidas | Must | Given um Agendado, When confirma na agenda, Then o status muda e a tela atualiza |
| R11 | O barbeiro consulta o histórico de atendimentos por período, com o nome dos clientes atendidos e sem outros dados pessoais | Must | Given um período, When filtra, Then vê os atendimentos Concluídos e Cliente ausente dele, com o nome do cliente; Given a resposta, When inspeciona, Then não há CPF, e-mail, telefone nem data de nascimento |
| R12 | Estados vazio, carregando e erro; ao vivo pelo fluxo da 0013; dados isolados por barbearia | Should | Given a agenda aberta, When outra pessoa muda o status, Then a tela atualiza |

## 5. Fluxos e estados

- **Caminho feliz:** Agendado → Confirmado → Em atendimento → Concluído.
- **Vazio:** histórico sem atendimentos no período mostra estado vazio.
- **Carregando:** botões de ação bloqueados durante o envio.
- **Erro:** transição inválida (422), sem permissão (403), conflito de estado por mudança simultânea (409), sem rede.
- **Sucesso parcial:** status, histórico e evento gravados na mesma transação (tabela de eventos da 0011); o aviso ao vivo (SSE) sai só após o commit.
- **Cancelamento/retry:** repetir uma transição já aplicada é idempotente e devolve o estado atual.

## 6. Acceptance Criteria

- [ ] Given um Agendado, When o barbeiro confirma, inicia e conclui, Then o histórico mostra as três transições e o evento de conclusão foi publicado uma vez.
- [ ] Given um Concluído, When alguém tenta alterar, Then é recusado.
- [ ] Given um agendamento de outro profissional, When o barbeiro tenta alterar, Then recebe 403.
- [ ] Given um cliente, When tenta alterar o status de qualquer agendamento, Then recebe 403.
- [ ] Given dois tenants, When cada um altera status, Then não há acesso cruzado (isolamento).
- [ ] Given um Cliente ausente, When a transição ocorre, Then o evento "status alterado" é publicado (insumo da Fase 3).
- [ ] Given a mesma conclusão enviada duas vezes, When processa, Then um só evento sai.
- [ ] Given o histórico do barbeiro, When filtra por período, Then lista só os atendimentos dele.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre as transições, a regra de permissão e o evento; o app tem testes de componente.

## 7. O que fazer

1. Implementar a máquina de estados no domínio, com TDD, e os casos de uso de transição.
2. Implementar os endpoints de transição e o de histórico do barbeiro, o evento de conclusão e a auditoria; atualizar `API.md`.
3. Criar as ações no detalhe do atendimento no app (barbeiro) e na agenda da web (administrador).
4. Criar a tela de histórico do barbeiro por período no app.
5. Escrever testes unitários, de integração, de componente e E2E.

## 8. O que não fazer

- Não calcular comissão nem consumir plano.
- Não permitir sair de estados finais.
- Não deixar o cliente alterar status.
- Não publicar o evento antes de confirmar a transação.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0014 (agenda web) e 0018 (agenda do barbeiro) | Executar depois delas |
| Risco | Evento de conclusão perdido ou duplicado afetaria a comissão da Fase 3 | Eventos gravados em tabela na mesma transação e processados por job (decidido); idempotência por agendamento |
| Risco | Tolerância de 15 minutos fixa pode não servir a todas as barbearias | Constante do sistema por ora; configurável vira backlog |

## 10. Resultado

- **Comando/verificação:** testes unitários da máquina de estados, de integração, de componente (app) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo transições válidas e inválidas, permissões e evento único.
- **Comportamento observável:** o barbeiro conduz o atendimento pelo app e o administrador acompanha e age pela agenda web.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): "Em atendimento" a partir de 15 minutos antes do início (constante); "Cliente ausente" só após o início | regra | — | Bruno Lucildo |
| Decidido (2026-12-22): Agendado não vai direto a Em atendimento; precisa passar por Confirmado | fluxo | — | Bruno Lucildo |
| Decidido (2026-12-22): o barbeiro vê o histórico apenas dos seus atendimentos | privacidade | — | Bruno Lucildo |
| Decidido (2026-12-22): o evento "atendimento concluído" é gravado em tabela na mesma transação e processado por job (garantia híbrida) | consistência da comissão | — | Bruno Lucildo |
| Tratamento de agendamentos que passam do horário sem mudança de status | dados | Não (backlog: rotina de encerramento) | Bruno Lucildo |
| Pergunta (default sugerido: sem tela própria; "clientes atendidos" são os nomes na lista de atendimentos do período): "consulta de clientes atendidos" do roteiro | R11 | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | Tolerância de 15 minutos antes do início para Em atendimento | Quiz das pendências não bloqueantes |
| 2026-12-22 | R4: limite inclusivo e regra vale também para o administrador; R6: evento "status alterado" a cada transição (a 0024 já aponta a falta do evento de Cliente ausente; antes só havia o de conclusão); R7: sem dados pessoais; R9: ações fora da janela indisponíveis; R11: só o nome do cliente; critérios de 403 do cliente, isolamento e evento de Cliente ausente; pergunta sobre "clientes atendidos" | Auditoria do `refine-spec`: fronteira de tempo ambígua, evento de Cliente ausente ausente, dado pessoal no histórico |
