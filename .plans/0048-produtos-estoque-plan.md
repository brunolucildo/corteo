# Plano — Produtos e estoque

- **Status:** rascunho
- **Slug:** produtos-estoque
- **Spec:** `.specs/0048-produtos-estoque.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução
- **Branch sugerida:** feat/0048-produtos-estoque
- **Depende de (planos):** `.plans/0043-unidades-cadastro-plan.md` (unidade, ponto de extensão da desativação R5). Independe da 0045 (a venda, 0049, é quem liga estoque e caixa).
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec.

## Contexto
A barbearia não sabe o que tem, o que falta nem o que foi usado. O responsável decidiu: cadastro de produtos, entradas, saídas, ajustes e estoque mínimo, com estoque **por unidade** e cadastro **da barbearia**. Usuário: administrador. Estado atual: nada implementado.

## Objetivo
Saldo confiável por produto e unidade, igual à soma das movimentações, com alerta de estoque mínimo e contrato público para a 0049 baixar e devolver estoque dentro da transação do chamador.

## Não-objetivos
- Venda e entrada no caixa (0049); ficha técnica; fornecedores; nota fiscal; código de barras; transferência entre unidades; comissão sobre produto; notificação do alerta (só tela).

## Usuários e permissões
Somente administrador (403 para barbeiro e cliente). RLS por barbearia (ADR 0004). Operações auditadas sem dados pessoais; motivo (texto livre) fora de logs.

## Fluxos e estados
- **Feliz:** cadastrar produto → entrada na unidade → acompanhar saldo → repor quando o alerta aparecer.
- **Saída/ajuste:** não deixa o saldo negativo (422), inclusive com saídas simultâneas; ajuste exige motivo e auditoria.
- **Alerta:** saldo ≤ mínimo da unidade (mínimo zero ou vazio = sem alerta); filtro "em falta".
- **Erros:** saldo insuficiente (422), nome duplicado de produto ativo (409), unidade inativa (422), excluir produto com histórico (409), sem permissão (403).
- **Vazio/carregando:** estado vazio com "Novo produto"; esqueleto; botões bloqueados; repetição com a mesma chave não duplica.
- Cada movimentação é atômica e atualiza o saldo na mesma transação.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria, edita, ativa e desativa produtos com nome (único e ativo na barbearia), preço de venda inteiro em centavos, custo opcional, unidade de medida e estoque mínimo por produto e unidade | Must | Given nome repetido de produto ativo, When salva, Then recebe 409 |
| R2 | O administrador registra entradas de estoque por unidade, com quantidade inteira maior que zero, custo unitário opcional e data, com chave de idempotência | Must | Given quantidade 10, When registra, Then o saldo da unidade aumenta em 10 |
| R3 | O administrador registra saídas (uso interno, perda) com motivo e chave de idempotência; a saída não pode deixar o saldo negativo, inclusive com saídas simultâneas | Must | Given saldo 3, When registra saída de 5, Then recebe 422; Given saldo 3 e duas saídas simultâneas de 2, When executam, Then uma é aceita e a outra recebe 422 |
| R4 | O ajuste de estoque define uma correção com motivo obrigatório e auditoria, podendo ser positiva ou negativa, sem deixar o saldo abaixo de zero | Must | Given saldo 3, When ajusta -1 com motivo, Then o saldo é 2 e há a movimentação |
| R5 | O saldo de um produto numa unidade é a soma das suas movimentações; nunca é editado diretamente | Must | Given as movimentações, When recalcula, Then o saldo coincide com o exibido |
| R6 | Produto com saldo abaixo ou igual ao estoque mínimo da unidade é sinalizado na lista, com filtro "em falta" | Must | Given saldo 2 e mínimo 5, When abre a lista, Then aparece como baixo |
| R7 | O extrato de movimentações filtra por produto, unidade, tipo e período, com paginação | Must | Given 50 movimentações, When filtra por produto, Then vê só as dele |
| R8 | Produto com movimentações não é excluído; só desativado e deixa de ser oferecido a novas vendas | Must | Given produto com histórico, When tenta excluir, Then recebe 409 |
| R9 | Somente administradores operam o estoque; dados isolados por barbearia com RLS; operações geram auditoria sem dados pessoais; motivo (texto livre) nunca vai para logs | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R10 | Telas na web (produtos, movimentações, saldo e alertas) com estados vazio, carregando e erro | Should | Given nenhum produto, When abre, Then vê o estado vazio com a ação "Novo produto" |
| R11 | O módulo expõe a outros módulos (contrato público, ADR 0003) a baixa e a devolução de estoque por venda, na transação de quem chama, como movimentações de origem venda e estorno de venda, sujeitas à regra de saldo não negativo | Must | Given a baixa por venda com saldo suficiente, When chamada dentro de uma transação que falha depois, Then a movimentação é desfeita |
| R12 | Desativar uma unidade (0043 R5) com saldo de estoque maior que zero em algum produto é recusado com 409 e a orientação de zerar o estoque por saída ou ajuste (transferência entre unidades está no backlog); saldo zero em todos os produtos não bloqueia | Must | Given uma unidade com saldo 2 de um produto, When o administrador a desativa, Then recebe 409 com a orientação; Given a saída ou o ajuste que zera o saldo, When desativa (sem outros bloqueios), Then é aceito |

## Contratos de dados
- `produto`: `id`, `tenant_id`, `nome` (único entre ativos), `descricao`, `preco_venda_centavos`, `custo_centavos` (opcional), `unidade_medida`, `ativo`.
- `estoque_minimo_produto_unidade`: `tenant_id`, `produto_id`, `unidade_id`, `minimo` (inteiro; 0 = sem alerta).
- `movimentacao_estoque`: `id`, `tenant_id`, `produto_id`, `unidade_id`, `tipo` (entrada, saida, ajuste, venda, estorno_venda), `quantidade` (inteira, com sinal efetivo no saldo), `custo_unitario_centavos` (opcional), `motivo`, `origem_ref` (ex.: venda), `chave_idempotencia` (único por tenant), `registrado_por`, `criado_em`. Imutável.
- `saldo_estoque` (produto, unidade): derivado, mantido na mesma transação (linha bloqueada com `SELECT ... FOR UPDATE` e `CHECK (saldo >= 0)`); R5 exige que coincida com a soma das movimentações (teste de recálculo).
- Sem PII; histórico não é apagado.

## Integrações
- **Contrato público do módulo (ADR 0003, R11):** `baixarPorVenda` e `devolverPorVenda`, executados dentro da transação do chamador; falha posterior do chamador desfaz a movimentação; sujeitas ao saldo não negativo.
- **Unidades (0043 R5):** registra a verificação "saldo > 0" (R12) na desativação.
- Sem integração externa.

## Decisões e premissas
- Decisão (spec): quantidades inteiras; mínimo por produto e unidade; saldo nunca editado; desativar em vez de excluir.
- Premissa: submódulo `estoque` em `financeiro` (a arquitetura tem 9 módulos fixos; novo módulo exigiria ADR e atualização de `ARCHITECTURE.md`). Reversível; confirmar.
- Premissa: a garantia de não negativo é dupla: aplicação (422) e `CHECK` no banco, contra saídas simultâneas.
- Premissa: movimentações de origem venda reutilizam a mesma tabela e a regra de saldo.
- ADR a escrever: "Estoque por movimentações imutáveis com saldo materializado, bloqueio por linha e contrato de baixa dentro da transação do chamador" (concorrência, idempotência).

## Abordagem
1. Domínio (TDD): `Movimentacao`, regra de saldo não negativo e de ajuste com motivo.
2. Migrations Drizzle: tabelas, `CHECK (saldo >= 0)`, índice único de idempotência e RLS (SQL manual).
3. Casos de uso: produtos (criar, editar, ativar/desativar), entrada, saída, ajuste, saldo e alerta, extrato paginado.
4. Contrato público `baixarPorVenda`/`devolverPorVenda` na transação do chamador.
5. Verificação de R12 na desativação de unidade.
6. Controllers `/v1/produtos`, `/v1/estoque/movimentacoes`, `/v1/estoque/saldos`; cliente tipado.
7. Telas web; atualizar `API.md`.

## Fatias de implementação

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho mais fino: criar produto e registrar entrada, com saldo da unidade e RLS | R1, R2, R5, R9 | Unitário: regra de movimentação. Integração (PostgreSQL real): entrada de 10 → saldo 10; nome repetido 409; barbeiro 403; tenant isolado; idempotência da entrada. E2E API | pendente |
| 2 | Saídas e ajustes sem saldo negativo, inclusive em concorrência | R3, R4 | Integração: saldo 3 e saída 5 → 422; duas saídas simultâneas de 2 → uma aceita e outra 422; ajuste −1 com motivo; ajuste sem motivo 422; saldo = soma das movimentações | pendente |
| 3 | Alerta de mínimo, extrato e exclusão proibida | R6, R7, R8 | Integração: saldo 2 e mínimo 5 → baixo; mínimo 0 → sem alerta; filtros e paginação do extrato (50 movimentações); excluir com histórico → 409 | pendente |
| 4 | Contrato público de baixa e devolução por venda | R11 | Integração: baixa dentro de transação que falha depois → desfeita; saldo insuficiente → 422; devolução como estorno_venda | pendente |
| 5 | Bloqueio na desativação de unidade | R12 | Integração: saldo 2 → 409 com orientação; após ajuste a zero → aceita (sem outros bloqueios) | pendente |
| 6 | Telas web de produtos, movimentações, saldo e alertas | R10, R9 | E2E Playwright (web): criar produto, entrada, saída, alerta "em falta", estado vazio; console limpo; teclado e foco | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/estoque/*` — domínio, casos de uso, repositórios e controllers.
- Migration Drizzle (tabelas, CHECK, RLS); `apps/web/**` — telas; `.docs/API.md`; `.docs/SECURITY.md` (auditoria); `.docs/ARCHITECTURE.md` se a premissa de módulo mudar.

