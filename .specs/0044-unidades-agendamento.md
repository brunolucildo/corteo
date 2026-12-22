# 0044 — Agendamento por unidade

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** unidades-agendamento
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0012, 0014, 0015, 0018 e 0043

## 1. Escopo

### Dentro do escopo

- O **cliente escolhe a unidade** ao agendar no app (quando a barbearia tem mais de uma).
- A **disponibilidade** considera só os profissionais da unidade escolhida; "qualquer profissional" escolhe dentro da unidade.
- A **agenda administrativa** na web filtra pela unidade ativa e mostra a unidade de cada agendamento.
- O **barbeiro** vê a agenda da sua unidade (a de seu profissional) e a unidade aparece nos detalhes.
- Notificações, lembretes e detalhes de agendamento informam a **unidade** (nome e endereço).

### Fora do escopo

- Cadastro de unidades e vínculo de profissional → 0043.
- Caixa, despesas e estoque por unidade → 0045, 0047 e 0048.
- Reagendar um agendamento para outra unidade → não pedido (reagendamento mantém o profissional/unidade; o administrador troca o profissional na edição).
- Relatórios por unidade → 0053 e 0054.
- Planos e créditos por unidade (decidido: valem em toda a barbearia).

## 2. Contexto

Com várias unidades, o cliente precisa dizer **onde** quer ser atendido. O agendamento herda a unidade do **profissional**; como a unidade de um agendamento passado não pode mudar com a transferência do profissional (R11), o plano decide entre guardar a unidade no agendamento ou consultar o histórico do profissional (0043 R4). A **restrição de exclusão** por profissional da Fase 2 continua sendo a garantia de conflito.

Para barbearias com **uma só unidade**, nada muda na experiência: o passo de unidade **não aparece**. Os créditos do plano (0024) valem em qualquer unidade.

Decisões compartilhadas: aditivo e retrocompatível; fuso da barbearia; textos fixos; estados vazio, carregando e erro; testes de componente no mobile.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente, barbeiro e administrador |
| Decisão ou ação que muda | O atendimento acontece na filial escolhida, com a agenda certa |
| Resultado esperado | Horários e agendas corretos por unidade, sem confundir filiais |
| Métrica de sucesso | Um agendamento na unidade B só ocupa profissionais da B e aparece na agenda da B |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Com duas ou mais unidades ativas (catálogo da 0043 R11), o fluxo de agendar no app inclui o passo "unidade"; com uma só, o passo não aparece | Must | Given duas unidades, When o cliente agenda, Then escolhe a unidade antes do profissional |
| R2 | A consulta de horários aceita a unidade e devolve só profissionais dela; "qualquer profissional" escolhe o de menos atendimentos no dia dentro da unidade | Must | Given a unidade B, When consulta, Then não aparecem profissionais da A |
| R3 | A criação recusa profissional que não pertence à unidade informada. Sem unidade informada, vale a do profissional escolhido; com "qualquer profissional" e duas ou mais unidades ativas, a unidade é obrigatória (premissa) | Must | Given profissional da A com unidade B, When cria, Then recebe 422; Given "qualquer profissional", duas unidades ativas e nenhuma unidade informada, When cria, Then recebe 422 |
| R4 | A agenda administrativa filtra pela unidade ativa (ou todas) e exibe a unidade de cada agendamento; ao agendar com "todas" selecionada, o administrador escolhe a unidade | Must | Given a unidade B ativa, When abre o dia, Then vê só agendamentos da B |
| R5 | O barbeiro vê agendamentos do próprio profissional, e o detalhe mostra a unidade | Must | Given um agendamento, When o barbeiro abre o detalhe, Then vê o nome e o endereço da unidade |
| R6 | O detalhe do agendamento do cliente, a confirmação e o lembrete informam a unidade (nome e endereço) | Must | Given um agendamento, When o cliente abre o detalhe, Then vê a unidade |
| R7 | Agendamentos existentes ficam na unidade padrão sem alteração de comportamento | Must | Given dados antigos, When migra, Then a agenda segue igual |
| R8 | O fluxo ao vivo (SSE) e as notificações respeitam a unidade quando houver filtro; sem dados pessoais nos eventos | Should | Given a agenda da unidade B aberta, When outro agendamento é criado na A, Then a tela não recebe o evento |
| R9 | Reagendar e trocar profissional na agenda só oferecem profissionais da mesma unidade, salvo escolha explícita do administrador de outra unidade (nesse caso o agendamento passa para a unidade do novo profissional) | Must | Given troca de profissional, When abre as opções, Then vê só profissionais da unidade |
| R10 | Dados isolados por barbearia com RLS; permissões inalteradas | Must | Given duas barbearias, When cada uma agenda, Then não há vazamento entre unidades de barbearias |
| R11 | A unidade de um agendamento é a do profissional na criação ou na troca de profissional e **não muda** quando o profissional é transferido depois (0043 R4) | Must | Given um agendamento concluído na unidade A e o profissional transferido para a B, When consulta o agendamento, Then ele segue na A |

