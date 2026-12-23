# 0014 — Agenda administrativa (web)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** agenda-administrativa
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0011, 0012 e 0013; `.docs/BUSINESS.md` §6.1, `DESIGN.md`; specs 0007, 0008 e 0009 (Fase 1)

## 1. Escopo

### Dentro do escopo

- Agenda do administrador na web, nas visões **dia**, **semana** e **mês**, geral e por profissional.
- **Criação manual** de agendamento (cliente cadastrado, serviços, profissional ou qualquer, horário entre os disponíveis).
- **Edição** (serviços, profissional, horário e observações), **cancelamento** e **troca de profissional**.
- Filtros por profissional, serviço e status.
- Atalho para criar **bloqueio** de período usando a regra da 0008.
- **Histórico de agendamentos e atendimentos** nos detalhes do cliente (0009) e do profissional (0007).
- Atualização ao vivo pelo fluxo da 0013; identificação de conflitos.

### Fora do escopo

- Modelo, restrição de exclusão e cancelamento na API → 0011; horários disponíveis → 0012.
- Aprovação de reagendamento solicitado pelo cliente → 0017.
- Mudança de status do atendimento (Confirmado, Em atendimento, Concluído, Cliente ausente) → 0019.
- Dashboard com indicadores → backlog.
- Exportação e relatórios → backlog.
- Agenda do barbeiro no app → 0018.

## 2. Contexto

O administrador tem acesso à agenda completa da barbearia (`contexto §3.7`). Esta spec monta as telas sobre o núcleo (0011), a disponibilidade (0012) e o tempo real (0013). O administrador **não tem o limite de 7 dias** do cliente e cancela a qualquer momento antes do atendimento. O conflito de horário é decidido pelo banco; a tela só exibe o resultado.

Decisões compartilhadas: o fuso é o da barbearia; auditoria dos agendamentos feitos pelo administrador; dados pessoais fora de logs; estados vazio, carregando e erro em toda tela.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O administrador enxerga e opera toda a agenda sem planilhas nem mensagens |
| Resultado esperado | Criar, ajustar e cancelar atendimentos rápido, vendo conflitos e disponibilidade |
| Métrica de sucesso | O administrador cria e cancela um agendamento pela web e outra sessão vê a mudança ao vivo |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** abrir a agenda → escolher visão e filtros → criar, editar ou cancelar → ver a mudança refletida.
- **Vazio:** dia ou semana sem agendamentos mostra estado vazio com ação "Novo agendamento".
- **Carregando:** esqueleto da grade; botões bloqueados durante envio.
- **Erro:** conflito (409), regra violada (422), perda do fluxo ao vivo, falha de rede com "Tentar novamente".
- **Sucesso parcial:** edição que troca profissional e horário falha por inteiro se qualquer parte conflitar.
- **Cancelamento/retry:** fechar o formulário descarta alterações, com aviso se houver mudanças não salvas.

## 6. Acceptance Criteria

- [ ] Given um administrador, When cria um agendamento com "qualquer profissional", Then vê quem foi atribuído.
- [ ] Given duas sessões, When uma cria e a outra tenta o mesmo horário, Then a segunda recebe a mensagem de conflito.
- [ ] Given um agendamento com preço alterado no serviço, When o administrador edita só as observações, Then o preço original se mantém.
- [ ] Given a troca de profissional, When o novo profissional tem conflito, Then é recusada com mensagem clara.
- [ ] Given o detalhe do cliente, When abre, Then mostra o histórico dos seus agendamentos.
- [ ] Given um barbeiro, When tenta abrir a agenda administrativa, Then é recusado.
- [ ] Given o E2E (Playwright), When roda, Then cobre criar, editar, cancelar, trocar profissional e atualização ao vivo.

## 7. O que fazer

1. Criar as telas de agenda (dia, semana e mês), filtros e o painel lateral de detalhe.
2. Criar o formulário de agendamento com busca de cliente, serviços e escolha de horário pela consulta da 0012.
3. Implementar edição, cancelamento e troca de profissional pelos endpoints do núcleo, estendendo a API quando preciso (edição, troca, evento "agendamento alterado" e auditoria; o aviso de agendamentos afetados nos endpoints de bloqueio, folga, férias e ausência da 0008; os indicadores de mudança de horário e de profissional no evento; e a contagem de agendamentos por dia do mês para a visão mensal) e atualizando `API.md`.
4. Integrar o fluxo ao vivo da 0013 e o atalho de bloqueio da 0008.
5. Acrescentar o histórico aos detalhes do cliente e do profissional.
6. Escrever testes de integração e E2E.

