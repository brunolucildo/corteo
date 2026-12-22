# 0048 — Produtos e estoque

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** produtos-estoque
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0043; `.docs/DATA.md`

## 1. Escopo

### Dentro do escopo

- **Cadastro de produtos**: nome, descrição, preço de venda, custo opcional, unidade de medida, estoque mínimo e situação.
- **Movimentações de estoque** por unidade: entrada (compra), saída (uso interno, perda) e ajuste, com motivo.
- **Saldo** por produto e por unidade e **alerta de estoque mínimo** na tela.
- **Histórico** (extrato) de movimentações.

### Fora do escopo

- Venda de produtos ao cliente e entrada no caixa → 0049.
- Baixa automática de produtos por serviço (ficha técnica) → não adotada.
- Fornecedores, pedidos de compra e nota fiscal de entrada → não pedidos.
- Comissão sobre produtos → não adotada.
- Código de barras e leitura por câmera → backlog.
- Transferência de estoque entre unidades → backlog.

## 2. Contexto

O responsável decidiu o alcance: **cadastro de produtos, entradas e saídas e estoque mínimo**, com a **venda no caixa** tratada à parte (0049). O estoque é **por unidade** (cada filial tem o seu saldo), mas o **cadastro de produtos é da barbearia**.

Toda mudança no saldo é uma **movimentação registrada**; o saldo **nunca** é editado diretamente. O saldo **não fica negativo** por saída comum (ajuste pode corrigir, com motivo).

Decisões compartilhadas: dinheiro em centavos; auditoria; RLS; dados pessoais fora de logs; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | A barbearia sabe o que tem, o que falta e o que foi usado |
| Resultado esperado | Estoque confiável por unidade, com alerta de reposição |
| Métrica de sucesso | O saldo de cada produto é igual à soma das suas movimentações |

## 4. Requisitos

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

## 5. Fluxos e estados

- **Caminho feliz:** cadastrar o produto → registrar a entrada → acompanhar o saldo → repor quando o alerta aparecer.
- **Vazio:** sem produtos, estado vazio com ação de criar.
- **Carregando:** esqueleto; botões bloqueados durante o envio.
- **Erro:** saldo insuficiente (422), nome duplicado (409), unidade inativa (422), sem permissão (403).
- **Sucesso parcial:** cada movimentação é atômica e atualiza o saldo na mesma transação.
- **Cancelamento/retry:** repetir uma movimentação com a mesma chave de idempotência não duplica.

## 6. Acceptance Criteria

- [ ] Given entradas e saídas, When consulta o saldo, Then é igual à soma das movimentações.
- [ ] Given uma saída maior que o saldo, When registra, Then é recusada.
- [ ] Given saldo no mínimo, When abre a lista, Then o produto é sinalizado.
- [ ] Given produto com histórico, When tenta excluir, Then é recusado.
- [ ] Given duas saídas simultâneas que somadas excedem o saldo, When executam, Then só uma é aceita.
- [ ] Given a baixa por venda dentro de uma transação revertida, When consulta o saldo, Then não mudou.
- [ ] Given uma unidade com estoque com saldo, When tenta desativá-la, Then recebe 409 com a orientação de zerar por saída ou ajuste.
- [ ] Given dois tenants, When cada um lista, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre cadastro, entrada, saída, ajuste e alerta.

## 7. O que fazer

1. Modelar `produto`, `estoque_movimentacao` e a visão de saldo por unidade, com `tenant_id`, RLS e migrations.
2. Implementar o domínio do saldo (movimentações atômicas, sem saldo negativo) com TDD e o contrato público de baixa e devolução usado pela 0049.
3. Implementar endpoints (`/v1/produtos`, `/v1/estoque/movimentacoes`, `/v1/estoque/saldos`) e a auditoria.
4. Criar as telas na web.
5. Escrever testes unitários, de integração (concorrência de saídas, RLS) e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não vender produtos nem lançar no caixa (0049).
- Não editar o saldo diretamente.
- Não permitir saldo negativo.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0043 (unidade) | Executar depois dela |
| Risco | Saídas simultâneas deixarem o saldo negativo | Atualização atômica com restrição e teste de concorrência |
| Risco | Divergência do saldo | Saldo calculado das movimentações, com teste de recálculo |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (concorrência, RLS) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo saldo, saída insuficiente e alerta.
- **Comportamento observável:** o administrador cadastra produtos, movimenta o estoque por unidade e vê o alerta de reposição.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): cadastro, entradas, saídas e estoque mínimo; venda registrada no caixa (0049); sem baixa por serviço | escopo | — | Bruno Lucildo |
| Premissa: quantidades são inteiras (unidades), sem fração | modelo | Não | Bruno Lucildo |
| Premissa: estoque mínimo é por produto e por unidade | regra | Não | Bruno Lucildo |
| Premissa: estoque mínimo zero ou vazio significa sem alerta de mínimo | regra | Não | Bruno Lucildo |
| Decidido (2026-12-22): desativar unidade com estoque com saldo é bloqueado (409) com orientação para zerar por saída ou ajuste (R12, estende 0043 R5). Risco de ordem: a 0043 vem antes e ganha essa verificação aqui; caixa e despesas ficam nas 0045 e 0047 | regra e ordem | — | Bruno Lucildo |
| Premissa: o alerta aparece só na tela, sem notificação (o administrador não tem notificação definida) | escopo | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R1 (estoque mínimo por produto e unidade, coerente com a premissa e com R6), R2 e R3 (idempotência e saídas simultâneas), R9 (texto livre fora de logs); novo R11 (contrato público de baixa e devolução para a 0049); item 2 de "O que fazer", critérios e premissa | Cadastro sem unidade contradizia o mínimo por unidade; a 0049 depende de baixa atômica que a 0048 não expunha |
| 2026-12-22 | **R12 novo (Must)**: desativar unidade com saldo de estoque é bloqueado (409) com orientação; critério e decisão em §11 | Decisão do responsável no quiz das perguntas abertas |
