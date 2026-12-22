# 0037 — Administrador no app: agenda e dashboard

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-admin-agenda
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0010 (Fase 1), 0014, 0019, 0028 e 0033; `.docs/BUSINESS.md` §2

## 1. Escopo

### Dentro do escopo

- **Navegação do administrador** no app (mesma base de código), exibida a quem tem vínculo de administrador.
- **Agenda geral** da barbearia: dia, semana e mês (contagem por dia), por profissional ou geral, em modo de leitura.
- **Dashboard** em leitura, com os indicadores da 0028 adaptados à tela do celular.
- **Confirmar** e **cancelar** agendamentos pelo app.
- Atualização ao vivo da agenda e do dashboard (0013).

### Fora do escopo

- Criar, editar e trocar profissional de agendamentos → web (0014).
- Aprovar solicitações, inadimplentes e registro de pagamento → 0038.
- Relatórios financeiros e cadastros (clientes, planos, comissão) → web.
- Mudança de status do atendimento pelo administrador (Em atendimento, Concluído) → web (0019) e barbeiro.
- Notificações dirigidas ao administrador, inclusive push → backlog (não há tipos definidos); o administrador não recebe push nesta fase.

## 2. Contexto

O contexto diz que o administrador tem "acesso prioritário pela web, com possibilidade de acesso mobile". O responsável escolheu um **conjunto enxuto**: acompanhar a agenda e o dashboard e **confirmar ou cancelar** pelo celular, mais decisões e financeiro básico na 0038. O que exige formulários longos (criar e editar agendamento, cadastros) **fica na web**.

O app reutiliza as **regras e endpoints** já existentes: o cancelamento administrativo (0011), a confirmação (0019) e as consultas da agenda (0014) e do dashboard (0028). O papel do administrador no app é o mesmo vínculo da web; o app só mostra a navegação correta.

Decisões compartilhadas: dados pessoais fora de logs; CPF e dados sensíveis não aparecem; RLS; SSE da 0013; estados vazio, carregando e erro; testes de componente no mobile.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O administrador acompanha e age sobre a agenda longe do computador |
| Resultado esperado | Visão confiável do dia e ação rápida de confirmar ou cancelar |
| Métrica de sucesso | Cancelar pelo app libera o horário, visto ao vivo na web |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Conta com vínculo de administrador ativo vê a navegação do administrador; as demais não | Must | Given um vínculo de cliente, When abre o app, Then não vê a navegação do administrador |
| R2 | A agenda geral mostra dia, semana e mês (contagem por dia) com filtro por profissional e por status, em leitura | Must | Given o filtro por profissional, When aplica, Then vê só os agendamentos dele |
| R3 | O detalhe do agendamento mostra cliente (nome), serviços, profissional, horário, status, observações e histórico de status, sem CPF nem outros dados sensíveis | Must | Given um agendamento, When abre o detalhe, Then não há CPF nem data de nascimento |
| R4 | O administrador confirma um agendamento Agendado pelo app, com as regras da 0019 | Must | Given um Agendado, When confirma, Then o status vira Confirmado |
| R5 | O administrador cancela um agendamento (Agendado ou Confirmado) antes do atendimento, com confirmação explícita e motivo opcional (texto curto, guardado no agendamento pela 0011 R7, visível só ao administrador; não vai ao cliente nem à notificação), e o horário é liberado | Must | Given um Confirmado, When cancela com motivo, Then o status vira Cancelado, o horário volta a ser oferecido e o motivo consta no detalhe do administrador; Given o cancelamento sem motivo, Then é aceito; Given o mesmo agendamento, When o cliente o consulta, Then não vê o motivo |
| R6 | O dashboard mostra os indicadores principais (agendamentos do dia, próximos, concluídos, cancelamentos e ausências, assinaturas ativas e inadimplentes, faturamento do mês, MRR, pendentes) com os mesmos números da web | Must | Given dados conhecidos, When compara com a web, Then os números coincidem |
| R7 | A agenda e o dashboard se atualizam ao vivo pelo fluxo da 0013 e reconsultam ao reconectar | Should | Given a agenda aberta, When um cliente agenda, Then o item aparece |
| R8 | Somente administradores usam os endpoints de confirmar e cancelar administrativos; ações geram auditoria sem dados pessoais | Must | Given um barbeiro, When chama o cancelamento administrativo, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS; troca de barbearia disponível para quem tem mais de um vínculo | Must | Given dois vínculos, When troca de barbearia, Then a agenda muda |
| R10 | Estados vazio, carregando e erro; tema claro e escuro; acessibilidade AA; nenhum dado pessoal em log do app | Should | Given um dia sem agendamentos, When abre, Then vê o estado vazio |

