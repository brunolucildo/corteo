# 0015 — Agendamento pelo cliente no app

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** app-agendar-cliente
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0010 (Fase 1), 0012 e 0013; `.docs/BUSINESS.md` §4 e §6.1, `DESIGN.md`

## 1. Escopo

### Dentro do escopo

- Fluxo do cliente no app: escolher **um ou mais serviços**, escolher **profissional ou "qualquer profissional"**, escolher **data** (até 7 dias) e **horário**, ver o **resumo** e **confirmar**.
- Observações opcionais do cliente para o atendimento.
- Atualização ao vivo da lista de horários pelo fluxo da 0013.
- Tela de confirmação com o profissional atribuído, os serviços, o horário e o preço total.
- Testes de componente do fluxo.

### Fora do escopo

- Cálculo de horários, escolha automática de profissional e restrição de conflito → 0012 e 0011.
- Lista de agendamentos, detalhe e cancelamento → 0016.
- Solicitação de reagendamento → 0017.
- Pagamento (o app não processa pagamento de serviço avulso) e uso de plano → Fase 3.
- Notificações → 0020.
- Início com apresentação da barbearia e destaques → backlog.

## 2. Contexto

O cliente agenda com **até 7 dias de antecedência**, escolhe um profissional ou "qualquer profissional" e vê o resumo antes de confirmar. A duração considerada é a soma dos serviços escolhidos mais o tempo adicional, e os horários vêm sempre da API (0012). A validação final é do servidor na confirmação (0011), então a tela trata o conflito com clareza.

O app já tem login e escolha da barbearia (0010). Esta spec acrescenta a navegação do cliente e o primeiro fluxo de negócio do app.

Decisões compartilhadas: o agendamento nasce Agendado; o app não processa pagamento de serviço avulso; testes só de componente no mobile; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente |
| Decisão ou ação que muda | O cliente reserva o horário sozinho, sem ligar nem usar o site amador |
| Resultado esperado | Agendamento concluído em poucos passos, só com horários realmente livres |
| Métrica de sucesso | Um cliente de teste agenda no app em Android e iOS e o administrador vê o agendamento na web |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O cliente vê os serviços ativos da barbearia (por categoria) e seleciona um ou mais | Must | Given serviços ativos, When abre o fluxo, Then lista por categoria; Given nenhum selecionado, Then não avança |
| R2 | O cliente escolhe um profissional entre os que executam todos os serviços ou "qualquer profissional" | Must | Given dois serviços, When abre as opções, Then vê só profissionais que executam os dois, mais "qualquer" |
| R3 | O cliente escolhe a data dentro de 7 dias e vê os horários disponíveis vindos da API, exibidos no fuso da barbearia (a API só oferece horários com pelo menos 1 hora de antecedência) | Must | Given uma data além de 7 dias, When tenta escolher, Then não é selecionável; Given um dia válido, Then vê os horários da API; Given o aparelho em outro fuso, Then os horários seguem o fuso da barbearia |
| R4 | O resumo mostra serviços, profissional (ou "qualquer"), data, horário, duração total e preço total | Must | Given a escolha completa, When abre o resumo, Then os valores coincidem com a soma dos serviços |
| R5 | Ao confirmar, o app cria o agendamento e mostra o profissional atribuído, o horário e o status Agendado | Must | Given "qualquer", When confirma, Then a tela de sucesso mostra o profissional atribuído |
| R6 | Se o horário ficou indisponível, o app mostra mensagem clara e recarrega os horários mantendo as escolhas | Must | Given conflito 409, When confirma, Then vê "esse horário acabou de ser ocupado" e a lista atualizada |
| R7 | A lista de horários se atualiza ao vivo pelo fluxo da 0013 e reconsulta ao reconectar | Should | Given a tela aberta, When outro cliente ocupa um horário, Then ele some da lista |
| R8 | O cliente pode informar observações opcionais com limite de tamanho | Should | Given observações acima do limite, When confirma, Then é recusado com mensagem |
| R9 | Somente contas com vínculo de cliente ativo agendam; cliente desativado vê mensagem adequada | Must | Given um cliente desativado, When tenta agendar, Then recebe a mensagem e nada é criado |
| R10 | Estados vazio, carregando e erro em cada passo; tema claro e escuro; rótulos de acessibilidade | Should | Given um dia sem horários, When seleciona, Then vê o estado vazio e a sugestão do próximo dia com horários (indicação devolvida pela API, 0012), quando houver |
| R11 | Nenhum dado pessoal nem identificador de pagamento aparece em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados pessoais |

