# 0025 — Inadimplência

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** inadimplencia
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0020, 0022, 0023 e 0024; `.docs/BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- Identificação de cobranças **vencidas** por job, mudando o estado para Vencida.
- **Tolerância** configurável pelo administrador (dias após o vencimento).
- **Suspensão automática** da assinatura após a tolerância, configurável (ligada ou desligada).
- **Regularização:** pagamento da cobrança (gateway ou manual) reativa a assinatura suspensa por atraso.
- **Avisos dentro do app** ao cliente: vencimento próximo, pagamento pendente, vencida, suspensão e pagamento confirmado.
- Configuração de inadimplência pelo administrador na web.

### Fora do escopo

- Criação das cobranças e confirmação de pagamento → 0022 e 0023.
- Lista de inadimplentes, valor em aberto e histórico de cobranças (telas) → 0026.
- Bloqueio dos créditos na suspensão (efeito) → 0024.
- Push e e-mail de cobrança → Fase 4 e backlog.
- Cobrança extrajudicial, multa e juros → não pedidos.

## 2. Contexto

A cobrança mensal vence; passado o prazo de **tolerância**, a assinatura pode ser **suspensa automaticamente**. A suspensão bloqueia **só os créditos do plano**; o cliente continua podendo agendar avulso (decidido). Pagar, pelo gateway ou manualmente, **regulariza** e reativa a assinatura.

Os avisos usam o módulo de notificações da Fase 2 (0020): lista no app, ao vivo, texto fixo por tipo, sem push nesta fase. A reação ao pagamento vem do evento "cobrança paga" (0022), processado por job.

Decisões compartilhadas: eventos por tabela e job; fuso da barbearia; auditoria das configurações; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (configura), cliente (é avisado e regulariza) |
| Decisão ou ação que muda | O atraso é tratado por regra, sem acompanhamento manual diário |
| Resultado esperado | Vencidas detectadas, suspensão no prazo configurado e regularização imediata ao pagar |
| Métrica de sucesso | Cobrança vencida além da tolerância suspende a assinatura sem intervenção, e o pagamento a reativa |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Um job marca como Vencida a cobrança Pendente de assinatura cujo vencimento passou, isto é, a partir do dia seguinte ao dia de vencimento (fuso da barbearia) | Must | Given vencimento ontem, When o job roda, Then a cobrança fica Vencida |
| R2 | O administrador configura a tolerância em dias inteiros (0 a 30) e se a suspensão automática está ligada | Must | Given tolerância 3, When consulta a configuração, Then o valor aparece; Given 45, Then recebe 422 |
| R3 | Passada a tolerância sem pagamento, e com a suspensão ligada, a assinatura Ativa é suspensa por atraso, uma vez; a tolerância esgota quando os dias em atraso passam do valor configurado (tolerância 0: suspende no primeiro dia de atraso) | Must | Given vencimento há 4 dias e tolerância 3, When o job roda duas vezes, Then há uma só suspensão; Given vencimento há 3 dias e tolerância 3, When o job roda, Then a assinatura segue Ativa |
| R4 | Pagamento de cobrança Vencida (gateway ou manual) reativa a assinatura suspensa por atraso e registra a regularização | Must | Given assinatura suspensa por atraso, When a cobrança é paga, Then a assinatura volta a Ativa |
| R5 | Assinatura suspensa pelo administrador (manual) não é reativada pelo pagamento | Must | Given suspensão manual, When o pagamento chega, Then continua Suspensa |
| R6 | O cliente recebe aviso no app para: vencimento próximo, pagamento pendente, cobrança vencida, suspensão e pagamento confirmado, sem duplicar o mesmo aviso | Must | Given cobrança vencida, When o job roda, Then uma só notificação "vencida" é criada |
| R7 | O vencimento próximo é avisado com antecedência fixa de 3 dias e o aviso de pendente reaparece só uma vez após o vencimento | Should | Given cobrança que vence em 3 dias, When o job roda, Then o cliente é avisado uma vez |
| R8 | A suspensão e a regularização geram evento de domínio, histórico na assinatura e auditoria quando manuais | Must | Given a suspensão automática, When ocorre, Then o histórico mostra o motivo "atraso" |
| R9 | Tolerância e suspensão automática valem por barbearia e podem ser alteradas a qualquer momento, sem efeito retroativo sobre suspensões já feitas | Must | Given tolerância alterada, When o job roda, Then usa o valor novo apenas para as não suspensas |
| R10 | Dados isolados por barbearia com RLS; somente administrador altera a configuração | Must | Given um cliente, When tenta alterar a configuração, Then recebe 403 |
| R11 | A assinatura Cancelada não é suspensa nem reativada por esta spec, mas suas cobranças Vencidas seguem o ciclo de inadimplência: continuam Vencidas, contam como inadimplência ao passar da tolerância e o pagamento delas apenas regulariza a cobrança (sem reativar a assinatura Cancelada); o job não gera avisos de suspensão para ela | Must | Given assinatura Cancelada com cobrança Vencida há 4 dias e tolerância 3, When o job roda, Then a assinatura segue Cancelada, a cobrança segue Vencida e conta como inadimplência; Given o pagamento dessa cobrança, When confirmado, Then a cobrança fica Paga e a assinatura continua Cancelada |

## 5. Fluxos e estados

- **Caminho feliz:** cobrança vence → Vencida → tolerância passa → assinatura Suspensa → cliente paga → Ativa.
- **Vazio:** sem cobranças vencidas, nada acontece.
- **Carregando:** tela de configuração com botão bloqueado no envio.
- **Erro:** valor de tolerância inválido (422), sem permissão (403), falha do job (repetido, idempotente).
- **Sucesso parcial:** cada assinatura é processada em transação própria; falha em uma não impede as outras.
- **Cancelamento/retry:** o job é idempotente por cobrança e por assinatura.

## 6. Acceptance Criteria

- [ ] Given uma cobrança vencida dentro da tolerância, When o job roda, Then a assinatura segue Ativa e o cliente é avisado.
- [ ] Given a tolerância esgotada com suspensão ligada, When o job roda, Then a assinatura é suspensa por atraso.
- [ ] Given a suspensão automática desligada, When a tolerância esgota, Then nada é suspenso.
- [ ] Given o pagamento de uma cobrança vencida, When confirmado, Then a assinatura volta a Ativa e o cliente é avisado.
- [ ] Given o mesmo job executado duas vezes, When roda, Then não há avisos nem suspensões duplicados.
- [ ] Given o E2E de API (Playwright) com relógio controlado, When roda, Then cobre vencer, suspender e regularizar.

## 7. O que fazer

1. Modelar a configuração de inadimplência por barbearia e o motivo da suspensão na assinatura, com RLS e migrations.
2. Implementar o domínio (vencimento, tolerância, suspensão, regularização) com TDD e os jobs idempotentes (pg-boss).
3. Consumir o evento "cobrança paga" e emitir as notificações pela 0020.
4. Criar o endpoint e a tela de configuração na web (`/v1/configuracao-inadimplencia`).
5. Escrever testes unitários, de integração e E2E com relógio controlado; atualizar `API.md` e `OBSERVABILITY.md` (métricas dos jobs).

## 8. O que não fazer

- Não implementar multa, juros nem cobrança externa.
- Não bloquear agendamento avulso.
- Não reativar assinatura suspensa manualmente.
- Não enviar push nem e-mail.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0022 (cobrança paga), 0023 (estados), 0024 (efeito nos créditos) e 0020 (avisos) | Executar depois delas |
| Risco | Fuso e virada de dia errados | Datas no fuso da barbearia e testes de bordas |
| Risco | Avisos duplicados | Chave única por cobrança e tipo de aviso |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (jobs, RLS) e E2E Playwright de API com relógio controlado.
- **Evidência esperada:** testes verdes cobrindo vencimento, tolerância, suspensão e regularização.
- **Comportamento observável:** assinaturas em atraso são suspensas no prazo configurado e voltam ao pagar.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): a suspensão bloqueia só os créditos do plano | regra | — | Bruno Lucildo |
| Premissa: tolerância padrão de 5 dias e suspensão automática ligada para barbearias novas | configuração | Não | Bruno Lucildo |
| Premissa: aviso de vencimento próximo 3 dias antes | experiência | Não | Bruno Lucildo |
| Premissa: assinatura suspensa por atraso permanece suspensa até regularizar ou o administrador cancelar; não há cancelamento automático | regra | Não | Bruno Lucildo |
| Pergunta (sugestão: só reativa quando não restar cobrança Vencida da assinatura): pagamento de uma de várias cobranças Vencidas reativa a assinatura? | R4 | Não | Bruno Lucildo |
| Pergunta (sugestão: "pendente" avisa quando a cobrança do ciclo é gerada, "vencimento próximo" 3 dias antes e "vencida" ao virar Vencida; o "pendente" que reaparece após o vencimento do R7 seria o próprio aviso "vencida"): quando exatamente cada aviso sai | R6 e R7 | Não | Bruno Lucildo |
| Pergunta (sugestão: o job desta spec cancela a assinatura Pendente quando a primeira cobrança vira Vencida, conforme a premissa da 0023): quem executa o cancelamento automático da assinatura Pendente | 0023 e R3 (que só suspende Ativa) | Não | Bruno Lucildo |
| Decidido (2026-12-22): cancelar a assinatura com cobranças Vencidas as mantém devidas e visíveis ao administrador (0023 R13); aqui isso vale como R11 | inadimplência | — | Bruno Lucildo |
| Decidido (2026-12-22): inadimplente é o cliente com cobrança Vencida **além da tolerância** (`BUSINESS.md` §3); a cobrança Vencida dentro da tolerância aparece como "vencida" e não entra nas listas e totais de inadimplentes | listas, totais e dashboard | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R1: momento exato do vencimento; R3: regra da fronteira da tolerância com critério extra; quatro perguntas não bloqueantes (reativação com várias Vencidas, momento dos avisos, cancelamento da Pendente, definição de inadimplente versus `BUSINESS.md`) | Bordas ambíguas, avisos sobrepostos e divergência de vocabulário com o `BUSINESS.md` |
| 2026-12-22 | Definição de inadimplente decidida (além da tolerância, como no BUSINESS.md); requisitos de lista e totais a alinhar ao ler esta decisão | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | **R11 novo (Must)**: assinatura Cancelada não é suspensa nem reativada, e suas cobranças Vencidas seguem como inadimplência até o pagamento | Decisão do responsável no quiz das perguntas abertas |
