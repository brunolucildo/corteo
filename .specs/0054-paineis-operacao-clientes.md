# 0054 — Painéis de operação e de clientes

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** paineis-operacao-clientes
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0014, 0019, 0023, 0028 e 0044

## 1. Escopo

### Dentro do escopo

- **Painel de operação** (web, administrador), por período, profissional e unidade:
  - **ocupação da agenda** (tempo agendado sobre o disponível);
  - **horários ociosos**;
  - **cancelamentos e ausências** por profissional.
- **Painel de clientes**, por período:
  - **novos**, **recorrentes** e **inativos**;
  - **retenção de assinantes** (assinaturas que permaneceram, canceladas e suspensas).
- Navegação dos indicadores para as listas que os compõem.

### Fora do escopo

- Resultado financeiro → 0052; séries históricas e comparativos → 0053.
- Indicadores básicos do dashboard → 0028.
- Campanhas de reativação e mensagens para inativos → backlog.
- Previsão de demanda e recomendação → não pedidas.
- Exportação para arquivo → backlog.

## 2. Contexto

Estes painéis respondem **onde a agenda perde dinheiro** e **quem está sumindo**. Os dados já existem (agenda, status dos atendimentos, assinaturas): a spec **só consulta e agrega**, sem regra nova.

Definições que precisam ser fixas para o número fazer sentido:

- **Ocupação** = minutos de agendamentos não cancelados (duração e tempo adicional do momento da criação, como a 0012 bloqueia a agenda) dentro da jornada disponível ÷ minutos de jornada disponível do profissional no período (folgas, férias e bloqueios **não** contam como disponíveis; minutos fora da jornada não entram, então a ocupação não passa de 100%). A unidade do profissional vale por dia (histórico da 0043 R4).
- **Horário ocioso** = jornada disponível sem agendamento.
- **Cliente novo** = primeiro atendimento Concluído no período; **recorrente** = com Concluído no período e ao menos um Concluído antes do período (os dois grupos são disjuntos; decidido, ver seção 11: o cliente com primeiro Concluído no período é só novo, mesmo que volte mais vezes no mesmo período); **inativo** = sem atendimento Concluído há mais de 60 dias (constante do sistema, premissa) contados até o fim do período (ou até hoje, se o período inclui hoje) e com Concluído anterior. Clientes anonimizados não entram nas listas nominais.
- **Retenção** = assinaturas Ativas no início do período ainda Ativas no fim, sobre as Ativas no início (assinaturas novas no período não entram; sem Ativas no início, a taxa é "não se aplica"). O estado no início e no fim vem do histórico de estados da assinatura (0023 R10). O painel de clientes é da barbearia: o filtro de unidade vale só para o painel de operação.

Decisões compartilhadas: somente administrador; dados pessoais fora de agregados e de log (listas de clientes inativos mostram nome e mascaram o resto); fuso da barbearia; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | Ajustar jornadas, divulgar horários vazios e reativar clientes e assinantes |
| Resultado esperado | Indicadores com definições claras e navegáveis |
| Métrica de sucesso | Cada indicador coincide com a lista que o compõe |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O painel de operação mostra a ocupação da agenda por profissional e total, no período e na unidade escolhidos | Must | Given 4 h agendadas em 8 h disponíveis, When consulta, Then a ocupação é 50% |
| R2 | A jornada disponível desconta folgas, férias, ausências e bloqueios; agendamentos Cancelados não contam como ocupados | Must | Given um bloqueio de 2 h, When consulta, Then o disponível diminui em 2 h |
| R3 | Os horários ociosos são listados por dia e profissional, com o total de horas vazias | Must | Given um dia com lacunas, When abre, Then vê os intervalos vazios |
| R4 | Cancelamentos e ausências (Cliente ausente) são contados por profissional e por dia da semana, com a taxa sobre os agendamentos do período | Must | Given 2 ausências em 20 agendamentos, When consulta, Then a taxa de ausências é 10% |
| R5 | O painel de clientes mostra novos, recorrentes e inativos no período, com os critérios exibidos na tela; novos e recorrentes são grupos disjuntos: **novo** é o cliente cujo primeiro atendimento Concluído ocorre no período; **recorrente** é o que já tinha Concluído antes do período e voltou (tem Concluído) no período; **inativo** segue a definição do contexto | Must | Given um cliente com primeiro Concluído no período, When consulta, Then conta como novo e não como recorrente, mesmo com dois Concluídos no período; Given um cliente com Concluído antes do período e outro dentro dele, Then conta como recorrente e não como novo; Given um cliente com Concluído só antes do período e nenhum dentro, Then não é novo nem recorrente; Given os dois grupos, When soma, Then nenhum cliente aparece em ambos |
| R6 | A lista de clientes inativos mostra nome e último atendimento, sem CPF nem contatos, e permite abrir o detalhe do cliente | Must | Given um inativo, When abre a lista, Then vê nome e data, sem CPF |
| R7 | A retenção de assinantes mostra assinaturas mantidas, canceladas e suspensas no período (entre as Ativas no início) e a taxa de retenção | Must | Given 10 Ativas no início e 9 delas ainda Ativas no fim (1 cancelada), When consulta, Then a retenção é 90% e há 1 cancelada; Given nenhuma Ativa no início, Then a taxa é "não se aplica" |
| R8 | Cada indicador permite abrir a lista que o compõe com o mesmo filtro | Should | Given o indicador de ausências, When clica, Then abre os agendamentos Cliente ausente do período |
| R9 | Somente administradores acessam; dados isolados por barbearia com RLS; unidade respeitada quando escolhida no painel de operação | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R10 | Estados vazio, carregando e erro; rótulos explicam cada definição; acessibilidade AA | Should | Given período sem dados, When abre, Then vê zeros e as definições |

