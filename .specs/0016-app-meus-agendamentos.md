# 0016 — Meus agendamentos (app do cliente)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-meus-agendamentos
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0015 (e 0011 para as regras); `.docs/BUSINESS.md` §6.1

## 1. Escopo

### Dentro do escopo

- Telas do cliente: **próximos agendamentos**, **histórico**, **detalhes** de um agendamento.
- **Cancelamento** pelo cliente, até 2 horas antes do início, com confirmação.
- **Próximo agendamento** em destaque na tela inicial do app.
- Atualização ao vivo pelo fluxo da 0013.
- Testes de componente.

### Fora do escopo

- Regras de cancelamento e a API de cancelamento → 0011.
- Solicitação de reagendamento (botão e fluxo) → 0017.
- Criação do agendamento → 0015.
- Perfil do cliente, preferências e histórico completo de atendimentos no perfil → backlog (Fase 4).
- Planos e histórico de pagamentos → Fase 3.
- Avaliação do atendimento → não pedida.

## 2. Contexto

O cliente consulta o que marcou, o que já aconteceu e cancela sem precisar falar com a barbearia. O **cancelamento é direto** (diferente do reagendamento, que é solicitado) e só é permitido até **2 horas antes** do horário; depois disso o cliente vê a explicação e o caminho é falar com a barbearia (o administrador ainda pode cancelar na web, 0014).

Decisões compartilhadas: status Agendado, Confirmado, Em atendimento, Concluído, Cancelado e Cliente ausente; fuso da barbearia; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente |
| Decisão ou ação que muda | O cliente acompanha e cancela seus horários sozinho |
| Resultado esperado | Lista confiável e atual, e cancelamento dentro da regra |
| Métrica de sucesso | Um cliente cancela pelo app e o horário volta a ser oferecido |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** abrir "Próximos" → abrir o detalhe → cancelar com confirmação.
- **Vazio:** "Próximos" sem itens mostra "Nenhum horário marcado" e o atalho "Agendar"; "Histórico" vazio mostra mensagem simples.
- **Carregando:** esqueleto da lista; botão de cancelar bloqueado durante o envio.
- **Erro:** cancelamento fora do prazo (422), agendamento já alterado por outra pessoa, sem rede (tentar de novo).
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** repetir o cancelamento é idempotente; confirmação evita toque acidental.

## 6. Acceptance Criteria

- [ ] Given um cliente com agendamentos, When abre "Próximos", Then vê só os futuros dele.
- [ ] Given um agendamento a mais de 2 horas, When cancela, Then o horário volta a ser oferecido pela consulta de horários.
- [ ] Given um agendamento a menos de 2 horas, When abre o detalhe, Then não consegue cancelar e vê a regra.
- [ ] Given um agendamento cancelado pelo administrador, When a lista está aberta, Then o status muda ao vivo.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile é executado.

## 7. O que fazer

1. Criar as telas "Próximos", "Histórico" e "Detalhe" e a navegação do cliente.
2. Consumir a listagem e o cancelamento da 0011 pelo cliente gerado.
3. Mostrar o próximo agendamento no início do app.
4. Integrar o fluxo ao vivo da 0013.
5. Escrever testes de componente e executar o checklist manual.

## 8. O que não fazer

- Não decidir a regra de 2 horas no app: o servidor é a fonte; o app só exibe o resultado.
- Não implementar reagendamento nem avaliação.
- Não mostrar agendamentos de outros clientes.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0015 (navegação e fluxo do cliente) e 0011 (listagem e cancelamento) | Executar depois da 0015 |
| Risco | Horário do dispositivo diferente do da barbearia confunde o prazo | Mostrar horários no fuso da barbearia e deixar a decisão ao servidor |
| Risco | Cancelamento acidental | Confirmação explícita |

## 10. Resultado

- **Comando/verificação:** suíte de componente e checklist manual do mobile (`QA.md` §5) com evidência.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o cliente acompanha e cancela seus horários e vê o próximo no início.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): agendamento Em atendimento aparece em "Próximos" até virar Concluído | listas | — | Bruno Lucildo |
| Decidido (2026-12-22): o histórico mostra Concluído, Cancelado e Cliente ausente | listas | — | Bruno Lucildo |
| Decidido (2026-12-22): o cancelamento pelo cliente não exige motivo | experiência | — | Bruno Lucildo |
| Decidido (2026-12-22): o motivo opcional do cancelamento pelo administrador (0011 R7) é visível só ao administrador; o cliente vê apenas o status Cancelado | privacidade | — | Bruno Lucildo |
| Consequência de faltas repetidas (Cliente ausente) | regra de negócio | Não (fora do escopo; backlog) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | R1: **antes** "futuros (Agendado e Confirmado)", **depois** em aberto por status (Agendado, Confirmado e Em atendimento), conforme a premissa já decidida em §11 (Em atendimento em "Próximos"); evita que Agendado/Confirmado com horário passado desapareça das duas listas; R2: lista por status; R3: histórico de status sem o ator (minimização) | Auditoria do `refine-spec`: contradição entre R1 e as premissas decididas, lacuna entre as listas, dado do ator exposto ao cliente |
| 2026-12-22 | R3: critério de que o detalhe e a API não mostram ao cliente o motivo do cancelamento do administrador; decisão em §11 | Decisão do responsável no quiz das perguntas abertas |
