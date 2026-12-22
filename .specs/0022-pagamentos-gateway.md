# 0022 — Cobrança e pagamentos (gateway)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** pagamentos-gateway
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende da Fase 1 (0001, 0002, 0005); ADRs 0008, 0015; `.docs/INTEGRATIONS.md` §1, `SECURITY.md`, `BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- Módulo `pagamentos`: **interface** de gateway e adaptador do **Mercado Pago**, mais um adaptador falso para testes.
- Entidade **cobrança** (valor, vencimento, estado, origem, referência externa) e **pagamento** (confirmação).
- Criação de cobrança a pedido de outro módulo (a 0023 pede a mensalidade a cada ciclo).
- **Webhook** do gateway com validação de autenticidade e **idempotência**.
- **Registro manual** de pagamento de mensalidade pelo administrador.
- **Reconciliação** por job de cobranças pendentes e histórico de cobranças.
- Evento de domínio "cobrança paga".

### Fora do escopo

- Geração mensal de cobranças e ciclo da assinatura → 0023.
- Vencimento, tolerância, suspensão e avisos → 0025.
- Telas de recebimentos e inadimplentes → 0026.
- Telas do cliente para pagar → 0031.
- Pagamento de serviço avulso (o app não processa) → fora do produto.
- Cartão salvo, estorno e reembolso → backlog.

## 2. Contexto

Só **assinaturas** são cobradas pelo app. O responsável decidiu que o **Corteo gera uma cobrança por mês** (Pix ou link) e a confirmação chega pelo **webhook**; a recorrência automática do gateway não é usada. O gateway fica atrás de uma interface trocável (ADR 0015), então o domínio nunca conhece o Mercado Pago.

O webhook não traz o cabeçalho `X-Barbearia`: a barbearia é resolvida pela **referência da cobrança**, com o papel administrativo do banco, e a partir daí a operação roda no contexto do tenant correto (ADR 0004).

As **condições do Mercado Pago** (conta de pessoa física, Pix ou link, webhook, ambiente de teste, limites do plano gratuito) estão "a conferir" e são **pergunta bloqueante** desta spec.

Decisões compartilhadas: dinheiro em centavos; segredos só em variável de ambiente; payload do gateway nunca logado por inteiro; E2E com o adaptador falso.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador e cliente (indiretamente) |
| Decisão ou ação que muda | A mensalidade passa a ser cobrada e confirmada sem conferência manual |
| Resultado esperado | Cobrança criada, paga ou registrada à mão, sem duplicidade |
| Métrica de sucesso | O mesmo aviso de pagamento recebido duas vezes confirma a cobrança uma só vez |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Existe uma interface de gateway (criar cobrança, consultar situação, validar notificação) com adaptador do Mercado Pago e adaptador falso | Must | Given o adaptador falso, When o teste cria e paga uma cobrança, Then o fluxo completo roda sem rede |
| R2 | Outro módulo cria uma cobrança informando valor em centavos, vencimento, origem (tipo e identificador) e pagador; a cobrança nasce Pendente. Estados da cobrança: Pendente, Vencida (transição feita pela 0025), Paga e Cancelada. Repetir o pedido da mesma origem e ciclo devolve a cobrança existente, sem criar outra | Must | Given os dados válidos, When cria, Then retorna a cobrança com os dados de pagamento (Pix ou link); Given o mesmo pedido repetido, When cria, Then devolve a mesma cobrança |
| R3 | O webhook valida a autenticidade da notificação e confirma a situação consultando o gateway antes de marcar a cobrança como Paga | Must | Given uma notificação sem assinatura válida, When chega, Then é recusada e nada muda |
| R4 | O processamento é idempotente: a mesma notificação ou o mesmo pagamento tratado mais de uma vez gera um único pagamento; cada notificação recebida é registrada com identificador externo único antes de ser processada (`API.md` §4) | Must | Given a notificação repetida, When processa duas vezes, Then há um só pagamento e um só evento |
| R5 | Cobrança Paga publica o evento "cobrança paga" (tabela de eventos transacional) e não pode ser paga de novo | Must | Given cobrança Paga, When chega outro pagamento, Then é registrado como divergência sem alterar a cobrança |
| R6 | O administrador registra manualmente o pagamento de uma mensalidade Pendente ou Vencida, com forma e data, e a cobrança passa a Paga | Must | Given cobrança Pendente, When registra, Then fica Paga com origem "manual" e auditoria; Given um barbeiro ou um cliente, When tenta registrar, Then recebe 403 |
| R7 | O administrador cancela uma cobrança Pendente (ex.: assinatura cancelada), sem apagar o histórico | Must | Given cobrança Pendente, When cancela, Then fica Cancelada e permanece no histórico |
| R8 | Um job concilia periodicamente cobranças Pendentes e Vencidas com o gateway, com timeout e repetição limitada | Must | Given webhook perdido, When o job roda, Then a cobrança paga é confirmada |
| R9 | O histórico de cobranças de uma origem e de um cliente é consultável com paginação; o administrador consulta o de qualquer cliente, o cliente só o próprio e o barbeiro não tem acesso | Must | Given um cliente, When consulta, Then lista as cobranças em ordem decrescente; Given o histórico de outro cliente, When consulta, Then recebe 403 ou 404; Given um barbeiro, Then recebe 403 |
| R10 | Segredos e payload bruto nunca são logados nem gravados em resposta de erro; dados pessoais do pagador seguem o mínimo | Must | Given um erro do gateway, When inspeciona os logs, Then não há segredo nem payload completo |
| R11 | O webhook resolve a barbearia pela referência da cobrança e executa no contexto do tenant correto | Must | Given duas barbearias, When chega pagamento de A, Then só A é alterada |

## 5. Fluxos e estados

- **Caminho feliz:** o módulo pede a cobrança → o gateway devolve Pix ou link → o cliente paga → o webhook confirma → a cobrança fica Paga e o evento é publicado.
- **Vazio:** cliente sem cobranças retorna coleção vazia.
- **Carregando:** não se aplica (API); as telas tratam.
- **Erro:** gateway indisponível (a criação falha com mensagem clara e o chamador tenta de novo), notificação inválida (recusada), divergência de valor (a cobrança não vira Paga e a divergência é registrada para revisão), cobrança inexistente.
- **Integração com o gateway:** toda chamada tem timeout; consultas e conciliação repetem de forma limitada, com espera crescente; a criação de cobrança só é repetida de forma segura (cobrança única por origem e ciclo); falha esgotada deixa a cobrança Pendente para a próxima conciliação e o registro manual segue disponível. Os valores de timeout, repetições e período ficam no plano e em `INTEGRATIONS.md`.
- **Sucesso parcial:** gravação do pagamento e do evento na mesma transação.
- **Cancelamento/retry:** repetir webhook, job e registro manual não duplica; cancelar cobrança Paga é recusado.

## 6. Acceptance Criteria

- [ ] Given o adaptador falso, When cria, paga e repete a notificação, Then a cobrança fica Paga uma única vez com um evento.
- [ ] Given uma notificação com assinatura inválida, When chega, Then recebe resposta de recusa e nada muda.
- [ ] Given o registro manual, When o administrador informa o pagamento, Then a cobrança fica Paga e há auditoria.
- [ ] Given um webhook perdido, When o job de conciliação roda, Then a cobrança é confirmada.
- [ ] Given duas barbearias, When chega pagamento de uma, Then a outra permanece intacta.
- [ ] Given o E2E de API (Playwright) com o adaptador falso, When roda, Then cobre criar, pagar, repetir, manual e cancelar.

## 7. O que fazer

1. **Antes de planejar:** conferir as condições do Mercado Pago (pergunta bloqueante) e registrar o resultado em `INTEGRATIONS.md` e, se mudar algo, em ADR.
2. Modelar `cobranca` e `pagamento`, com `tenant_id`, RLS e migrations; definir a interface e os dois adaptadores.
3. Implementar casos de uso, o endpoint do webhook (`/v1/webhooks/mercado-pago`) e os de histórico, registro manual e cancelamento.
4. Implementar o job de conciliação (pg-boss) e a validação de autenticidade.
5. Escrever testes unitários, de integração (idempotência, RLS) e E2E; atualizar `API.md`, `SECURITY.md` e `INTEGRATIONS.md` (timeout, retry, idempotência).

## 8. O que não fazer

- Não usar a recorrência automática do gateway.
- Não acoplar o domínio ao Mercado Pago.
- Não processar pagamento de serviço avulso.
- Não confiar no corpo do webhook sem validar e consultar o gateway.
- Não commitar credenciais nem logar payload completo.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | Fase 1 (esqueleto, tenant, papéis) e `pg-boss` (ADR 0008) | Executar na ordem do mapa |
| Risco | Condições do plano gratuito ou da conta de pessoa física inviabilizarem o provedor | Conferir antes do plano; a interface permite trocar de gateway |
| Risco | Webhook perdido ou repetido | Idempotência e conciliação por job |
| Risco | Spec com muitos requisitos Must | Mantida por ser habilitadora de 0023, 0025, 0026 e 0031 |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (idempotência, RLS) e E2E de API com Playwright usando o adaptador falso.
- **Evidência esperada:** testes verdes; um teste manual no ambiente de testes do provedor registrado sem dados reais.
- **Comportamento observável:** cobranças são criadas, confirmadas por webhook ou manualmente e nunca pagas duas vezes.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Condições do Mercado Pago: conta de pessoa física, Pix ou link, webhook, ambiente de teste e limites gratuitos | viabilidade da integração | **Sim** | Bruno Lucildo |
| Decidido (2026-12-22): o Corteo gera uma cobrança por mês; sem recorrência automática do gateway | modelo de cobrança | — | Bruno Lucildo |
| Premissa: ao receber o webhook, a situação é consultada ao gateway antes de confirmar | segurança | Não | Bruno Lucildo |
| Timeout, repetições e período da conciliação | resiliência | Não (definidos no plano) | Bruno Lucildo |
| Pergunta (parte das condições do provedor): validade do Pix ou link e como obter novos dados de pagamento para cobrança Pendente ou Vencida cujo Pix expirou (a 0031 mostra "como pagar" também na Vencida) | experiência de pagamento | Não | Bruno Lucildo |
| Pergunta (sugestão: lista de divergências visível ao administrador, sem tela nesta fase): onde o administrador vê pagamentos divergentes | operação | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R2: estados da cobrança (inclui Vencida da 0025) e idempotência da criação; R4: registro único da notificação; R6: critério de 403; R9: permissões do histórico; §5: integração (timeout, retry, falha) e divergência; duas perguntas não bloqueantes. Pergunta bloqueante das condições do Mercado Pago preservada | Estado Vencida usado em R6 sem definição, permissão de leitura ausente, integração sem política de falha, idempotência da criação; R8: conciliação inclui Vencidas (pagamento após o vencimento) |
