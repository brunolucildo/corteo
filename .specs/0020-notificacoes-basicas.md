# 0020 — Notificações básicas

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** notificacoes-basicas
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0013, 0016, 0017, 0018 e 0019; ADRs 0003, 0008, 0012; `.docs/ARCHITECTURE.md`, `OBSERVABILITY.md`, `COMPLIANCE.md`

## 1. Escopo

### Dentro do escopo

- Módulo `notificacoes`: notificação por conta e barbearia, com tipo, texto, referência ao agendamento, lida ou não lida e instante.
- **Notificações do cliente:** agendamento confirmado, lembrete 24 horas antes, horário alterado, agendamento cancelado, decisão do reagendamento, solicitação de reagendamento encerrada.
- **Notificações do barbeiro:** novo agendamento, cancelamento, reagendamento e alteração na agenda.
- Lista de notificações no app (cliente e barbeiro) com contagem de não lidas e marcar como lida, atualizada ao vivo.
- **Lembrete** de 24 horas por job (pg-boss), reprogramado ou cancelado conforme o agendamento muda.
- Consumo dos eventos de domínio da Fase 2.

### Fora do escopo

- Push (Expo) e registro de dispositivo → Fase 4.
- E-mail de agendamento (Resend) → backlog.
- Avisos administrativos e comunicados → backlog.
- Notificações de planos, vencimento e pagamento → Fase 3.
- Notificações para o administrador → não pedidas.
- Preferências de notificação do cliente → backlog (Fase 4).
- Fluxo SSE em si → 0013 (esta spec o usa para o aviso ao vivo).

## 2. Contexto

O responsável decidiu que a Fase 2 notifica **dentro do app**, com lista e aviso ao vivo (SSE), e que o **lembrete sai 24 horas antes**. O push completo fica para a Fase 4. As notificações são consumidas dos eventos de domínio publicados pelas specs anteriores (criação, cancelamento, alteração, reagendamento e mudança de status) no mesmo processo (ADR 0003).

**Decidido (2026-12-22): garantia híbrida de entrega.** Os eventos são gravados em uma tabela, na mesma transação do dado (tabela criada na 0011), e processados por job (pg-boss), com repetição em caso de falha; isso vale para as notificações e para o evento de conclusão da Fase 3. O SSE, que é efêmero, sai da memória após o commit. Os consumidores são idempotentes.

