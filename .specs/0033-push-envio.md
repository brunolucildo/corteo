# 0033 — Notificações push

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** push-envio
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0020, 0025 e 0032; ADRs 0008 e 0012; `.docs/INTEGRATIONS.md` §4, `SECURITY.md`, `COMPLIANCE.md`

## 1. Escopo

### Dentro do escopo

- **Registro do dispositivo** (token de push da Expo) por conta, plataforma e dispositivo, e remoção ao sair da conta.
- **Envio de push** por job (pg-boss) para cada notificação gerada pelo sistema, respeitando as preferências (0032).
- Textos fixos por tipo de aviso, sem dado pessoal sensível, e **abertura da tela correta** ao tocar na notificação (link profundo de navegação interna; não é a entrada na barbearia por link, que segue no backlog da 0010).
- Tratamento de **token inválido**, repetição limitada, timeout e idempotência.
- Adaptador da Expo atrás de interface e adaptador falso para testes.
- Permissão de notificações no app (pedido no momento certo).

### Fora do escopo

- Preferências por categoria → 0032.
- Criação e tipos das notificações dentro do app → 0020, 0025 e 0036.
- Push para o administrador sobre pendências → incluído só se houver notificação dentro do app para ele (hoje não há; backlog).
- E-mail e SMS → fora do que foi pedido.
- Notificações agendadas no aparelho (sem servidor) → não adotadas.

## 2. Contexto

Até a Fase 3, os avisos existem **dentro do app**. Esta spec adiciona o **canal push**: cada notificação criada nas Fases 2 e 3 passa a gerar um envio de push (a de comunicado é criada pela 0036, executada depois, e usa este mesmo envio), se a preferência da categoria estiver ligada. O push sai por **job**, consumindo as notificações já gravadas, de modo que uma falha de envio não afeta a operação de negócio (mesma garantia dos eventos).

O corpo do push traz **só o necessário** (ex.: "Seu horário é amanhã às 10:00"), sem nome de terceiros nem dados sensíveis. Os **limites e exigências da Expo, do FCM e do APNs** (contas, credenciais, cota gratuita) estão "a conferir" e são **pergunta bloqueante** desta spec.

Decisões compartilhadas: dados pessoais e tokens completos fora de logs; segredos em variável de ambiente; testes com adaptador falso; RLS.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente e barbeiro |
| Decisão ou ação que muda | A pessoa é avisada mesmo com o app fechado |
| Resultado esperado | Push confiável, único por notificação e coerente com as preferências |
| Métrica de sucesso | Cada notificação elegível gera exatamente um push por dispositivo ativo |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O app pede permissão de notificações em um momento explicado ao usuário e registra o token da Expo no servidor, associado à conta, plataforma e dispositivo | Must | Given permissão concedida, When o app abre logado, Then o token fica registrado uma única vez por dispositivo |
| R2 | Ao sair da conta ou revogar a permissão, o token deixa de receber push | Must | Given logout, When chega uma notificação, Then o dispositivo não recebe push; Given a permissão revogada no sistema, When o app abre, Then o token é desativado no servidor |
| R3 | Cada notificação gerada pelo sistema produz um job de envio para os dispositivos ativos do destinatário, se a preferência da categoria estiver ligada | Must | Given categoria desligada, When a notificação é gerada, Then não há envio; Given ligada, Then há um envio por dispositivo |
| R4 | O envio é idempotente (chave única por notificação e dispositivo): a mesma notificação reprocessada não gera push duplicado | Must | Given o job repetido, When processa duas vezes, Then o dispositivo recebe um só push |
| R5 | O texto do push é fixo por tipo, sem nome de terceiros e sem dados sensíveis; o toque abre a tela relacionada | Must | Given um push de cancelamento, When o usuário toca, Then o app abre o detalhe do agendamento |
| R6 | Token reportado como inválido pela Expo é desativado; falhas temporárias (inclusive timeout da chamada à Expo) são repetidas com limite e espera crescente, e esgotado o limite o envio é registrado como falho, sem nova repetição | Must | Given token inválido, When o recibo indica erro, Then o token é desativado; Given timeout da Expo, When o job repete até o limite, Then o envio fica registrado como falho |
| R7 | A falha de envio nunca desfaz nem bloqueia a operação de negócio que gerou a notificação | Must | Given a Expo indisponível, When um agendamento é cancelado, Then o cancelamento conclui e o envio é repetido depois |
| R8 | Um usuário com vários dispositivos recebe em todos; o mesmo dispositivo com duas contas recebe só para a conta ativa | Must | Given dois dispositivos, When chega a notificação, Then ambos recebem; Given o mesmo dispositivo usado pela conta B e depois pela A, When a A entra, Then o token passa a pertencer só à A |
| R9 | Adaptador da Expo atrás de interface, com adaptador falso para testes; segredos só por variável de ambiente; tokens e textos não são logados por inteiro | Must | Given os logs de um envio, When inspeciona, Then não há token completo nem texto da notificação |
| R10 | Dados isolados por barbearia com RLS; o servidor só envia a destinatários com vínculo ativo na barbearia | Must | Given vínculo desativado, When chega a notificação, Then não há push |
| R11 | O app trata o estado "permissão negada" explicando como ativar e continua mostrando a lista dentro do app | Should | Given permissão negada, When abre a lista, Then todas as notificações aparecem normalmente |

