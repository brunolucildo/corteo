# Plano de fase — Fase 5: Evolução

- **Status:** rascunho
- **Fase:** 5 de 5 (fora do MVP)
- **Mapa:** `.plans/fase-5-evolucao-breakdown.md`
- **Data:** 2026-12-22

## 1. Objetivo e resultado observável

Ampliar a gestão da barbearia: unidades (filiais), caixa, despesas, estoque e venda de produtos, programa de fidelidade e painéis de resultado, evolução e operação.

**Resultado observável:**
- A barbearia tem várias unidades (um tenant); o administrador vê todas, cada barbeiro fica em uma; o cliente escolhe a unidade ao agendar.
- Caixa por unidade e dia, com mensalidades automáticas, recebimento do atendimento, despesas, vendas de produto e estoque.
- Cartão de carimbos com resgate de serviço gratuito ao agendar.
- Painéis: resultado do período, séries e comparativos, operação e clientes.

## 2. Pré-requisitos

- Fases 1 a 4 concluídas (em especial caixa e painéis dependem das Fases 2 e 3; a 0035 da Fase 4 é estendida para fidelidade e vendas).
- Specs 0043–0054 refinadas e promovidas a `pronta`.
- Decididas no quiz de 2026-12-22 (sem pendência): entrada de mensalidade pendente até o próximo caixa aberto (0045 R3); resultado em meses inteiros, comissão da unidade = soma dos barbeiros (0052); comparativo entre unidades só de atendimentos (0053); desativar unidade com caixa, estoque ou despesas em aberto é bloqueado; fechamento do caixa conta só dinheiro físico; pendência de recebimento baixada com motivo; clientes novo e recorrente disjuntos.
- Ajuste aditivo da 0024 para plano e recompensa no mesmo agendamento (0051) e da comissão do item resgatado (0030).

## 3. Ordem de execução

Sequência do mapa, um PR por spec, branches encadeadas, nunca merge automático.

| Ordem | Spec | Plano individual | Depende de | Tamanho | Status do plano |
| --- | --- | --- | --- | --- | --- |
| 1 | 0043 `unidades-cadastro` | `0043-unidades-cadastro-plan.md` | 0002, 0005, 0007 | G | a gerar |
| 2 | 0044 `unidades-agendamento` | `0044-unidades-agendamento-plan.md` | 0012, 0014, 0015, 0018, 0043 | G | a gerar |
| 3 | 0045 `caixa-controle` | `0045-caixa-controle-plan.md` | 0022, 0043 | G | a gerar |
| 4 | 0046 `caixa-recebimento-atendimento` | `0046-caixa-recebimento-atendimento-plan.md` | 0014, 0018, 0019, 0045 | M | a gerar |
| 5 | 0047 `despesas-gestao` | `0047-despesas-gestao-plan.md` | 0043, 0045 | M | a gerar |
| 6 | 0048 `produtos-estoque` | `0048-produtos-estoque-plan.md` | 0043 | M | a gerar |
| 7 | 0049 `produtos-venda` | `0049-produtos-venda-plan.md` | 0045, 0048 | M | a gerar |
| 8 | 0050 `fidelidade-carimbos` | `0050-fidelidade-carimbos-plan.md` | 0006, 0019 | M | a gerar |
| 9 | 0051 `fidelidade-resgate` | `0051-fidelidade-resgate-plan.md` | 0014, 0015, 0050 | M | a gerar |
| 10 | 0052 `paineis-resultado` | `0052-paineis-resultado-plan.md` | 0027, 0030, 0045, 0047 | M | a gerar |
| 11 | 0053 `paineis-historicos` | `0053-paineis-historicos-plan.md` | 0027, 0028, 0043 | M | a gerar |
| 12 | 0054 `paineis-operacao-clientes` | `0054-paineis-operacao-clientes-plan.md` | 0014, 0019, 0023, 0028, 0044 | M | a gerar |

0043 é habilitadora (unidade padrão e migração retroativa do profissional): validar o plano dela com o Advisor com atenção extra, pois altera modelo de dados existente.

### Marcos

