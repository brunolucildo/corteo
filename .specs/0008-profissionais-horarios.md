# 0008 — Horários do profissional

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** profissionais-horarios
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0007; ADR 0009; `.docs/BUSINESS.md` §6.1, `DATA.md` §1

## 1. Escopo

### Dentro do escopo

- **Jornada semanal** do profissional: por dia da semana, uma ou mais faixas de horário.
- **Intervalos** recorrentes dentro da jornada (por exemplo, almoço).
- **Folgas** em datas específicas.
- **Férias e ausências** em períodos, com motivo.
- **Bloqueios manuais** de horários pontuais.
- Cálculo da **disponibilidade configurada** de um profissional em um dia (janelas livres de jornada, descontando intervalos, folgas, férias, ausências e bloqueios), exposto por endpoint.
- Telas web do administrador para configurar e conferir.

### Fora do escopo

- Agendamentos e conflitos entre agendamentos (restrição de exclusão no banco) → Fase 2.
- Agenda individual com agendamentos → Fase 2.
- Aviso dos agendamentos afetados ao criar folga, férias, ausência ou bloqueio sobre horários já agendados → 0014 R15 (esta spec não conhece agendamentos).
- Horários disponíveis para o cliente considerando duração e agendamentos existentes → Fase 2 (esta spec entrega só a disponibilidade **configurada**).
- Horário de funcionamento da barbearia como um todo → backlog (não pedido).
- Autoatendimento do barbeiro para editar a própria jornada → backlog.

## 2. Contexto

A jornada e as exceções definem quando um profissional pode receber agendamentos (`BUSINESS.md` §6.1: o sistema respeita jornada, folgas, férias, intervalos e bloqueios). A Fase 2 combina a disponibilidade configurada daqui com os agendamentos e a restrição de exclusão (ADR 0009). Os horários são interpretados no **fuso da barbearia** (0002) e armazenados de forma que não mude ao mudar o horário de verão ou o fuso do servidor.

Decisões compartilhadas: só o administrador configura; dados com `tenant_id` e RLS; datas em UTC no banco para instantes concretos, horário local para regras recorrentes.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (configura); barbeiro e cliente (consumirão na Fase 2) |
| Decisão ou ação que muda | O administrador define quando cada profissional trabalha e quando não |
| Resultado esperado | Disponibilidade configurada correta para qualquer dia, base do agendamento |
| Métrica de sucesso | Testes de domínio cobrem as combinações de jornada, intervalo, folga, férias e bloqueio |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Configurar jornada semanal com uma ou mais faixas por dia, sem sobreposição | Must | Given faixas 09:00–12:00 e 11:00–14:00 no mesmo dia, When salva, Then é recusado por sobreposição; Given uma faixa com início igual ou posterior ao fim, Then é recusada |
| R2 | Configurar intervalos recorrentes contidos na jornada | Must | Given um intervalo fora da jornada, When salva, Then é recusado |
| R3 | Cadastrar folgas em datas específicas | Must | Given uma folga em 2027-01-10, When calcula a disponibilidade desse dia, Then não há janelas |
| R4 | Cadastrar férias e ausências por período (início e fim), com motivo | Must | Given férias de 10 a 20 do mês, When calcula qualquer dia do período, Then não há janelas; fora do período, a jornada volta |
| R5 | Cadastrar bloqueios manuais de data, hora inicial e hora final, com motivo opcional | Must | Given um bloqueio de 14:00–15:00, When calcula o dia, Then a janela é removida da disponibilidade |
| R6 | O endpoint de disponibilidade configurada devolve, para um profissional e uma data, as janelas livres no fuso da barbearia | Must | Given jornada, intervalo, bloqueio e folga, When consulta, Then a resposta é o resultado correto da combinação |
| R7 | Editar ou remover uma regra recalcula a disponibilidade; regras passadas permanecem legíveis para consulta | Must | Given uma regra removida, When consulta uma data futura, Then a disponibilidade a ignora |
| R8 | Só o administrador configura; qualquer vínculo ativo consulta a disponibilidade configurada | Must | Given um cliente, When tenta criar um bloqueio, Then 403; When consulta a disponibilidade, Then 200 |
| R9 | Dados isolados por barbearia com RLS | Must | Given profissionais em A e B, When A consulta, Then não acessa horários de B |
| R10 | Telas web: configuração da jornada e dos intervalos, lista e cadastro de folgas, férias e bloqueios, e visão da disponibilidade configurada da semana | Should | Given um profissional sem jornada, When abre a tela, Then é orientado a configurar |
| R11 | Os horários são interpretados no fuso IANA da barbearia, inclusive em fusos com horário de verão | Must | Given um fuso com horário de verão, When consulta uma data de transição, Then as janelas respeitam o horário local |

