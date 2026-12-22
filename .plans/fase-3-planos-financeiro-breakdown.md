# Breakdown — Fase 3: Planos e financeiro

- **Épico:** fase-3-planos-financeiro
- **Data:** 2026-12-22
- **Status:** specs criadas (11 em rascunho; 1 pergunta bloqueante: condições do Mercado Pago, na 0022)
- **Prompt original:** "Fase 3 — Planos e financeiro: cadastro de planos, contratação de assinaturas, controle de utilização, integração com pagamentos, controle de inadimplência, relatórios financeiros" e, por decisão de 2026-12-22, **estimativa de comissão do barbeiro com fechamento mensal** (`.docs/ROADMAP.md`), com o detalhamento do contexto inicial §3.2, §3.6, §3.8, §4.1 (Planos), §5.3, §5.4 e §5.5.

## 1. Objetivo

Vender e cobrar assinaturas mensais, controlar o uso dos benefícios nos atendimentos, tratar inadimplência, mostrar o financeiro e o dashboard ao administrador e calcular a estimativa de comissão do barbeiro com fechamento mensal. **Fecha o MVP** (Fases 1 a 3 com app básico). Depende das Fases 1 e 2.

## 2. Decisões compartilhadas

| Decisão | Valor | Origem |
| --- | --- | --- |
| Decisões das Fases 1 e 2 | `/v1`, `problem+json`, `X-Barbearia`, paginação, dinheiro em centavos, RLS por transação, auditoria, três papéis fixos, eventos por tabela transacional e job, SSE em memória, logs sem dados pessoais, notificações dentro do app | mapas das Fases 1 e 2 |
| Cobrança da mensalidade | o **Corteo gera uma cobrança por mês** (Pix ou link) e confirma por webhook; sem recorrência automática do gateway | usuário, 2026-12-22 |
| Gateway | Mercado Pago atrás de interface trocável; adaptador falso nos testes; condições do provedor a conferir | ADR 0015 |
| Só assinatura é cobrada | serviço avulso não é pago pelo app | `BUSINESS.md` 6.4 |
| Ciclo | mensal; vencimento no **mesmo dia da contratação** a cada mês (último dia em meses curtos) | usuário, 2026-12-22 |
| Uma assinatura viva por cliente | Pendente, Ativa ou Suspensa; no máximo uma por barbearia | `BUSINESS.md` 6.3 |
| Troca de plano | vale no próximo ciclo; créditos não usados do plano anterior não migram | usuário, 2026-12-22 |
| Cancelamento e alteração | cliente cancela direto (vale no fim do ciclo pago); alteração é solicitada e o administrador decide | usuário, 2026-12-22 |
| Benefícios e descontos | texto informativo no plano, sem cálculo de desconto | usuário, 2026-12-22 |
| Uso do plano | o cliente escolhe "usar plano" ao agendar; crédito reservado e devolvido se cancelar; Cliente ausente consome | usuário, 2026-12-22 |
| Suspensão por atraso | bloqueia só os créditos do plano; agendar avulso continua | usuário, 2026-12-22 |
| Dashboard | entra na Fase 3, como spec própria | usuário, 2026-12-22 |
| Comissão | preço do agendamento × percentual do barbeiro, com exceção por serviço; plano: mensalidade rateada por atendimentos por plano concluídos | ADR 0013 |
| Base do rateio | mensalidades **confirmadas no mês**; sem atendimento por plano, nada a ratear | usuário, 2026-12-22 |
| Arredondamento | **half-up** em cada parte (a soma pode diferir em centavos; o relatório mostra) | usuário, 2026-12-22 |
| Após o fechamento | atendimento concluído depois entra como **ajuste** no mês aberto seguinte | usuário, 2026-12-22 |
| Granularidade | 11 specs, passando um pouco do teto de 10 do skill | usuário, 2026-12-22 |

## 3. Specs (ordem de implementação)