Decisões compartilhadas: dados pessoais fora de logs; notificação mostra só o necessário; fuso da barbearia; RLS.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente e barbeiro |
| Decisão ou ação que muda | As pessoas são avisadas das mudanças e do atendimento próximo sem abrir cada tela |
| Resultado esperado | Lista de notificações correta e lembrete confiável, sem duplicidade |
| Métrica de sucesso | Cada evento relevante gera exatamente uma notificação por destinatário, mesmo sob repetição |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Cada notificação guarda conta, barbearia, tipo, texto, referência ao agendamento, lida ou não e instante | Must | Given uma notificação criada, When consulta, Then os campos existem e a leitura é do dono |
| R2 | O cliente recebe: agendamento confirmado, horário alterado, agendamento cancelado e decisão do reagendamento; cliente sem conta vinculada não tem destinatário | Must | Given o administrador cancelando, When ocorre, Then o cliente recebe a notificação de cancelamento; Given um cliente cadastrado sem conta, When o administrador cancela, Then nenhuma notificação é criada e o cancelamento segue normal |
| R3 | O barbeiro recebe: novo agendamento, cancelamento, reagendamento e alteração na agenda | Must | Given um cliente agendando com o barbeiro, When ocorre, Then o barbeiro recebe "novo agendamento" |
| R4 | Cada evento gera uma notificação por destinatário, mesmo que o evento seja entregue mais de uma vez | Must | Given o evento repetido, When processa, Then existe uma só notificação por destinatário |
| R5 | O lembrete é gerado 24 horas antes do início, um por agendamento Agendado ou Confirmado | Must | Given um agendamento para daqui a 3 dias, When chega 24 horas antes, Then o cliente recebe o lembrete |
| R6 | O lembrete é reprogramado quando o horário muda e cancelado quando o agendamento é cancelado ou concluído | Must | Given um agendamento reagendado, When o job roda, Then o lembrete sai no novo horário e não no antigo |
| R7 | Agendamentos criados com menos de 24 horas de antecedência não geram lembrete; se depois o horário passar a ficar a mais de 24 horas, o lembrete é programado | Must | Given um agendamento para daqui a 5 horas, When criado, Then não há lembrete; Given esse agendamento reagendado para daqui a 3 dias, When o horário muda, Then o lembrete é programado para 24 horas antes do novo horário; Given o reagendamento para daqui a 6 horas, Then continua sem lembrete |
| R8 | O texto da notificação traz só o necessário (tipo, serviço, data e hora) e nunca é logado; o motivo do cancelamento feito pelo administrador (0011 R7) nunca consta no texto nem no payload | Must | Given o texto, When inspeciona os logs, Then não há conteúdo de notificação nem dados pessoais; Given um cancelamento do administrador com motivo, When a notificação ao cliente é criada, Then o texto e o payload não contêm o motivo |
| R9 | A lista de notificações no app mostra as mais recentes primeiro, com contagem de não lidas, e permite marcar uma ou todas como lidas | Must | Given três não lidas, When marca uma, Then a contagem cai para duas |
| R10 | Uma nova notificação aparece ao vivo na lista e na contagem pelo fluxo da 0013 | Should | Given a lista aberta, When chega um evento, Then a lista e a contagem atualizam |
| R11 | Cada pessoa só lê as próprias notificações da barbearia selecionada; dados isolados por barbearia | Must | Given outra conta, When tenta ler, Then não vê nada |
| R12 | Falha no processamento de uma notificação não impede a operação de negócio que a originou e é reprocessada | Must | Given uma falha ao gravar a notificação, When ocorre, Then o agendamento permanece e a notificação é tentada de novo |
| R13 | Retenção das notificações lidas por 90 dias (decidido em §11), com limpeza por job | Should | Given notificações lidas há mais de 90 dias, When o job roda, Then são removidas; Given lidas há menos de 90 dias ou não lidas, Then permanecem |
| R14 | Quando a solicitação de reagendamento pendente é encerrada por ação do administrador (cancelamento do agendamento, ou alteração de horário ou de profissional; 0017 R13), o cliente recebe a notificação "solicitação de reagendamento encerrada" (texto fixo, sem motivo); encerramento causado pelo cancelamento do próprio cliente não notifica | Must | Given uma pendente e o administrador trocando o horário, When o evento de encerramento é processado, Then o cliente recebe a notificação; Given o mesmo evento entregue duas vezes, Then há uma só notificação; Given o cliente cancelando o próprio agendamento com solicitação pendente, Then nenhuma notificação de encerramento é criada; Given um cliente sem conta vinculada, Then nenhuma notificação é criada e o encerramento segue |

## 5. Fluxos e estados

- **Caminho feliz:** um evento ocorre → a notificação é criada → aparece na lista ao vivo → a pessoa abre e marca como lida.
- **Vazio:** "Nenhuma notificação" com explicação curta.
- **Carregando:** esqueleto da lista; paginação ao rolar.
- **Erro:** falha ao carregar a lista (tentar de novo); falha no processamento do evento (reprocessa sem afetar a operação).
- **Sucesso parcial:** várias notificações para um evento (cliente e barbeiro); uma falha não impede a outra.
- **Cancelamento/retry:** reprocessar o mesmo evento não duplica; o job de lembrete é idempotente.

## 6. Acceptance Criteria

- [ ] Given um cliente agendando, When o barbeiro está com o app aberto, Then recebe "novo agendamento" na lista ao vivo.
- [ ] Given o mesmo evento entregue duas vezes, When processa, Then há uma só notificação por destinatário.
- [ ] Given um agendamento para daqui a 2 dias, When chega 24 horas antes, Then o cliente recebe o lembrete uma única vez.
- [ ] Given o agendamento cancelado antes do lembrete, When o job roda, Then não há lembrete.
- [ ] Given outro usuário, When lê as notificações, Then não vê as alheias.
- [ ] Given os logs, When inspeciona, Then não há texto de notificação nem dados pessoais.
- [ ] Given o E2E de API (Playwright), When roda, Then cobre geração por evento, idempotência, lembrete e isolamento.

## 7. O que fazer

1. Registrar em ADR a garantia de entrega decidida (tabela de eventos transacional com processamento por job; SSE em memória; já descrita em `ARCHITECTURE.md` 5.4) e implementar o processador de eventos por job, que também atenderá a comissão da Fase 3.
2. Modelar `notificacao` e a programação de lembrete, com `tenant_id`, RLS e migrations.
3. Implementar o domínio, os consumidores dos eventos de 0011, 0014, 0017 e 0019, os endpoints (`/v1/notificacoes`) e o job de lembrete com pg-boss.
4. Acrescentar ao catálogo de eventos da 0013 o tipo "notificação criada" (identificador e conta destinatária, sem texto; entregue só ao destinatário) e criar a lista de notificações no app (cliente e barbeiro) com contagem e leitura, integrada ao fluxo da 0013.
5. Escrever testes unitários, de integração (idempotência, isolamento, job) e E2E de API; testes de componente no app.

