# 0045 — Controle de caixa

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** caixa-controle
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0022 e 0043; `.docs/BUSINESS.md` §6.4, `DATA.md`

## 1. Escopo

### Dentro do escopo

- **Caixa por unidade e por dia**: abertura com saldo inicial, movimentos e **fechamento** com conferência.
- **Lançamentos** de entrada e de saída, com forma de pagamento (dinheiro, cartão, Pix, outro), categoria e observação.
- **Entradas automáticas** de mensalidades confirmadas (evento "cobrança paga", 0022).
- **Saldo** do caixa, extrato do dia e do período, e diferença apurada no fechamento.
- Estorno por **lançamento de ajuste** (sem apagar), com auditoria.

### Fora do escopo

- Registrar o recebimento de um atendimento concluído → 0046.
- Venda de produtos → 0049; despesas e pagamento delas → 0047.
- Conciliação bancária e integração com maquininhas → não pedidas.
- Emissão de nota fiscal e pagamento presencial processado pelo app → fora do produto.
- Painéis e relatórios de resultado → 0052.

## 2. Contexto

O app **não processa** pagamento presencial: a barbearia recebe na loja e **anota**. O caixa é o registro dessa movimentação, por **unidade** e por dia, com abertura e fechamento. As **mensalidades** de assinatura entram sozinhas, pelo evento da 0022; os **recebimentos de atendimento** entram pela 0046; **vendas** pela 0049; **despesas pagas** saem pela 0047.

Lançamentos **não são apagados**: erros se corrigem com **ajuste**, preservando o histórico. O fechamento compara o saldo calculado com o **valor contado** informado, registrando a diferença.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; auditoria; RLS; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (e, nas entradas de atendimento, o barbeiro, pela 0046) |
| Decisão ou ação que muda | A barbearia sabe quanto entrou e saiu em cada dia e em cada filial |
| Resultado esperado | Caixa conferível, com histórico imutável e diferença registrada |
| Métrica de sucesso | O saldo do caixa fecha com a soma dos lançamentos e o valor contado |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador abre o caixa da unidade no dia informando o saldo inicial; há no máximo um caixa aberto por unidade | Must | Given caixa aberto, When tenta abrir outro na mesma unidade, Then recebe 409 |
| R2 | Lançamentos de entrada e de saída exigem valor em centavos maior que zero, forma de pagamento, categoria e data; só são aceitos com o caixa aberto | Must | Given o caixa fechado, When lança, Then recebe 422 |
| R3 | Mensalidades confirmadas entram automaticamente como entrada na unidade padrão (premissa), uma única vez por cobrança | Must | Given a cobrança paga repetida, When o evento chega duas vezes, Then há um só lançamento |
| R4 | O saldo é o inicial mais as entradas menos as saídas, e o extrato lista os lançamentos do dia e do período em ordem | Must | Given três lançamentos, When consulta, Then o saldo bate com a soma |
| R5 | O fechamento informa o valor contado e registra a diferença (sobra ou falta), e o caixa fechado não aceita novos lançamentos | Must | Given saldo 100,00 e contado 98,00, When fecha, Then a diferença registrada é falta de 2,00 |
| R6 | Lançamentos não são editados nem apagados; a correção é um ajuste vinculado ao original, com motivo obrigatório e auditoria | Must | Given um lançamento errado, When corrige, Then há um ajuste e o original permanece |
| R7 | Um caixa esquecido aberto de dias anteriores é sinalizado e deve ser fechado antes de abrir outro | Should | Given caixa aberto de ontem, When tenta abrir o de hoje, Then é orientado a fechar o anterior |
| R8 | Somente administradores operam o caixa e veem seus movimentos; barbeiros só lançam pela 0046 | Must | Given um barbeiro, When consulta o extrato, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS; cada caixa pertence a uma unidade; auditoria sem dados pessoais | Must | Given duas barbearias, When cada uma consulta, Then não vê a outra |
| R10 | Telas na web: abertura, lançamento, extrato e fechamento, com estados vazio, carregando e erro | Should | Given nenhum caixa aberto, When abre a tela, Then vê a ação "Abrir caixa" |

## 5. Fluxos e estados

- **Estados do caixa:** Aberto → Fechado.
- **Caminho feliz:** abrir → lançar entradas e saídas → conferir o saldo → fechar com o valor contado.
- **Vazio:** sem lançamentos mostra o saldo inicial e estado vazio.
- **Carregando:** esqueleto; botões bloqueados durante o envio.
- **Erro:** caixa fechado (422), caixa duplicado (409), valor inválido (422), sem permissão (403).
- **Sucesso parcial:** cada lançamento é atômico; o fechamento é atômico.
- **Cancelamento/retry:** repetir abertura, lançamento com a mesma chave de idempotência e fechamento não duplica.

## 6. Acceptance Criteria

- [ ] Given o caixa aberto, When lança entradas e saídas, Then o saldo e o extrato batem.
- [ ] Given o evento de cobrança paga repetido, When processa, Then há um só lançamento.
- [ ] Given o fechamento com valor contado diferente, When fecha, Then a diferença é registrada.
- [ ] Given um lançamento errado, When corrige, Then o original permanece e há um ajuste.
- [ ] Given um barbeiro, When tenta consultar o caixa, Then é recusado.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre abrir, lançar, ajustar e fechar.

## 7. O que fazer

1. Modelar `caixa`, `caixa_lancamento` e o ajuste, com `tenant_id`, unidade, RLS e migrations.
2. Implementar o domínio (saldo, abertura, fechamento, ajuste) com TDD, em dinheiro inteiro.
3. Implementar endpoints (`/v1/caixas`, `/v1/caixas/{id}/lancamentos`), o consumidor do evento de cobrança paga e a auditoria.
4. Criar as telas na web.
5. Escrever testes unitários, de integração (idempotência, RLS) e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não processar pagamento nem integrar maquininha.
- Não apagar nem editar lançamentos.
- Não lançar com o caixa fechado.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0022 (cobrança paga) e 0043 (unidade) | Executar depois delas |
| Risco | Mensalidades sem unidade definida | Premissa de unidade padrão; revisar no plano |
| Risco | Caixa esquecido aberto | Sinalização e bloqueio de nova abertura |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo saldo, idempotência e fechamento.
- **Comportamento observável:** o administrador abre, movimenta e fecha o caixa por unidade e vê as mensalidades entrarem sozinhas.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o dinheiro dos atendimentos entra por lançamento manual com forma de pagamento (0046) | fluxo | — | Bruno Lucildo |
| Premissa: mensalidades entram no caixa da unidade padrão (sede) da barbearia | modelo | Não | Bruno Lucildo |
| Premissa: um caixa por unidade e por dia, aberto e fechado manualmente | regra | Não | Bruno Lucildo |
| Premissa: formas de pagamento: dinheiro, cartão de débito, cartão de crédito, Pix e outro | cadastro | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