## 8. O que não fazer

- Não decidir conflito na interface: a decisão é do servidor.
- Não implementar mudança de status do atendimento (0019) nem decisão de reagendamento (0017).
- Não expor dados pessoais além do necessário em listagens e em logs.
- Não criar dashboard.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0011, 0012 e 0013 | Executar depois delas |
| Risco | Tela de agenda grande demais para uma execução | Entregar primeiro a visão do dia e a criação, depois semana, mês e filtros dentro da mesma spec; se passar, devolver ao `breakdown-specs` |
| Risco | Edição concorrente do mesmo agendamento | Resposta de conflito e reconsulta; sem lock otimista na tela |
| Risco | Spec com muitos requisitos Must | Mantida por compartilhar a tela, o contrato e o risco; reavaliar no refinamento |

## 10. Resultado

- **Comando/verificação:** testes de integração e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo criar, editar, cancelar, trocar profissional, filtros e ao vivo.
- **Comportamento observável:** o administrador opera a agenda inteira pela web e vê mudanças de outras sessões sem recarregar.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o administrador edita agendamento Agendado ou Confirmado até o início do atendimento | regras de edição | — | Bruno Lucildo |
| Decidido (2026-12-22): o administrador cria agendamento a qualquer data futura, nunca no passado | agenda | — | Bruno Lucildo |
| Decidido (2026-12-22): a visão mensal mostra a contagem de agendamentos por dia e clicar abre o dia | design | — | Bruno Lucildo |
| Pergunta (default sugerido): a agenda oculta agendamentos Cancelados por padrão e os mostra pelo filtro de status; a contagem do mês não os conta | grade e visão mensal | Não | Bruno Lucildo |
| Decidido (2026-12-22): bloqueio, folga, férias ou ausência criados sobre agendamentos existentes só **avisam**, listando os afetados; não cancelam, não movem nem impedem (R15; a 0008 não trata agendamentos) | integridade da agenda | — | Bruno Lucildo |
| Decidido (2026-12-22): cancelamento do administrador guarda motivo opcional, invisível ao cliente e fora da notificação (R7, 0011 R7) | privacidade | — | Bruno Lucildo |
| Decidido (2026-12-22): cancelar, trocar o profissional ou alterar o horário encerra a solicitação de reagendamento pendente, sem efeito; o encerramento é executado pela 0017 R13 e esta spec só garante que o evento "agendamento alterado" o permita (R16) | lista de pendências | — | Bruno Lucildo |
| Premissa: a edição apenas de serviços ou observações não encerra a solicitação pendente (a decisão cita horário e profissional); a aprovação já é recusada pelo 0017 R6 se o novo horário deixar de ser válido | solicitação | Não | Bruno Lucildo |
| Direção visual e tokens (A DEFINIR em `DESIGN.md`) | aparência | Não (design system neutro) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | Visão mensal decidida: contagem por dia | Quiz das pendências não bloqueantes |
| 2026-12-22 | R6: **antes** "enquanto o atendimento não começou", **depois** Agendado ou Confirmado até o horário de início (decisão já registrada em §11) e uso do parâmetro da 0012 R11; R9: critério para bloqueio sobre agendamentos; **R14 novo (Must)**: evento "agendamento alterado" e auditoria da edição e da troca (previstos no mapa e em `SECURITY.md` §6, sem requisito); contagem mensal em §7; 2 premissas/perguntas novas | Auditoria do `refine-spec`: evento e auditoria sem requisito, edição colidindo com o próprio horário, bloqueio sobre agendamentos sem regra |
| 2026-12-22 | R7: motivo opcional visível só ao administrador (critérios); **R15 novo (Must)**: bloqueio, folga, férias e ausência sobre agendamentos só avisam, com a lista dos afetados; **R16 novo (Must)**: o evento "agendamento alterado" indica mudança de horário ou de profissional, para a 0017 encerrar a solicitação pendente; R9 remete ao R15; §11: premissa do bloqueio decidida e 3 linhas novas | Decisão do responsável no quiz das perguntas abertas |