## Testes
- Unitário: regras de movimentação e saldo.
- Integração (PostgreSQL real): concorrência de saída, RLS, idempotência, transação do chamador, recálculo do saldo.
- E2E (Playwright, web e API): fluxo cadastro–entrada–saída–alerta.
- Manual: checklist web de `QA.md` §5. Gates 1, 2 e 3 de `QA.md` (comandos A DEFINIR na 0001).

## Riscos e rollback
- Risco: saldo divergente por corrida. Mitigação: bloqueio por linha, `CHECK` e teste de recálculo.
- Risco: contrato de baixa mal usado pela 0049. Mitigação: contrato testado aqui na transação do chamador.
- Risco: estoque residual impedir desativar unidade. Mitigação: orientação clara de ajuste.
- Rollback: migration de tabelas novas; desligar rotas e telas; movimentações são imutáveis, correção só por ajuste.

## Critério de pronto
- [ ] Todos os Must (R1 a R9, R11, R12) com teste verde; R10 verificado.
- [ ] Testes de concorrência de saldo, idempotência e isolamento entre tenants passando.
- [ ] Gates 1, 2 e 3 de `QA.md` passando (comandos definidos pela 0001).
- [ ] Sem dado pessoal ou motivo em logs; auditoria registrada.
- [ ] `API.md` atualizado; ADR criado.
- [ ] Checklist manual executado; plano `concluído`.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente; comandos dos gates de `QA.md` A DEFINIR até a 0001 | status `pronto para implementar` | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Estoque dentro de `financeiro` (submódulo) ou novo módulo `produtos` (exige ADR e mudança em `ARCHITECTURE.md` e nos escopos de commit) | estrutura | Não | Bruno Lucildo |