## 5. Fluxos e estados

- **Caminho feliz:** abrir a agenda → escolher o dia → abrir um agendamento → confirmar ou cancelar.
- **Vazio:** dia sem agendamentos mostra estado vazio.
- **Carregando:** esqueletos; botões de ação bloqueados durante o envio.
- **Erro:** transição inválida (422), mudança concorrente (409), sem permissão (403), sem rede.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** confirmar e cancelar repetidos são idempotentes.

## 6. Acceptance Criteria

- [ ] Given um administrador, When abre o app, Then vê a agenda geral e o dashboard.
- [ ] Given um agendamento Agendado, When o administrador confirma pelo app, Then a web mostra Confirmado.
- [ ] Given um agendamento, When o administrador cancela pelo app, Then o horário é liberado.
- [ ] Given um cliente, When tenta abrir telas do administrador, Then é recusado.
- [ ] Given o dashboard no app e na web, When comparados, Then os números coincidem.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile é executado.

## 7. O que fazer

1. Criar a navegação condicional do administrador e as telas de agenda, detalhe e dashboard.
2. Consumir os endpoints existentes (agenda 0014, dashboard 0028, confirmar 0019, cancelar 0011); ajustar `API.md` se algum campo precisar de versão resumida para o app.
3. Integrar o fluxo ao vivo da 0013.
4. Garantir permissões, auditoria e ausência de dados sensíveis.
5. Escrever testes de componente, de integração (papéis) e executar o checklist manual.

## 8. O que não fazer

- Não criar nem editar agendamentos no app.
- Não duplicar regras de negócio no app.
- Não mostrar CPF, e-mail nem data de nascimento do cliente.
- Não incluir E2E nativo além do definido na 0041.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0010, 0014, 0019, 0028 e 0033 | Executar depois delas |
| Risco | Cancelamento acidental | Confirmação explícita |
| Risco | Dashboard pesado no celular | Blocos independentes e consultas existentes; medir na 0039 |
| Risco | Conta com papéis diferentes em barbearias diferentes | Navegação decidida por vínculo da barbearia selecionada |
| Risco | A 0010 (R7) manda o administrador para a web; esta spec passa a mostrar-lhe a navegação do administrador | Esta spec substitui esse comportamento da 0010 para o vínculo de administrador; o teste de componente da 0010 correspondente é atualizado aqui |
| Dependência | O mapa lista a 0033 como dependência, mas nenhum requisito desta spec usa o push | Mantida a ordem do mapa; ver divergência no relatório do refinamento |

## 10. Resultado

- **Comando/verificação:** testes de componente, de integração de papéis e checklist manual do mobile com evidência.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o administrador acompanha a agenda e o dashboard pelo app e confirma ou cancela atendimentos.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o administrador no app vê agenda e dashboard (leitura), confirma e cancela, decide solicitações e vê inadimplentes com registro manual | escopo | — | Bruno Lucildo |
| Premissa: a agenda do administrador no app não permite criar nem editar | escopo | Não | Bruno Lucildo |
| Premissa: o administrador não recebe push nesta fase | notificações | Não | Bruno Lucildo |
| Decidido (2026-12-22): o cancelamento pelo administrador guarda motivo opcional (texto curto) no agendamento, campo da 0011 R7, não exibido ao cliente nem enviado na notificação | modelo de dados e privacidade | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R5: motivo opcional decidido (campo da 0011 R7, só o administrador o vê) com critérios; pergunta de §11 substituída por decisão | Decisão do responsável no quiz das perguntas abertas |
| 2026-12-22 | Escopo sem "push ao administrador" (contradizia a premissa e o backlog do mapa); R5 com os status que podem ser cancelados (Agendado ou Confirmado); riscos sobre a 0010 R7 e a dependência 0033; pergunta sobre o motivo do cancelamento, que a 0011 não guarda | Contradição interna; conflito com a 0010; campo sem origem |
