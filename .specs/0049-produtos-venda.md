# 0049 — Venda de produtos

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** produtos-venda
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0045 e 0048; `.docs/BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- **Venda de produto no balcão** (administrador, na web): itens, quantidades, preço do momento, cliente opcional e forma de pagamento.
- **Baixa de estoque** da unidade e **entrada no caixa** aberto da unidade, na mesma operação.
- **Cancelamento da venda** por estorno: devolve o estoque e gera ajuste de saída no caixa.
- Lista e detalhe de vendas, com filtros.

### Fora do escopo

- Cadastro de produtos e movimentações de estoque → 0048.
- Estrutura do caixa e ajustes → 0045.
- Venda pelo app do cliente, carrinho e pagamento online → não pedidos (o app não processa pagamento).
- Comissão sobre venda de produtos → não adotada.
- Venda de produto dentro do atendimento, com o barbeiro → backlog.
- Nota fiscal, desconto e troca de produto → fora do produto ou backlog.

## 2. Contexto

O responsável decidiu que a **venda de produto é registrada no caixa**. Esta spec cria a venda como **registro** (o app não cobra nada): ao confirmar, o sistema **baixa o estoque** e **lança a entrada** no caixa aberto da unidade, com a forma de pagamento informada.

O **preço do produto** no momento da venda é **guardado na venda** (alterar o produto depois não muda vendas passadas), como no agendamento. A venda pode ter **cliente** (opcional) para o histórico.

Decisões compartilhadas: dinheiro em centavos; auditoria; RLS; operação atômica (estoque + caixa + venda); dados pessoais fora de logs; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | As vendas do balcão passam a constar, baixando o estoque e entrando no caixa |
| Resultado esperado | Venda registrada, estoque correto e caixa consistente |
| Métrica de sucesso | Cada venda gera exatamente uma baixa de estoque e uma entrada no caixa |

## 4. Requisitos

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

## 5. Fluxos e estados

- **Estados da venda:** Concluída → Cancelada.
- **Caminho feliz:** escolher os produtos → informar o pagamento → confirmar → estoque baixa e o caixa recebe.
- **Vazio:** sem produtos ativos ou sem vendas, estados vazios.
- **Carregando:** botão de confirmar bloqueado durante o envio, com chave de idempotência.
- **Erro:** caixa fechado (422), saldo insuficiente (422), produto inativo (422), sem permissão (403).
- **Sucesso parcial:** não existe: a venda é atômica.
- **Cancelamento/retry:** cancelar repetido é idempotente.

## 6. Acceptance Criteria

- [ ] Given uma venda confirmada, When consulta o estoque e o caixa, Then a baixa e a entrada correspondem aos itens.
- [ ] Given saldo insuficiente em um dos itens, When confirma, Then nada é alterado.
- [ ] Given o mesmo envio repetido, When processa, Then há uma só venda.
- [ ] Given uma venda cancelada, When consulta, Then o estoque voltou e há o ajuste no caixa.
- [ ] Given o preço do produto alterado, When consulta uma venda antiga, Then mostra o preço original.
- [ ] Given vendas Concluídas e Canceladas no filtro, When consulta o total, Then só as Concluídas somam.
- [ ] Given duas vendas simultâneas do último item, When executam, Then uma é aceita e a outra recebe 422.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre vender, falhar por saldo ou caixa, e cancelar.

## 7. O que fazer

1. Modelar `venda` e `venda_item`, com `tenant_id`, unidade, RLS e migrations.
2. Implementar o domínio e os casos de uso (vender, cancelar) com TDD, orquestrando estoque (0048) e caixa (0045) em uma transação.
3. Implementar endpoints (`/v1/vendas`), a auditoria e a chave de idempotência.
4. Criar as telas na web.
5. Escrever testes unitários, de integração (atomicidade, concorrência, RLS) e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não processar pagamento nem integrar maquininha.
- Não calcular comissão sobre produtos.
- Não vender sem caixa aberto nem sem saldo.
- Não editar vendas: só cancelar.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0045 (caixa) e 0048 (estoque) | Executar depois delas |
| Risco | Falha parcial entre estoque, caixa e venda | Transação única e teste de rollback |
| Risco | Vendas simultâneas do último item | Reserva atômica do estoque (0048) e teste de concorrência |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (atomicidade, concorrência) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo baixa, entrada, falhas e cancelamento.
- **Comportamento observável:** o administrador vende no balcão e vê o estoque baixar e o caixa receber.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): a venda de produto é registrada no caixa; sem comissão sobre produtos nesta fase | escopo | — | Bruno Lucildo |
| Premissa: cliente na venda é opcional e usa o cadastro de clientes da barbearia | modelo | Não | Bruno Lucildo |
| Premissa: não há desconto; o preço da venda é o do produto no momento | regra | Não | Bruno Lucildo |
| Premissa: o cancelamento exige caixa aberto na unidade (o do dia) | regra | Não | Bruno Lucildo |
| Premissa: uma única forma de pagamento por venda (sem pagamento dividido) | regra | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R1 (unidade e uma forma de pagamento), R3 (uma entrada com o total e origem), R6 (estado da venda, 409 em cancelamento repetido com outra chave, referência ao contrato 0048 R11), R7 (canceladas fora do total), R8 (anonimização do cliente da venda e texto livre fora de logs); critérios e premissa | Lacunas de unidade, total do filtro com vendas canceladas, anonimização (mapa, seção 8) e integração com o estoque |