| Ordem | Spec | Capacidade | Depende de | Paralelo com | Tamanho | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 0021 | `planos-cadastro` | Cadastro de planos: valor, serviços e quantidades, limite de agendamentos, regra de créditos, disponibilidade | Fase 1 (0005, 0006) | 0022 | M | rascunho |
| 0022 | `pagamentos-gateway` | Gateway atrás de interface (Mercado Pago), cobrança, webhook idempotente, registro manual e conciliação (habilitadora) | Fase 1 (0001, 0002, 0005) | 0021 | G | rascunho |
| 0023 | `assinaturas-gestao` | Assinatura: contratar, ciclo mensal, trocar plano, suspender, cancelar, reativar, solicitação de alteração | 0009, 0020, 0021, 0022 | — | G | rascunho |
| 0024 | `assinaturas-utilizacao` | Saldo de créditos, "usar plano" ao agendar, reserva e devolução, expiração e acúmulo, extrato | 0011, 0014, 0015, 0019, 0023 | 0025 | G | rascunho |
| 0025 | `inadimplencia` | Cobranças vencidas, tolerância, suspensão automática, regularização e avisos no app | 0020, 0022, 0023, 0024 | — | M | rascunho |
| 0026 | `financeiro-recebimentos` | Cobranças e pagamentos, pendentes e vencidos, inadimplentes, histórico no cliente e registro manual (web) | 0009, 0022, 0023, 0025 | 0029 | M | rascunho |
| 0027 | `financeiro-relatorios` | Faturamento, receita por plano, serviço e profissional, MRR, assinaturas, inadimplência e pendentes | 0019, 0023, 0026 | 0029 | M | rascunho |
| 0028 | `dashboard-administrativo` | Indicadores da barbearia com atalhos para as listagens | 0014, 0026, 0027 | 0029, 0031 | M | rascunho |
| 0029 | `comissao-configuracao` | Percentual de comissão por barbeiro e exceção por serviço | 0006, 0007 | 0026, 0027, 0028 | P | rascunho |
| 0030 | `comissao-estimativa-fechamento` | Cálculo (avulso e rateio), estimativa do mês, fechamento mensal e ajustes; telas do administrador e do barbeiro | 0019, 0022, 0024, 0029 | 0031 | G | rascunho |
| 0031 | `app-planos-cliente` | Planos no app: ver, contratar, pagar, plano atual, utilização, histórico, cancelar e solicitar alteração | 0010, 0016, 0022, 0023, 0024, 0025 | 0028, 0030 | G | rascunho |

Execução sempre sequencial pela iteração contínua "sequência do mapa"; "Paralelo com" só indica o que não depende entre si.

**Tamanho:** o mapa passa um pouco do teto de 10 specs por escolha do responsável. Passam de cerca de 8 requisitos Must: 0021 (9), 0022 (11), 0023 (11), 0024 (10), 0025 (9), 0030 (11), por compartilharem agregado, contrato e risco, e em parte por requisitos transversais (RLS, permissões, auditoria, logs). A 0030 mistura dois papéis (administrador e barbeiro) e a 0031 reúne várias telas; o `refine-spec` pode dividi-las.

## 4. Dependências

```mermaid
graph TD
  F12[Fases 1 e 2] --> S0021
  F12 --> S0022
  S0021 --> S0023
  S0022 --> S0023
  S0023 --> S0024
  F12 --> S0024
  S0022 --> S0025
  S0023 --> S0025
  S0024 --> S0025
  S0022 --> S0026
  S0023 --> S0026
  S0025 --> S0026
  S0023 --> S0027
  S0026 --> S0027
  S0026 --> S0028
  S0027 --> S0028
  F12 --> S0029
  S0022 --> S0030
  S0024 --> S0030
  S0029 --> S0030
  S0022 --> S0031
  S0023 --> S0031
  S0024 --> S0031
  S0025 --> S0031
```

## 5. Rastreabilidade do prompt

| Item do prompt (ROADMAP e contexto §3.2, §3.6, §3.8, §4.1, §5.3 a §5.5) | Spec |
| --- | --- |
| Cadastro de planos: nome, descrição, valor, serviços incluídos, quantidades, benefícios, regras, limite de agendamentos, disponibilidade | 0021 |
| Contratação de assinaturas; consultar, vincular, alterar plano, suspender, cancelar e reativar; histórico preservado | 0023 |
| Uma assinatura por cliente conforme as regras da barbearia | 0023 |
| Controle de utilização; limites; créditos que expiram ou acumulam; registro de consumo | 0024 (regra do plano em 0021) |
| Integração com pagamentos: gateway, confirmação por webhook, pagamento manual, histórico, prevenção de duplicidade | 0022 |
| Pagamentos pendentes e vencidos; vencimentos; histórico de cobranças | 0022 (regras) e 0026 (telas) |
| Inadimplência: identificar vencidos, tolerância, suspensão automática, aviso ao cliente, regularização | 0025 |
| Lista de inadimplentes (valor em aberto, vencimento, dias em atraso, histórico, status da assinatura) | 0026 |
| Relatórios: faturamento, receita por plano, serviço e profissional, MRR, assinaturas ativas e canceladas, inadimplência, pendentes | 0027 |
| Dashboard administrativo (indicadores gerais) | 0028 |
| Estimativa de comissão, percentual por barbeiro, exceção por serviço | 0029 (configuração) e 0030 (cálculo) |
| Fechamento mensal e rateio da mensalidade | 0030 |
| App do cliente: planos, benefícios, contratar, plano atual, utilização, vencimentos, histórico de pagamentos, cancelar ou solicitar alteração | 0031 |
| Estimativa visível ao barbeiro no app | 0030 |
| Avisos de vencimento, pagamento pendente e confirmação de pagamento (canal dentro do app) | 0025 (via módulo da 0020) |