| Marco | Após | Verificação |
| --- | --- | --- |
| M5.1 — multiunidade | 0043 + 0044 | migração retroativa sem perda; agendar em unidade escolhida; agenda por unidade |
| M5.2 — caixa fecha | 0045 a 0047 | abrir, lançar, fechar caixa; despesa paga gera saída; recebimento do atendimento |
| M5.3 — estoque e venda | 0048 + 0049 | venda baixa estoque e entra no caixa |
| M5.4 — fidelidade | 0050 + 0051 | carimbos acumulam; resgate reserva serviço gratuito |
| M5.5 — painéis | 0052 a 0054 | números conferem com dados de teste conhecidos |

## 4. Gates da fase

`QA.md` §3 (lint, tipos, build; E2E Playwright), com E2E de API e web nos fluxos de caixa, venda e unidade. Se o E2E mobile da Fase 4 existir, estendê-lo só se a spec pedir. Testes de domínio para caixa, estoque, carimbos e agregações (fora do gate, mas rodados). Isolamento entre barbearias e entre unidades (escopo por unidade) testado em cada tabela nova. Checklist manual `QA.md` §5. Comandos: os da 0001.

## 5. Decisões e ADRs a registrar

| Decisão | Onde |
| --- | --- |
| Unidade como nível dentro do tenant; escopo por unidade (profissionais, agenda, caixa, despesas, estoque) vs. barbearia (clientes, serviços, planos, assinaturas, cobranças, comissões) | 0043 (ADR; fecha o A DEFINIR de `ROADMAP.md`; registrar em `BUSINESS.md`) |
| Unidade padrão e entrada de mensalidade no caixa | 0043 e 0045 |
| Contrato de estoque (0048 R11) e baixa na venda | 0048 e 0049 |
| Fotografia mensal para séries (job; MRR só a partir da primeira) | 0053 |
| Padrão de reserva do resgate de fidelidade (igual ao "usar plano") | 0051 |
| Definições dos painéis (inativo após 60 dias, ocupação sobre a jornada, retenção) | 0054 |

## 6. Perguntas bloqueantes abertas

**Nenhuma** (as três do mapa foram decididas em 2026-12-22). Premissas não bloqueantes a confirmar nos planos: clientes, serviços, planos e assinaturas da barbearia; mensalidades e despesas gerais na unidade padrão (0043, 0044, 0045, 0047); cliente inativo após 60 dias e retenção (0054); histórico de MRR a partir da primeira fotografia (0053); cliente ausente consome a recompensa (0051). Nova bloqueante: parar tudo e perguntar.

## 7. Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| Migração retroativa para unidades corrompe dados | migration reversível, teste com dados fictícios, rollback no plano; confirmação antes de qualquer ação destrutiva |
| Escopo por unidade confunde isolamento e RLS | testes de isolamento por barbearia e por unidade; RLS continua por tenant |
| Caixa e dinheiro: fechamento e ajustes | centavos inteiros; fechamento imutável com ajuste; só dinheiro físico no valor contado |
| Painéis lentos | agregações e fotografia mensal por job; índices; medir |
| Concorrência no estoque e no resgate | transação e reserva como em planos |
| Specs grandes (0043, 0044, 0045) | dividir em fatias; refine-spec se preciso |
| Anonimização (0035) não cobre fidelidade e vendas | ajustar a 0035 aditivamente na 0050 e na 0049 |

## 8. Critério de saída

- [ ] Specs 0043–0054 com PR mesclado; planos individuais em `concluído`.
- [ ] CI verde com os 3 gates.
- [ ] Migração para unidades verificada; agendamento por unidade funcionando.
- [ ] Caixa, despesas, estoque, venda e fidelidade funcionam ponta a ponta; painéis conferem com dados conhecidos.
- [ ] Anonimização cobre cartão de fidelidade e vendas com cliente.
- [ ] Checklist manual `QA.md` §5 com evidência.

**Atualizar em `.docs/` ao fechar:** `ROADMAP.md` (unidades fechado; Fase 5 concluída), `BUSINESS.md` (unidades, caixa, fidelidade), `DATA.md`, `API.md`, `COMPLIANCE.md` (anonimização), `ARCHITECTURE.md`, `QA.md`, `.plans/README.md`.