## 5. Fluxos e estados

- **Caminho feliz:** escolher período e unidade → ler a ocupação e as lacunas → abrir a lista de inativos.
- **Vazio:** período sem dados mostra zeros e as definições.
- **Carregando:** esqueletos por bloco.
- **Erro:** período inválido (422), sem permissão (403), falha de rede com nova tentativa.
- **Sucesso parcial:** blocos independentes.
- **Cancelamento/retry:** consultas são idempotentes.

## 6. Acceptance Criteria

- [ ] Given uma agenda conhecida, When consulta o período, Then a ocupação e as horas ociosas estão corretas.
- [ ] Given ausências e cancelamentos, When consulta, Then as taxas por profissional estão corretas.
- [ ] Given clientes em situações diferentes, When consulta, Then novos, recorrentes e inativos seguem as definições e nenhum cliente é novo e recorrente ao mesmo tempo.
- [ ] Given assinaturas que saíram e ficaram, When consulta a retenção, Then a taxa é a esperada.
- [ ] Given um profissional transferido no meio do período, When consulta a operação por unidade, Then cada dia usa a unidade vigente.
- [ ] Given dois tenants, When cada um consulta, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API) com dados semeados, When roda, Then cobre os dois painéis e o filtro de unidade.

## 7. O que fazer

1. Criar as consultas agregadas de ocupação, ociosidade, cancelamentos e ausências, e de clientes e retenção, com índices.
2. Criar os endpoints (`/v1/paineis/operacao`, `/v1/paineis/clientes`) e atualizar `API.md`.
3. Criar os painéis na web, com definições visíveis e links para as listas.
4. Escrever testes de integração com dados semeados e E2E; registrar as definições dos indicadores em `BUSINESS.md`.

## 8. O que não fazer

- Não criar regra de negócio nova nem alterar dados.
- Não mostrar CPF nem contatos nas listas.
- Não disparar mensagens a clientes inativos.
- Não esconder as definições dos indicadores.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0014, 0019, 0023, 0028 e 0044 (consome também a disponibilidade da 0012 e os horários da 0008, via 0044) | Executar depois delas |
| Risco | Ocupação mal calculada com exceções de agenda | Reutilizar o cálculo de disponibilidade da 0012 e testar com exceções |
| Risco | Consultas pesadas | Índices e período limitado; medir antes de materializar |
| Risco | Spec com dois painéis | Mantida por serem só leitura sobre os mesmos dados; o `refine-spec` pode separar |

## 10. Resultado

- **Comando/verificação:** testes de integração com dados semeados e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes com números conferidos à mão.
- **Comportamento observável:** o administrador vê onde a agenda tem lacunas e quais clientes e assinantes estão saindo.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): entram ocupação, horários ociosos, cancelamentos e ausências por profissional, clientes novos, recorrentes e inativos e retenção de assinantes | escopo | — | Bruno Lucildo |
| Premissa: cliente inativo é o que não tem atendimento Concluído há mais de 60 dias | definição | Não | Bruno Lucildo |
| Premissa: a ocupação considera a jornada configurada, não a efetivamente trabalhada | definição | Não | Bruno Lucildo |
| Premissa: retenção compara o início e o fim do período escolhido | definição | Não | Bruno Lucildo |
| Decidido (2026-12-22): as definições são disjuntas: novo é o cliente com o primeiro atendimento Concluído no período; recorrente é o que já tinha Concluído antes do período e voltou no período; inativo como já definido (R5) | definição | — | Bruno Lucildo |
| Premissa: os minutos do agendamento fora da jornada não entram na ocupação; os 60 dias são constante do sistema | definição | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | Definições (contexto): ocupação (duração real, teto de 100%, unidade por dia), novo e recorrente sem sobreposição, inativo com data de referência, retenção com histórico e "não se aplica"; painel de clientes sem filtro de unidade; R6, R7 (critério coerente com a definição), R9; premissas e dependência explicada | Critério da R7 contradizia a definição; "recorrente" sobrepunha "novo"; unidade sem regra no painel de clientes; agendamentos fora da jornada podiam passar de 100% |
| 2026-12-22 | R5 e contexto: definições de novo e recorrente decididas como disjuntas, com critérios; premissa de §11 virou decisão | Decisão do responsável no quiz das perguntas abertas |