## 6. Backlog (candidatas não criadas)

| Candidata | Por que ficou de fora | Quem decide |
| --- | --- | --- |
| Push e e-mail de cobrança, vencimento e confirmação | Decidido: push é da Fase 4; e-mail não pedido nesta fase | Bruno Lucildo |
| Outros períodos de cobrança (trimestral, anual) | O roteiro fala em plano mensal | Bruno Lucildo |
| Desconto calculado nos serviços | Decidido: benefícios são só texto | Bruno Lucildo |
| Multa, juros e cobrança extrajudicial | Não pedidos | Bruno Lucildo |
| Estorno, reembolso e devolução proporcional no cancelamento | Não pedidos | Bruno Lucildo |
| Cartão salvo e débito automático (recorrência do gateway) | Decidido: cobrança mensal gerada pelo Corteo | Bruno Lucildo |
| Exportação de relatórios e do fechamento para arquivo | Não pedida | Bruno Lucildo |
| Cancelamento automático de assinatura suspensa por atraso | Não pedido | Bruno Lucildo |
| Tolerância de 15 minutos e demais constantes como configuração por barbearia | Constantes por ora | Bruno Lucildo |
| Série histórica do MRR | Fora do que o roteiro pede | Bruno Lucildo |
| Avisos administrativos e comunicados | Sem fluxo definido | Bruno Lucildo |
| Caixa, despesas e lucro | Fase 5 | — |

## 7. Perguntas abertas

| Pergunta | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Condições do Mercado Pago: conta de pessoa física, Pix ou link, webhook, ambiente de teste e limites do plano gratuito | viabilidade da 0022 e de tudo que cobra | **Sim, para a 0022** | Bruno Lucildo |
| Pool único de mensalidades por mês e percentual base no rateio (premissas da 0030) | cálculo | Não | Bruno Lucildo |
| Receita por serviço e profissional incluir atendimentos por plano a preço de tabela (premissa da 0027) | relatórios | Não | Bruno Lucildo |
| Tolerância padrão de 5 dias e avisos 3 dias antes (premissas da 0025); geração da cobrança 5 dias antes (0023) | configuração | Não | Bruno Lucildo |
| Créditos acumulados sem teto (0021) | modelo | Não | Bruno Lucildo |

## 8. Ajustes pendentes em specs das Fases 1 e 2

- **0011 (Fase 2):** o agendamento ganha o campo "por plano"; a 0024 estende a criação de forma aditiva.
- **0014 e 0015 (Fase 2):** a agenda administrativa e o app oferecem "usar plano" quando há saldo (feito na 0024, que diz "Pagamento e uso de plano → Fase 3" na 0015).
- **0020 (Fase 2):** novos tipos de notificação (cobrança, vencimento, suspensão, pagamento confirmado) são criados pela 0025 sobre o mesmo módulo.
- **`BUSINESS.md` 6.3 e 6.5:** passam a registrar o ciclo mensal, a troca de plano, o arredondamento, a base do rateio e o ajuste pós-fechamento (feito junto desta entrega).
- **Mapa da Fase 2, §6:** a linha "Antecedência mínima para agendar" ficou desatualizada; a antecedência de 1 hora foi decidida depois.

## Resultado do refine-spec (2026-12-22)

Specs 0021 a 0031 refinadas (continuam em rascunho). Perguntas **bloqueantes** agora: 0022 (condições do Mercado Pago), **0024** (ciclo do crédito de agendamento feito com até 7 dias de antecedência; bloqueia R2 e R8) e **0030** (ajuste de atendimento por plano concluído após o fechamento; bloqueia só esse caso). Em aberto, não bloqueante: definição de "inadimplente" (BUSINESS.md §3 usa vencida além da tolerância; as specs 0025 a 0028 usam cobrança Vencida). Dependências do mapa a revisar: 0030 (app do barbeiro: 0010 e 0018) e 0026 (SSE: 0013 e 0014).