## 5. Fluxos e estados

- **Caminho feliz:** o usuário entra → concede permissão → o token é registrado → um evento gera a notificação → o job envia o push → o toque abre a tela.
- **Vazio:** usuário sem dispositivo registrado não gera envio.
- **Carregando:** não se aplica ao envio; o app mostra o estado do pedido de permissão.
- **Erro:** permissão negada, token inválido, Expo indisponível (repetição), destinatário sem vínculo.
- **Sucesso parcial:** envio por dispositivo é independente; falha em um não bloqueia os outros.
- **Cancelamento/retry:** repetir o job, o registro ou a remoção do token não duplica.

## 6. Acceptance Criteria

- [ ] Given o adaptador falso, When uma notificação é gerada com preferência ligada, Then há um push por dispositivo ativo.
- [ ] Given o mesmo job executado duas vezes, When roda, Then não há push duplicado.
- [ ] Given um token inválido, When a Expo informa o erro, Then o token é desativado.
- [ ] Given a Expo indisponível, When o evento ocorre, Then a operação de negócio conclui e o envio é repetido.
- [ ] Given o logout, When uma notificação chega, Then o aparelho não recebe.
- [ ] Given a suíte de componente e o checklist manual em Android e iOS, When executados, Then o push chega e o toque abre a tela certa.

## 7. O que fazer

1. **Antes de planejar:** conferir as condições da Expo, do FCM e do APNs (pergunta bloqueante) e registrar em `INTEGRATIONS.md`.
2. Modelar `dispositivo_push` e o registro de envio, com `tenant_id`, RLS e migrations.
3. Implementar o domínio, a interface e os adaptadores da Expo e falso, o endpoint de dispositivos (`/v1/dispositivos`) e o job de envio com recibos.
4. Implementar no app a permissão, o registro do token, o tratamento de toque e os links profundos.
5. Escrever testes unitários, de integração (idempotência, RLS, falhas), de componente e o checklist manual; atualizar `API.md`, `SECURITY.md` e `INTEGRATIONS.md` (timeout, retry, falha).

## 8. O que não fazer

- Não enviar push de dentro das transações de negócio.
- Não colocar dados pessoais sensíveis no corpo do push.
- Não logar token completo, texto da notificação nem segredos.
- Não criar tipos novos de aviso (só entrega os existentes; o de comunicado é criado na 0036).
- Não commitar credenciais.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0020 e 0025 (notificações), 0032 (preferências) e `pg-boss` | Executar depois delas |
| Risco | iOS exige credenciais e conta de desenvolvedor que podem ser pagas | Conferir antes do plano; Android pode ser validado primeiro |
| Risco | O texto do push aparece na tela bloqueada | Texto mínimo e fixo por tipo (R5); preferências por categoria (0032) |
| Risco | Push não chega em aparelho com economia de bateria | Registrar no checklist manual; a lista dentro do app é o registro confiável |
| Risco | Spec com muitos requisitos Must | Mantida por ser habilitadora do canal; o `refine-spec` pode separar o app do servidor |

## 10. Resultado

- **Comando/verificação:** testes unitários e de integração com o adaptador falso, testes de componente e checklist manual do mobile com evidência.
- **Evidência esperada:** testes verdes; um push real recebido em Android e, se possível, iOS, sem dados pessoais na evidência.
- **Comportamento observável:** os avisos do app chegam como push, respeitam as preferências e abrem a tela certa.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Condições da Expo Notifications, do FCM e do APNs: contas e credenciais, limites do plano gratuito e exigências para iOS | viabilidade do push, principalmente no iOS | **Sim** | Bruno Lucildo |
| Decidido (2026-12-22): todos os tipos de aviso que já existem no app viram push, respeitando as preferências | escopo | — | Bruno Lucildo |
| Premissa: o pedido de permissão aparece após o primeiro login, com uma tela explicativa antes | experiência | Não | Bruno Lucildo |
| Premissa: o texto do push reutiliza o texto fixo da notificação dentro do app | conteúdo | Não | Bruno Lucildo |
| Timeout, repetições e período de verificação dos recibos | resiliência | Não (definidos no plano) | Bruno Lucildo |
| O dispositivo de push pertence à conta (global, como as sessões, ADR 0005) ou ao vínculo com a barbearia? As seções 1 e 7 falam em `tenant_id` e RLS na tabela de dispositivos. Sugestão: dispositivo da conta, sem `tenant_id`, com o envio filtrando por vínculo ativo (R10) | modelo de dados e RLS | Não (decidido no plano, antes das migrations) | Bruno Lucildo |
| Retenção do registro de envio e dos tokens desativados (token é dado pessoal indireto) | LGPD e dados | Não (definida no plano) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | Critérios adicionados a R2 (permissão revogada) e R8 (mesmo aparelho, duas contas); R4 com chave de idempotência; R6 com timeout e esgotamento de tentativas; esclarecido que o push de comunicado é ligado pela 0036 e que "link profundo" é navegação do toque; riscos e perguntas novas (tela bloqueada, dispositivo global ou por vínculo, retenção). Pergunta bloqueante sobre Expo, FCM e APNs mantida | Must sem critério para parte do requisito; integração sem falha e timeout; contradição aparente com a 0036 e a 0010; LGPD |
