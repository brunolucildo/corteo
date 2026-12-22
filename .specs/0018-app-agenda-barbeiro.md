# 0018 — Agenda do barbeiro (app)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-agenda-barbeiro
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0010 (Fase 1), 0011 e 0013; specs 0007 e 0008 (Fase 1); `.docs/BUSINESS.md` §2

## 1. Escopo

### Dentro do escopo

- Navegação do barbeiro no app e tela **Minha agenda** nas visões **dia**, **semana** e **mês**, com navegação entre datas.
- Identificação de horários **ocupados**, **livres**, **intervalos** e **bloqueios**, com base na jornada configurada e nos agendamentos.
- Lista de **próximos atendimentos** do dia e **detalhe do atendimento**: nome do cliente, serviços, duração prevista, horário e observações.
- Atualização ao vivo pelo fluxo da 0013.
- Testes de componente.

### Fora do escopo

- Mudança de status do atendimento e histórico por período → 0019.
- Criação ou edição de agendamentos pelo barbeiro → backlog (não pedido).
- Configuração de jornada, folgas e bloqueios → 0008 (o barbeiro só visualiza).
- Notificações → 0020.
- Estimativa de comissão → Fase 3.
- Agenda do administrador → 0014.

## 2. Contexto

O barbeiro usa o app para acompanhar o dia (`BUSINESS.md` §2). A agenda mostra só o que é dele: o vínculo de barbeiro está ligado a um profissional (0007), e a jornada, os intervalos e os bloqueios vêm da 0008. A atualização ao vivo evita que o barbeiro precise recarregar quando o administrador ou um cliente muda algo.

O nome do cliente aparece ao barbeiro por necessidade do atendimento; o app não mostra dados além do necessário (sem CPF nem contatos) e nada disso entra em log.

Decisões compartilhadas: o barbeiro só vê os próprios agendamentos; fuso da barbearia; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Barbeiro |
| Decisão ou ação que muda | O barbeiro sabe quem atende, quando e o que fazer, sem perguntar à recepção |
| Resultado esperado | Agenda diária, semanal e mensal correta e atual |
| Métrica de sucesso | O barbeiro vê o agendamento criado pelo cliente no app em poucos segundos |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** abrir "Minha agenda" → ver o dia → abrir um atendimento → ver o detalhe.
- **Vazio:** dia sem atendimentos mostra estado vazio com a próxima data com atendimento, se houver.
- **Carregando:** esqueleto da agenda; indicadores na troca de visão.
- **Erro:** sem profissional associado, sem rede, perda do fluxo ao vivo (a tela continua com recarga manual).
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** "Tentar novamente" em falhas de rede.

## 6. Acceptance Criteria

- [ ] Given um barbeiro associado a um profissional, When abre o dia, Then vê só os agendamentos dele, em ordem.
- [ ] Given um agendamento Cancelado, When o barbeiro abre o dia, Then ele não aparece (decidido em §11).
- [ ] Given a visão mensal, When abre o mês, Then vê a contagem de agendamentos não cancelados por dia e, ao tocar um dia, abre o dia.
- [ ] Given um agendamento criado por um cliente, When a agenda está aberta, Then ele aparece sem recarregar.
- [ ] Given o detalhe, When abre, Then não há CPF, telefone, e-mail nem data de nascimento do cliente.
- [ ] Given um barbeiro sem profissional associado, When abre a agenda, Then vê a orientação.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile é executado.

## 7. O que fazer

1. Implementar a navegação do barbeiro e as visões de dia, semana e mês.
2. Criar o endpoint de agenda do barbeiro (agendamentos e indisponibilidades do profissional associado, e a contagem de agendamentos por dia para a visão mensal), restrito ao próprio profissional, reutilizando a listagem da 0011 (que já limita o cliente ao nome, R11) e a disponibilidade da 0008; atualizar `API.md`.
3. Criar a lista de próximos e o detalhe do atendimento, com a resposta limitada aos campos necessários.
4. Integrar o fluxo ao vivo da 0013.
5. Escrever testes de componente, de integração (papéis e privacidade) e executar o checklist manual.

## 8. O que não fazer

- Não permitir alterar status, horário ou serviços aqui.
- Não expor dados pessoais além do nome do cliente.
- Não mostrar agendamentos de outros profissionais.
- Não incluir E2E nativo.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0010, 0011, 0013 e a associação conta–profissional da 0007 | Executar depois delas |
| Risco | Vazamento de dados pessoais do cliente ao barbeiro | Resposta própria com campos mínimos e teste de contrato |
| Risco | Visão mensal pesada | Retornar contagem por dia no mês e detalhar por dia |

## 10. Resultado

- **Comando/verificação:** suíte de componente, testes de integração de papéis e privacidade e checklist manual do mobile com evidência.
- **Evidência esperada:** testes verdes; evidência manual sem dados pessoais.
- **Comportamento observável:** o barbeiro vê o dia, a semana e o mês, e os atendimentos com seus detalhes.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o barbeiro vê o nome do cliente e nenhum outro dado pessoal | privacidade (LGPD) | — | Bruno Lucildo |
| Decidido (2026-12-22): a visão mensal mostra contagem por dia e abre o dia ao tocar | design | — | Bruno Lucildo |
| Decidido (2026-12-22): agendamentos Cancelados não aparecem na agenda do barbeiro (ficam no histórico do cliente e na agenda do administrador) | listas | — | Bruno Lucildo |
| Notificar o barbeiro de mudanças de agenda | 0020 | Não (fora desta spec) | Bruno Lucildo |
| Premissa: se o profissional do barbeiro for desativado (0007 não desativa o vínculo), a agenda continua legível com os agendamentos existentes; a oferta de novos horários já é bloqueada pela 0012 | agenda | Não | Bruno Lucildo |
| Premissa: Em atendimento, Concluído e Cliente ausente aparecem na agenda do dia (ocupam o horário); só Cancelado é omitido | listas | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | Últimas premissas decididas no quiz | Quiz da Fase 2 |
| 2026-12-22 | R5: 403 para cliente e administrador no endpoint do barbeiro; critérios da visão mensal e do Cancelado oculto; contagem por dia no endpoint (§7); 2 premissas novas (profissional desativado; status que aparecem na agenda) | Auditoria do `refine-spec`: premissas decididas sem critério, permissão do endpoint, lacunas de listas |
