# Plano — Venda de produtos no balcão

- **Status:** rascunho
- **Slug:** produtos-venda
- **Spec:** `.specs/0049-produtos-venda.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0049-produtos-venda
- **Depende de (planos):** `.plans/0045-caixa-controle-plan.md` (entrada e ajuste no caixa), `.plans/0048-produtos-estoque-plan.md` (contrato de baixa e devolução, R11), `.plans/0043-unidades-cadastro-plan.md` (unidade ativa); cliente anonimizável pelo mecanismo da 0035 (Fase 4).
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec.

## Contexto
O balcão vende produtos, mas nada disso consta. O responsável decidiu que a venda é registrada no caixa. O app não cobra: a venda é um registro que baixa o estoque da unidade e lança a entrada no caixa. Usuário: administrador (web). Estado atual: nada implementado.

## Objetivo
Registrar a venda de um ou mais produtos numa unidade ativa, de forma atômica e idempotente (venda + baixa de estoque + entrada única no caixa), consultar e cancelar por estorno.

## Não-objetivos
- Cadastro e movimentações de estoque (0048); estrutura do caixa (0045).
- Venda no app, carrinho, pagamento online, desconto, pagamento dividido, comissão sobre produto, nota fiscal, venda dentro do atendimento.

## Usuários e permissões
Somente administrador registra, consulta e cancela (barbeiro 403). RLS por barbearia. Cliente vinculado opcional, anonimizável pela 0035 (a venda permanece sem identificar a pessoa). Motivo de cancelamento (texto livre) fora de logs.

## Fluxos e estados
- **Estados:** Concluída → Cancelada.
- **Feliz:** escolher produtos e quantidades → forma de pagamento → confirmar → estoque baixa e o caixa recebe, na mesma transação.
- **Falhas:** caixa fechado, saldo insuficiente ou produto inativo → 422 e nada muda; sem permissão 403; cancelar já Cancelada com outra chave → 409.
- **Cancelamento:** exige caixa aberto da unidade; devolve estoque (estorno de venda) e lança ajuste de saída no caixa aberto; original permanece.
- **Retry:** registro e cancelamento com a mesma chave são idempotentes. Vazio: estados vazios; botão bloqueado durante o envio.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador registra uma venda numa unidade ativa (a unidade ativa da web, 0043) com um ou mais produtos ativos, quantidades inteiras maiores que zero, cliente opcional e uma forma de pagamento | Must | Given dois produtos, When registra, Then a venda tem dois itens com o preço do momento |
| R2 | A venda exige caixa aberto na unidade e saldo suficiente de cada item; falta de qualquer um recusa a venda inteira | Must | Given o caixa fechado ou saldo insuficiente, When registra, Then recebe 422 e nada muda |
| R3 | Confirmada a venda, o estoque da unidade baixa e a entrada no caixa (uma só, com o total e origem venda de produto) é lançada na mesma transação | Must | Given uma venda de R$ 80,00, When confirma, Then o saldo do caixa aumenta em 80,00 e o estoque baixa |
| R4 | A venda guarda o preço unitário e o total do momento; alterar o produto depois não altera vendas existentes | Must | Given preço alterado depois, When consulta a venda, Then mostra o preço original |
| R5 | A venda é idempotente: repetir o registro com a mesma chave não duplica baixa nem entrada | Must | Given o envio repetido, When processa, Then há uma só venda |
| R6 | O cancelamento de uma venda Concluída devolve o estoque (contrato da 0048 R11) e gera ajuste de saída no caixa aberto da unidade (0045 R6), com motivo e auditoria; o original permanece; cancelar uma venda já Cancelada com outra chave recebe 409 | Must | Given uma venda, When cancela com o caixa aberto, Then o estoque volta e o caixa tem o ajuste |
| R7 | A lista de vendas filtra por período, produto, cliente e forma de pagamento, com total do filtro (soma só as vendas Concluídas; as Canceladas aparecem marcadas e ficam fora do total), e o detalhe mostra os itens | Must | Given um filtro, When aplica, Then o total coincide com as linhas |
| R8 | Somente administradores registram e consultam; dados isolados por barbearia com RLS; operações geram auditoria sem dados pessoais; o cliente vinculado segue a anonimização da 0035 (a venda permanece sem identificar a pessoa); motivo (texto livre) nunca vai para logs | Must | Given um barbeiro, When registra, Then recebe 403; Given um cliente anonimizado, When consulta a venda, Then ela não o identifica |
| R9 | Tela de venda rápida na web (buscar produto, quantidade, pagamento) com estados vazio, carregando e erro | Should | Given nenhum produto ativo, When abre, Then vê o estado vazio com link para cadastro |

## Contratos de dados
- `venda_produto`: `id`, `tenant_id`, `unidade_id`, `cliente_id` (opcional, anonimizável), `forma_pagamento` (única), `total_centavos`, `situacao`, `lancamento_caixa_id`, `lancamento_ajuste_id`, `motivo_cancelamento`, `chave_idempotencia` (único por tenant), `registrado_por`, `criado_em`, `cancelado_em`.
- `item_venda_produto`: `venda_id`, `produto_id`, `quantidade` (>0), `preco_unitario_centavos` (do momento), `subtotal_centavos`.
- Total = soma dos subtotais (inteiros, sem arredondamento). PII: só `cliente_id`; sem dados pessoais em log. Histórico não apagado.

## Integrações
- **Estoque (0048 R11):** `baixarPorVenda` e `devolverPorVenda` na transação da venda.
- **Caixa (0045):** uma entrada com origem venda de produto e o total; no cancelamento, ajuste de sentido contrário vinculado (0045 R6).
- **Clientes:** consulta de existência do cliente por contrato público; anonimização segue a 0035.
- Falha de qualquer parte desfaz tudo (transação única). Sem serviço externo.

## Decisões e premissas
- Decisão (spec): venda registrada no caixa; sem comissão; sem desconto; uma forma de pagamento; cliente opcional.
- Premissa (spec): cancelamento exige caixa aberto da unidade.
- Premissa: a ordem dos bloqueios na transação é fixa (venda/idempotência → caixa → estoque por produto em ordem de id) para evitar deadlock. Reversível.
- Premissa: submódulo `vendas` em `financeiro`, junto de `estoque`.
- ADR a escrever: "Venda de produto como operação atômica entre estoque e caixa: ordem de bloqueio, idempotência e estorno" (dinheiro, concorrência, idempotência).

## Abordagem
1. Domínio (TDD): `Venda` com itens, total em centavos e transição Concluída → Cancelada.
2. Migration Drizzle de `venda_produto` e `item_venda_produto` com RLS e índice único de idempotência.
3. Caso de uso `RegistrarVenda`: transação única; valida unidade ativa, caixa aberto, produtos ativos; baixa estoque; lança entrada; grava preço do momento.
4. Caso de uso `CancelarVenda`: devolve estoque, ajuste no caixa aberto, motivo e auditoria.
5. Listagem com filtros (período, produto, cliente, forma) e total só das Concluídas; detalhe.
6. Controllers `/v1/vendas`; cliente tipado; tela de venda rápida na web; `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: venda de um produto com caixa aberto — baixa e entrada atômicas | R1, R2, R3, R4, R8 (permissão e RLS) | Unitário: total e preço do momento. Integração (PostgreSQL real): venda de 80,00 → caixa +80,00 e estoque −qtd; caixa fechado ou saldo insuficiente → 422 sem efeito; barbeiro 403; RLS. E2E API | pendente |
| 2 | Idempotência e concorrência | R5, R2 | Integração: mesmo envio duas vezes → uma venda; duas vendas simultâneas disputando o último saldo → uma 201 e outra 422; falha forçada após a baixa desfaz tudo | pendente |
| 3 | Cancelamento por estorno | R6 | Integração: estoque volta, ajuste no caixa, original permanece; cancelar de novo com outra chave → 409; sem caixa aberto → 422; auditoria sem PII | pendente |
| 4 | Lista, detalhe e total do filtro | R7 | Integração: total soma só Concluídas, Canceladas marcadas e fora do total; filtros e paginação; preço original após alterar o produto | pendente |
| 5 | Cliente opcional e anonimização | R8 | Integração: venda com cliente; após anonimização (0035) a venda não identifica a pessoa; sem PII em log | pendente |
| 6 | Tela de venda rápida na web | R9, R1 | E2E Playwright (web): buscar produto, quantidade, pagamento, confirmar; estado vazio com link ao cadastro; bloqueio do botão; console limpo | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/vendas/*`.
- Migration Drizzle (tabelas e RLS); `apps/web/**` — venda rápida, lista e detalhe.
- `.docs/API.md`; `.docs/SECURITY.md` (auditoria financeira).

## Testes
- Unitário: total, preço do momento, estados.
- Integração (PostgreSQL real): atomicidade venda–estoque–caixa, concorrência, idempotência, RLS, anonimização.
- E2E (Playwright, web e API): venda e cancelamento.
- Manual: checklist web de `QA.md` §5. Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: divergência estoque × caixa por falha parcial. Mitigação: transação única e teste de falha forçada.
- Risco: deadlock entre vendas simultâneas. Mitigação: ordem de bloqueio fixa.
- Risco: venda de caixa já fechado (cancelamento depois). Mitigação: ajuste entra no caixa aberto (0045 R6).
- Rollback: migration de tabelas novas; desligar rotas e tela; vendas existentes permanecem e se corrigem por cancelamento.

## Critério de pronto
- [ ] Todos os Must (R1 a R8) com teste verde; R9 verificado.
- [ ] Testes de atomicidade, concorrência, idempotência e isolamento passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Sem dado pessoal ou motivo em logs.
- [ ] `API.md` atualizado; ADR criado.
- [ ] Checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Submódulo `vendas` em `financeiro` (ou novo módulo, com ADR) | estrutura | Não | Bruno Lucildo |
