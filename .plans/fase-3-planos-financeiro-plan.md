# Plano de fase — Fase 3: Planos e financeiro

- **Status:** rascunho
- **Fase:** 3 de 5 — **fecha o MVP** (Fases 1 a 3, com app básico)
- **Mapa:** `.plans/fase-3-planos-financeiro-breakdown.md`
- **Data:** 2026-12-22

## 1. Objetivo e resultado observável

Vender e cobrar assinaturas mensais, controlar o uso dos benefícios nos atendimentos, tratar inadimplência, mostrar financeiro e dashboard ao administrador e calcular a estimativa de comissão do barbeiro com fechamento mensal.

**Resultado observável:**
- Administrador cadastra planos; cliente contrata e paga (Pix ou link do Mercado Pago, confirmação por webhook) pelo app.
- Cliente usa créditos do plano ao agendar; saldo, reserva e devolução corretos.
- Cobrança vencida além da tolerância suspende os créditos; regularização reativa.
- Administrador vê recebimentos, relatórios (faturamento, MRR, inadimplência) e dashboard.
- Barbeiro vê a estimativa de comissão; o administrador fecha o mês.

## 2. Pré-requisitos

- Fases 1 e 2 concluídas (critério de saída verificado).
- **Condições do Mercado Pago conferidas e registradas** antes do plano da 0022 (ver §6).
- Specs 0021–0031 refinadas e promovidas a `pronta`.
- Decisões do refine-spec confirmadas: crédito sai do ciclo da criação (0024), ajuste por plano com valor do mês original (0030), inadimplente = vencida além da tolerância.
- Dependências do mapa a revisar: 0030 (app do barbeiro: 0010 e 0018) e 0026 (SSE: 0013 e 0014).

## 3. Ordem de execução

Sequência do mapa, um PR por spec, branches encadeadas, nunca merge automático.

| Ordem | Spec | Plano individual | Depende de | Tamanho | Status do plano |
| --- | --- | --- | --- | --- | --- |
| 1 | 0021 `planos-cadastro` | `0021-planos-cadastro-plan.md` | 0005, 0006 | M | a gerar |
| 2 | 0022 `pagamentos-gateway` | `0022-pagamentos-gateway-plan.md` | 0001, 0002, 0005 | G | a gerar — **bloqueada por pergunta** |
| 3 | 0023 `assinaturas-gestao` | `0023-assinaturas-gestao-plan.md` | 0009, 0020, 0021, 0022 | G | a gerar |
| 4 | 0024 `assinaturas-utilizacao` | `0024-assinaturas-utilizacao-plan.md` | 0011, 0014, 0015, 0019, 0023 | G | a gerar |
| 5 | 0025 `inadimplencia` | `0025-inadimplencia-plan.md` | 0020, 0022, 0023, 0024 | M | a gerar |
| 6 | 0026 `financeiro-recebimentos` | `0026-financeiro-recebimentos-plan.md` | 0009, 0022, 0023, 0025 | M | a gerar |
| 7 | 0027 `financeiro-relatorios` | `0027-financeiro-relatorios-plan.md` | 0019, 0023, 0026 | M | a gerar |
| 8 | 0028 `dashboard-administrativo` | `0028-dashboard-administrativo-plan.md` | 0014, 0026, 0027 | M | a gerar |
| 9 | 0029 `comissao-configuracao` | `0029-comissao-configuracao-plan.md` | 0006, 0007 | P | a gerar |
| 10 | 0030 `comissao-estimativa-fechamento` | `0030-comissao-estimativa-fechamento-plan.md` | 0019, 0022, 0024, 0029 | G | a gerar |
| 11 | 0031 `app-planos-cliente` | `0031-app-planos-cliente-plan.md` | 0010, 0016, 0022, 0023, 0024, 0025 | G | a gerar |

0022, 0023, 0024, 0030 e 0031 são grandes; dividir em fatias no plano individual.

### Marcos

