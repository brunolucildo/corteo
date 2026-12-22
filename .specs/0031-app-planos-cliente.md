# 0031 — Planos no app do cliente

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-planos-cliente
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0010 (Fase 1), 0016, 0022, 0023, 0024 e 0025; `.docs/BUSINESS.md` §4 e §6.3

## 1. Escopo

### Dentro do escopo

- Telas do cliente no app:
  - **planos disponíveis** e seus benefícios;
  - **contratar** uma assinatura e pagar a primeira cobrança;
  - **plano atual**, com **utilização** (saldo e extrato) e **vencimentos**;
  - **histórico de pagamentos** e cobrança em aberto;
  - **cancelar** a assinatura e **solicitar alteração** de plano.
- **Plano atual** na tela inicial do app.
- Atualização ao vivo e testes de componente.

### Fora do escopo

- Regras de planos, assinaturas, créditos, cobrança e inadimplência → 0021, 0023, 0024, 0022 e 0025.
- A opção "usar plano" ao agendar → 0024.
- Avisos de cobrança (lista de notificações) → 0020 e 0025.
- Push → Fase 4; preferências e perfil → Fase 4.
- Pagamento de serviço avulso → fora do produto.

## 2. Contexto

O cliente contrata, acompanha e cancela o plano pelo app. A **cobrança é gerada pelo Corteo** (Pix ou link do Mercado Pago, 0022): o app mostra os dados de pagamento e a confirmação chega pelo gateway, sem o app processar o pagamento. **Cancelar** é direto e vale no fim do ciclo pago; **alterar plano** é solicitado e o administrador decide (0023).

O saldo de créditos e o extrato vêm da 0024. O app não calcula valores: exibe o que a API devolve.

Decisões compartilhadas: testes só de componente no mobile; estados vazio, carregando e erro; fuso da barbearia; dados pessoais e dados de pagamento fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente |
| Decisão ou ação que muda | O cliente assina, paga, acompanha e cancela o plano sozinho |
| Resultado esperado | Fluxo claro de contratação e acompanhamento do plano |
| Métrica de sucesso | Um cliente de teste contrata um plano no app e o administrador vê a assinatura na web |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O cliente vê os planos disponíveis com nome, valor mensal, serviços incluídos com quantidades, regra de créditos e benefícios em texto | Must | Given dois planos disponíveis, When abre "Planos", Then vê os dois com os detalhes |
| R2 | O cliente contrata um plano; o app mostra a cobrança gerada (Pix ou link) e o estado "aguardando pagamento" | Must | Given um plano, When confirma a contratação, Then vê os dados de pagamento e o estado Pendente |
| R3 | Com assinatura Pendente, Ativa ou Suspensa, o app não permite contratar outro plano; orienta a solicitar alteração (Ativa ou Suspensa) ou a pagar ou cancelar a atual (Pendente, conforme pergunta da 0023 §11) | Must | Given assinatura Ativa, When tenta contratar, Then vê a orientação; Given assinatura Pendente, When tenta contratar, Then vê a cobrança em aberto e a opção de cancelar |
| R4 | O app mostra o plano atual, estado, próximo vencimento, saldo por serviço e extrato de utilização | Must | Given uma assinatura Ativa, When abre "Meu plano", Then vê saldo e vencimento corretos |
| R5 | O app mostra a cobrança em aberto com os dados de pagamento e o histórico de pagamentos | Must | Given cobrança Vencida, When abre, Then a vê destacada com como pagar |
| R6 | O cliente cancela a assinatura com confirmação, ciente de que vale no fim do ciclo pago | Must | Given assinatura Ativa, When cancela, Then o app mostra a data em que termina |
| R7 | O cliente solicita a alteração de plano escolhendo o novo plano, e acompanha o estado (pendente, aprovada, recusada) | Must | Given uma solicitação, When abre o plano, Then vê o estado e, se recusada, o motivo |
| R8 | A tela inicial do app mostra o plano atual resumido (nome, saldo e vencimento), ou a chamada para conhecer os planos | Should | Given assinatura Ativa, When abre o app, Then vê o resumo no início |
| R9 | As telas se atualizam ao vivo (pagamento confirmado, suspensão, mudanças), pelo fluxo SSE já usado nas telas do cliente (0016), e reconsultam ao reconectar | Should | Given a tela aberta, When o pagamento é confirmado, Then o estado muda para Ativa |
| R10 | Estados vazio, carregando e erro; tema claro e escuro; rótulos de acessibilidade | Should | Given nenhum plano disponível, When abre "Planos", Then vê o estado vazio |
| R11 | Dados de pagamento e dados pessoais nunca aparecem em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados de pagamento nem pessoais |