## 5. Fluxos e estados

- **Caminho feliz:** serviços → profissional → data e horário → resumo → confirmar → tela de sucesso.
- **Vazio:** sem serviços ativos, sem profissionais para a combinação ou sem horários no dia: mensagem com ação (voltar ou mudar de dia).
- **Carregando:** indicadores em cada passo; botão de confirmar bloqueado durante o envio (sem envio duplicado).
- **Erro:** conflito de horário, cliente desativado, barbearia inativa, serviço desativado no meio do fluxo, sem rede (com tentar de novo).
- **Sucesso parcial:** não se aplica; a criação é atômica.
- **Cancelamento/retry:** voltar entre passos mantém as escolhas; repetir a confirmação após falha de rede não cria duplicidade (chave de idempotência do envio).

## 6. Acceptance Criteria

- [ ] Given um cliente vinculado, When agenda um serviço com "qualquer profissional", Then o agendamento existe com status Agendado e o profissional atribuído.
- [ ] Given dois clientes no mesmo horário, When ambos confirmam, Then um é criado e o outro vê a mensagem de conflito.
- [ ] Given uma falha de rede após o envio, When repete a confirmação, Then não cria dois agendamentos.
- [ ] Given a lista de horários aberta, When outra sessão ocupa um horário, Then ele sai da lista.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile (`QA.md` §5) é executado em Android e iOS.

## 7. O que fazer

1. Implementar a navegação do cliente no app e as telas dos passos.
2. Consumir o cliente gerado para serviços, profissionais, horários e criação, com chave de idempotência no envio.
3. Integrar o fluxo ao vivo da 0013.
4. Implementar estados, tema e acessibilidade.
5. Escrever os testes de componente e executar o checklist manual.

## 8. O que não fazer

- Não calcular horários nem escolher profissional no app.
- Não exigir pagamento nem mostrar uso de plano.
- Não permitir seleção além de 7 dias.
- Não incluir E2E nativo (decisão registrada).
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0010 (app), 0012 (horários) e 0013 (tempo real) | Executar depois delas |
| Risco | Envio duplicado por rede instável | Chave de idempotência e botão bloqueado |
| Risco | Lista de horários desatualizada | Fluxo ao vivo e validação final do servidor |
| Risco | iOS indisponível para verificação | Registrar a limitação e testar em Android e simulador quando possível |

## 10. Resultado

- **Comando/verificação:** suíte de componente do mobile e checklist manual de `QA.md` §5 com evidência no modelo de §7.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o cliente agenda no app e o agendamento aparece na agenda administrativa.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Chave de idempotência para criação de agendamento (premissa: cabeçalho gerado pelo app por tentativa; requisito R13 da 0011, que define o comportamento no servidor) | duplicidade | Não (nome do cabeçalho definido no plano, com `API.md`) | Bruno Lucildo |
| Premissa: a lista de profissionais que executam todos os serviços escolhidos usa a consulta de profissionais da 0007 (filtro por vários serviços, a confirmar na 0007) e mostra só o nome de exibição | R2 | Não | Bruno Lucildo |
| Decidido (2026-12-22): observações do cliente com até 300 caracteres | cadastro | — | Bruno Lucildo |
| Decidido (2026-12-22): sem limite de agendamentos futuros por cliente (dentro dos 7 dias) | abuso | — | Bruno Lucildo |
| Tela de escolha de profissional com foto (upload de fotos está no backlog da Fase 1) | design | Não (sem foto por ora) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | R3 cita a antecedência mínima de 1 hora decidida na 0012 | Quiz das pendências não bloqueantes |
| 2026-12-22 | R3: fuso da barbearia e critério sem "oitavo dia" ambíguo; R10 aponta a indicação do próximo dia para a API da 0012; idempotência apontada para o R13 da 0011; premissa sobre a lista de profissionais (0007) | Auditoria do `refine-spec`: idempotência sem requisito no dono da API, fuso omitido, fonte da sugestão de dia indefinida |