| Marco | Após | Verificação |
| --- | --- | --- |
| M3.1 — cobrança confirmada | 0022 | cobrança de teste paga e confirmada por webhook idempotente (adaptador falso no CI; sandbox do provedor manual) |
| M3.2 — assinatura viva | 0023 + 0024 | contratar, pagar, usar crédito, cancelar agendamento devolve crédito |
| M3.3 — inadimplência tratada | 0025 + 0026 | cobrança vencida suspende créditos; regularização reativa; lista de inadimplentes |
| M3.4 — visão do administrador | 0027 + 0028 | relatórios e dashboard batem com os dados de teste |
| M3.5 — comissão fechada | 0029 + 0030 | estimativa do mês, fechamento e ajuste no mês seguinte |
| M3.6 — **MVP completo** | 0031 | cliente contrata e paga no app; todos os gates verdes |

## 4. Gates da fase

`QA.md` §3: lint e formatação (commit); lint, tipos e build; E2E Playwright (merge). Comandos definidos pela 0001. Testes com **adaptador falso** do gateway (ADR 0015); webhooks simulados. Valores em centavos, arredondamento half-up: testes unitários de domínio (fora do gate, mas obrigatórios na prática, pois dinheiro é irreversível). Checklist manual `QA.md` §5, com Pix real/sandbox só se as condições do provedor permitirem.

## 5. Decisões e ADRs a registrar

| Decisão | Onde |
| --- | --- |
| Resultado da conferência do Mercado Pago (conta, Pix/link, webhook, ambiente de teste, limites) | `INTEGRATIONS.md` e ADR se mudar algo (0022) |
| Conciliação e idempotência de webhook | 0022 |
| Ciclo mensal, geração da cobrança 5 dias antes, troca de plano no próximo ciclo | 0023 |
| Reserva e devolução de crédito; acúmulo sem teto | 0024 |
| Tolerância padrão de 5 dias e avisos 3 dias antes | 0025 |
| Cálculo de comissão e rateio (ADR 0013 já existe; detalhar pool e percentual base) | 0030 |
| Receita por serviço/profissional com atendimentos por plano a preço de tabela | 0027 |

## 6. Perguntas bloqueantes abertas

| Pergunta | Spec | Quando resolver |
| --- | --- | --- |
| **Condições do Mercado Pago:** conta de pessoa física, Pix ou link, webhook, ambiente de teste e limites do plano gratuito (fato a conferir no provedor, não presumir) | 0022 | **antes de planejar a 0022**; parar a fase se não resolvida. 0021 pode andar antes; 0023 em diante depende da 0022 |

Não bloqueantes (decidir no plano da spec): pool de mensalidades e percentual base (0030); receita por serviço (0027); tolerância e avisos (0025); créditos sem teto (0021); arredondamento half-up já decidido. Nova bloqueante: parar tudo e perguntar.

## 7. Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| Provedor de pagamento inviável no plano gratuito | conferir antes; gateway atrás de interface; plano B decidido com o responsável (pendência bloqueante) |
| Dinheiro: duplicidade, arredondamento, fuso do ciclo | idempotência de webhook; centavos inteiros; half-up; testes de domínio |
| Webhook não alcança ambiente local | adaptador falso; túnel só se o responsável aprovar |
| Regras de crédito complexas | TDD; extrato auditável; reserva transacional |
| Comissão e rateio divergentes | relatório mostra diferença de centavos; fechamento imutável |
| Dados financeiros e LGPD | sem dados pessoais em logs; auditoria |
| Specs grandes | fatias pequenas; dividir no plano |

## 8. Critério de saída (MVP)

- [ ] Specs 0021–0031 com PR mesclado; planos individuais em `concluído`.
- [ ] CI verde com os 3 gates.
- [ ] Fluxo ponta a ponta: contratar → pagar (webhook) → usar crédito → atraso → suspensão → regularização.
- [ ] Relatórios, dashboard e comissão conferem com dados de teste conhecidos.
- [ ] Checklist manual de `QA.md` §5; isolamento entre barbearias nas tabelas novas.
- [ ] **MVP = Fases 1 a 3 com app básico** demonstrável no ambiente local (demonstração publicada ainda A DEFINIR).
- [ ] Antes de dado real: exclusão/anonimização (backlog da Fase 1) tem decisão do responsável.

**Atualizar em `.docs/` ao fechar:** `BUSINESS.md` 6.3 a 6.5, `INTEGRATIONS.md` (Mercado Pago), `DATA.md`, `API.md`, `SECURITY.md`, `QA.md`, `TESTING.md`, `ROADMAP.md` (MVP concluído) e ajustes das Fases 1 e 2 listados no mapa §8.