## 5. Fluxos e estados

- **Caminho feliz:** o cliente escolhe a unidade → serviços → profissional → horário → confirma.
- **Vazio:** unidade sem profissionais para os serviços mostra mensagem e sugere outra unidade.
- **Carregando:** indicadores nos passos; botão de confirmar bloqueado durante o envio.
- **Erro:** profissional de outra unidade (422), conflito de horário (409), unidade inativa (422).
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** voltar entre passos mantém as escolhas.

## 6. Acceptance Criteria

- [ ] Given duas unidades, When o cliente consulta horários da unidade B, Then só vê profissionais da B.
- [ ] Given uma só unidade, When o cliente agenda, Then não vê o passo de unidade.
- [ ] Given a unidade B ativa na web, When abre a agenda, Then vê só os agendamentos da B.
- [ ] Given um agendamento, When o cliente abre o detalhe, Then vê nome e endereço da unidade.
- [ ] Given um profissional transferido depois do atendimento, When consulta o agendamento antigo, Then a unidade é a original.
- [ ] Given "qualquer profissional" e duas unidades ativas sem unidade informada, When cria, Then recebe 422.
- [ ] Given a suíte de componente e o E2E de API (Playwright), When rodam, Then passam; o checklist manual do mobile é executado.

## 7. O que fazer

1. Estender a consulta de horários (0012) e a criação (0011) com a unidade, de forma aditiva.
2. Ajustar a agenda administrativa (0014), a do barbeiro (0018) e as telas do cliente (0015) para a unidade.
3. Incluir a unidade nos textos de detalhe, confirmação e lembrete (0020).
4. Garantir o filtro por unidade no fluxo ao vivo.
5. Escrever testes de integração, de componente e E2E; atualizar `API.md`.

## 8. O que não fazer

- Não duplicar regras de conflito: a restrição por profissional continua valendo.
- Não mudar a experiência da barbearia com uma só unidade.
- Não limitar planos e créditos por unidade.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0012, 0014, 0015, 0018 e 0043 | Executar depois delas |
| Risco | Mudar specs da Fase 2 de forma não aditiva | Mudança aditiva, com testes de regressão da Fase 2 |
| Risco | Unidade do agendamento mudar com a transferência do profissional, ou coluna de unidade duplicada | Guardar a unidade no agendamento ou derivar do histórico do profissional (0043 R4), sem violar R11; decidir no plano |

## 10. Resultado

- **Comando/verificação:** testes de integração, de componente (app) e E2E Playwright (web e API); checklist manual do mobile.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o cliente agenda na filial escolhida e cada agenda mostra só o que é da sua unidade.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Premissa: a unidade do agendamento é a do profissional | modelo | Não | Bruno Lucildo |
| Premissa: reagendamento do cliente mantém a mesma unidade | regra | Não | Bruno Lucildo |
| Premissa: créditos do plano valem em qualquer unidade | regra | Não | Bruno Lucildo |
| Premissa: unidade omitida na criação vale a do profissional escolhido; com "qualquer profissional" e duas ou mais unidades ativas, a unidade é obrigatória (R3) | contrato | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R3 (unidade omitida), R4 (escolha de unidade ao agendar com "todas"), R9 (unidade após troca de profissional); novo R11 (unidade do agendamento passado não muda com a transferência); contexto, risco, critérios e premissa ajustados | Unidade derivada do profissional mudaria agendamentos antigos após a transferência da 0043 R4 e distorceria caixa e painéis; contrato de unidade omitida não estava definido |