## 5. Fluxos e estados

- **Caminho feliz:** abrir planos → escolher → contratar → ver a cobrança e pagar fora do app (Pix ou link) → assinatura Ativa.
- **Vazio:** sem planos disponíveis, sem assinatura ou sem histórico: mensagens com ação.
- **Carregando:** indicadores por tela; botões bloqueados durante o envio, com chave de idempotência.
- **Erro:** plano indisponível, assinatura duplicada (409), gateway indisponível (mensagem e nova tentativa), sem rede.
- **Sucesso parcial:** contratação cria a assinatura e a cobrança juntas; falha desfaz as duas.
- **Cancelamento/retry:** repetir a contratação não duplica (chave de idempotência); repetir o cancelamento é idempotente.

## 6. Acceptance Criteria

- [ ] Given um cliente sem assinatura, When contrata um plano, Then a assinatura Pendente e a cobrança existem e o app mostra como pagar.
- [ ] Given o pagamento confirmado, When a tela está aberta, Then o plano passa a Ativa sem recarregar.
- [ ] Given assinatura Ativa, When o cliente cancela, Then vê a data de término e a assinatura segue ativa até lá.
- [ ] Given uma solicitação de alteração, When o administrador decide, Then o cliente vê o resultado.
- [ ] Given uma falha de rede após o envio, When repete a contratação, Then não cria duas assinaturas.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile (`QA.md` §5) é executado em Android e iOS.

## 7. O que fazer

1. Criar a navegação e as telas de planos, contratação, "Meu plano", cobrança e histórico.
2. Consumir o cliente gerado de planos, assinaturas, créditos e cobranças, com chave de idempotência no envio.
3. Criar o resumo do plano na tela inicial e integrar o fluxo ao vivo já usado pela 0016.
4. Implementar estados, tema e acessibilidade.
5. Escrever os testes de componente e executar o checklist manual.

## 8. O que não fazer

- Não processar pagamento dentro do app nem guardar dados de cartão.
- Não calcular saldo, valores nem datas no app.
- Não oferecer desconto nem preço de serviço avulso.
- Não incluir E2E nativo (decisão registrada).
- Não registrar dados de pagamento em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0010, 0016 (navegação do cliente), 0022, 0023, 0024 e 0025 | Executar depois delas |
| Risco | Abrir link de pagamento externo no app e voltar | Reconsulta ao voltar ao app e confirmação ao vivo |
| Risco | iOS indisponível para verificação | Registrar a limitação e testar em Android e simulador quando possível |
| Risco | Spec grande (contratar, acompanhar e cancelar) | Mantida por compartilhar a navegação; reavaliar no refinamento |

## 10. Resultado

- **Comando/verificação:** suíte de componente do mobile e checklist manual de `QA.md` §5 com evidência no modelo de §7.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais nem de pagamento.
- **Comportamento observável:** o cliente contrata, paga, acompanha o saldo e cancela o plano pelo app.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): cancelamento direto, no fim do ciclo pago; alteração solicitada e decidida pelo administrador | fluxo | — | Bruno Lucildo |
| Premissa: o pagamento acontece fora do app (Pix copia e cola ou link do gateway), sem tela de cartão | escopo | Não | Bruno Lucildo |
| Premissa: a chave de idempotência da contratação é gerada pelo app por tentativa | duplicidade | Não | Bruno Lucildo |
| Solicitações de cancelamento com motivo (premissa: sem motivo obrigatório) | experiência | Não | Bruno Lucildo |
| Premissa: o motivo da recusa (R7) é o motivo opcional da 0023 R6; sem motivo, o app mostra só "recusada" | experiência | Não | Bruno Lucildo |
| Pergunta: cobrança com Pix ou link expirado (ver 0022 §11) | R5 | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R3: orientação para assinatura Pendente com critério; R9 e §7: ao vivo referenciado à 0016 (0013 não é dependência do mapa); premissa do motivo da recusa; pergunta sobre Pix expirado | Fluxo da Pendente indefinido, dependência fora do mapa e motivo da recusa sem origem na 0023 |