## 8. O que não fazer

- Não implementar push, e-mail nem preferências.
- Não notificar o administrador.
- Não gravar dados pessoais no texto além do necessário nem logar o conteúdo.
- Não bloquear a operação de negócio por falha de notificação.
- Não escolher a garantia de entrega por palpite.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0013 (SSE), 0016 e 0018 (telas), 0017 (eventos de reagendamento), 0019 (eventos de status) | Executar depois delas |
| Risco | Perda ou duplicidade de eventos | Garantia decidida (tabela de eventos e job); idempotência por evento e destinatário |
| Risco | Lembrete fora de hora após mudança de fuso ou horário | Calcular no fuso da barbearia; testes de mudança de horário |
| Risco | Primeiro uso do pg-boss se a 0017 ainda não o tiver configurado | Reutilizar a configuração da 0017 ou registrar em ADR |
| Risco | Spec grande | Mantida por compartilhar o módulo; se passar, dividir lista e lembrete no refinamento |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (idempotência, job, isolamento), E2E de API com Playwright e testes de componente no app.
- **Evidência esperada:** testes verdes; uma notificação por evento e destinatário; lembrete correto e único.
- **Comportamento observável:** cliente e barbeiro veem as notificações na lista do app, ao vivo, e o cliente recebe o lembrete 24 horas antes.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): garantia híbrida: eventos gravados em tabela na mesma transação e processados por job; SSE em memória após o commit | consistência de notificações e da comissão (Fase 3) | — | Bruno Lucildo |
| Decidido (2026-12-22): "confirmação de agendamento" para o cliente é a notificação de status Confirmado | cliente | — | Bruno Lucildo |
| Decidido (2026-12-22): o texto é fixo por tipo, em pt-BR, sem personalização | conteúdo | — | Bruno Lucildo |
| Decidido (2026-12-22): retenção das notificações lidas de 90 dias | LGPD e dados | — | Bruno Lucildo |
| Notificar o barbeiro da confirmação feita pelo administrador | conteúdo | Não | Bruno Lucildo |
| Pergunta (default sugerido): destinatários por evento. Barbeiro: "novo agendamento" na criação (por cliente ou administrador) e no novo profissional após troca; "reagendamento" na aprovação da 0017; "alteração na agenda" na edição ou troca pelo administrador (o profissional anterior recebe "alteração"); "cancelamento" em qualquer cancelamento. Cliente: não recebe a notificação do cancelamento que ele mesmo fez | R2 e R3 (hoje ambíguos) | Não | Bruno Lucildo |
| Decidido (2026-12-22): o motivo do cancelamento do administrador não é enviado na notificação (R8); a solicitação de reagendamento encerrada avisa o cliente (R14) | privacidade e conteúdo | — | Bruno Lucildo |
| Premissa: a notificação "solicitação encerrada" é um tipo próprio, distinto de "cancelado" e "alterado", e pode chegar junto desses avisos; para a 0032 (categoria Agendamentos) e a 0033 (push) ela segue a categoria Agendamentos, a confirmar na 0032 R2 | duplicidade de aviso | Não | Bruno Lucildo |
| Pergunta (default sugerido: uma só notificação ao cliente, a da decisão): a aprovação da 0017 publica "reagendamento decidido" e "agendamento alterado"; sem regra, o cliente receberia "decisão" e "horário alterado" | duplicidade de aviso (R4) | Não | Bruno Lucildo |
| Pergunta (default sugerido: não lidas mantidas até serem lidas; o prazo de 90 dias conta da leitura) e política de repetição do processador (tentativas, espera e descarte, definidas no plano com o ADR) | retenção e R12 | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | R2: cliente sem conta; R7: lembrete programado se o horário passar a >24 h; R13: **antes** "prazo definido no plano", **depois** 90 dias (decisão já registrada em §11); §7: ADR sem duplicar `ARCHITECTURE.md` e tipo "notificação criada" no catálogo da 0013 (R10 dependia dele); 3 perguntas novas (destinatários por evento, duplicidade na aprovação, retenção das não lidas e repetição do job) | Auditoria do `refine-spec`: requisito sem decisão aplicada, evento ao vivo sem tipo no contrato, destinatários ambíguos |
| 2026-12-22 | R8: critério de que o motivo do cancelamento do administrador não vai ao texto nem ao payload; **R14 novo (Must)**: aviso ao cliente da solicitação de reagendamento encerrada (0017 R13), só quando por ação do administrador; escopo; decisão e premissa em §11 | Decisão do responsável no quiz das perguntas abertas |