## 5. Fluxos e estados

- **Caminho feliz:** configurar a jornada → adicionar intervalo → cadastrar folga, férias ou bloqueio → conferir a disponibilidade da semana.
- **Vazio:** profissional sem jornada mostra "Sem horário configurado"; sem exceções mostra listas vazias com ação de criar.
- **Carregando:** estado de carregamento na visão semanal e nas listas.
- **Erro:** sobreposição, intervalo fora da jornada, período invertido (fim antes do início), falha de rede.
- **Sucesso parcial:** não se aplica; cada regra é salva isoladamente.
- **Cancelamento/retry:** descartar edição; remover regra com confirmação.

## 6. Acceptance Criteria

- [ ] Given jornada 09:00–18:00 e intervalo 12:00–13:00, When consulta um dia útil, Then as janelas são 09:00–12:00 e 13:00–18:00.
- [ ] Given uma folga na data, When consulta, Then não há janelas.
- [ ] Given um bloqueio no meio de uma janela, When consulta, Then a janela é dividida.
- [ ] Given férias abrangendo o dia, When consulta, Then não há janelas.
- [ ] Given duas barbearias, When cada uma configura, Then não enxergam os horários da outra.
- [ ] Given o E2E (Playwright), When roda, Then cobre configurar jornada, criar bloqueio e conferir a disponibilidade.

## 7. O que fazer

1. Modelar jornada, intervalo, folga, ausência e bloqueio, com `tenant_id`, RLS e migrations.
2. Implementar a função de domínio pura de disponibilidade com TDD, incluindo as combinações e o fuso.
3. Implementar casos de uso e endpoints (`/v1/profissionais/{id}/jornada`, `.../ausencias`, `.../bloqueios`, `.../disponibilidade-configurada`).
4. Criar as telas web.
5. Escrever testes de integração e E2E.

## 8. O que não fazer

- Não considerar agendamentos existentes nem criar a restrição de exclusão da agenda (Fase 2).
- Não calcular horários "disponíveis para o cliente" com duração do serviço (Fase 2).
- Não armazenar horário recorrente como instante UTC fixo.
- Não permitir configuração por barbeiro ou cliente.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0007 (profissional) e 0002 (fuso da barbearia) | Executar depois delas |
| Risco | Erros de fuso e horário de verão | Domínio puro, testes com datas de transição e fuso IANA |
| Risco | Modelo de horários difícil de evoluir para a Fase 2 | Contrato de disponibilidade configurada isolado em função de domínio reutilizável |

## 10. Resultado

- **Comando/verificação:** testes unitários de domínio (matriz de combinações), de integração e E2E Playwright.
- **Evidência esperada:** testes verdes; disponibilidade correta para os cenários dos critérios de aceite.
- **Comportamento observável:** o administrador configura os horários e vê a disponibilidade da semana refletindo cada regra.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Granularidade mínima de horário (ex.: 5, 10 ou 15 minutos) | agenda e validações | Não (premissa: minutos inteiros, sem granularidade mínima até decisão da Fase 2) | Bruno Lucildo |
| Decidido (2026-12-22): folgas, férias e ausências valem para o dia inteiro; bloqueio vale para horas | modelo | — | Bruno Lucildo |
| Decidido (2026-12-22): ausência e férias têm o mesmo efeito e diferem pelo motivo | modelo | — | Bruno Lucildo |
| Horário da barbearia como limite global da jornada | modelo | Não (fora do escopo) | Bruno Lucildo |
| Decidido (2026-12-22): folga, férias, ausência e bloqueio criados sobre horários que já têm agendamento nunca cancelam nem impedem: o registro é criado e, quando houver agendamentos (Fase 2), o administrador é apenas avisado com a lista dos afetados; o aviso é entregue pela 0014 R15, que estende os endpoints desta spec | integridade da agenda | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | R1 cobre faixa invertida; R11 sem condicional vago | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
| 2026-12-22 | Escopo e §11: exceções sobre horários agendados só avisam (nunca cancelam nem impedem), com o aviso entregue pela 0014 R15; sem requisito novo aqui (a Fase 1 não conhece agendamentos) | Decisão do responsável no quiz das perguntas abertas |
