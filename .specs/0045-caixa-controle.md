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
| R1 | O administrador abre o caixa da unidade no dia informando o saldo inicial (maior ou igual a zero); há no máximo um caixa aberto por unidade, e só unidade ativa abre caixa | Must | Given caixa aberto, When tenta abrir outro na mesma unidade, Then recebe 409; Given duas aberturas simultâneas, When executam, Then uma recebe 201 e a outra 409 |
| R2 | Lançamentos de entrada e de saída exigem valor em centavos maior que zero, forma de pagamento, categoria e data (o instante do registro, dia no fuso da barbearia); cada lançamento guarda também a origem (mensalidade, atendimento, venda de produto, despesa ou manual), definida pelo sistema, e aceita chave de idempotência; só são aceitos com o caixa aberto | Must | Given o caixa fechado, When lança, Then recebe 422 |
| R3 | Mensalidades confirmadas (pelo gateway ou registradas manualmente, 0022) entram automaticamente como entrada de origem mensalidade na unidade padrão (0043; premissa), uma única vez por cobrança (chave: identificador da cobrança). Sem caixa aberto na unidade padrão, a entrada fica pendente de caixa, guarda a data real da confirmação e é lançada no próximo caixa aberto dessa unidade, sem perder nem duplicar (decidido, seção 11) | Must | Given a cobrança paga repetida, When o evento chega duas vezes, Then há um só lançamento; Given a unidade padrão sem caixa aberto, When a cobrança é paga, Then a entrada fica pendente de caixa com a data real do pagamento; When o caixa da unidade padrão é aberto, Then ela é lançada uma única vez |
| R4 | O saldo em dinheiro é o saldo inicial (em dinheiro, premissa) mais as entradas em dinheiro menos as saídas em dinheiro; o resumo do caixa mostra, separados e sem saldo conferível, os totais das demais formas (cartão de débito, cartão de crédito, Pix e outro), e o extrato lista todos os lançamentos do dia e do período em ordem | Must | Given saldo inicial 50,00, entrada em dinheiro de 30,00, saída em dinheiro de 10,00 e entrada em Pix de 40,00, When consulta, Then o saldo em dinheiro é 70,00 e o resumo mostra 40,00 em Pix à parte |
| R5 | O fechamento informa o valor contado apenas do dinheiro físico e registra a diferença (sobra ou falta) contra o saldo em dinheiro; as demais formas aparecem separadas no resumo, sem diferença apurada; o caixa fechado não aceita novos lançamentos | Must | Given saldo em dinheiro 100,00 e contado 98,00, When fecha, Then a diferença registrada é falta de 2,00; Given entradas em cartão e Pix no dia, When fecha, Then elas constam no resumo por forma e não entram na diferença |
| R6 | Lançamentos não são editados nem apagados; a correção é um ajuste vinculado ao original, de sentido contrário e valor entre 0,01 e o que ainda não foi ajustado dele, com motivo obrigatório e auditoria; o ajuste entra no caixa aberto da unidade (data do registro), mesmo que o original seja de caixa já fechado, e corrigir um valor é ajustar e lançar de novo | Must | Given um lançamento errado, When corrige, Then há um ajuste e o original permanece |
| R7 | Um caixa esquecido aberto de dias anteriores é sinalizado e deve ser fechado antes de abrir outro | Should | Given caixa aberto de ontem, When tenta abrir o de hoje, Then é orientado a fechar o anterior |
| R8 | Somente administradores operam o caixa e veem seus movimentos; barbeiros só lançam pela 0046 | Must | Given um barbeiro, When consulta o extrato, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS; cada caixa pertence a uma unidade; auditoria sem dados pessoais; observação e motivo (texto livre) nunca vão para logs | Must | Given duas barbearias, When cada uma consulta, Then não vê a outra |
| R10 | Telas na web: abertura, lançamento, extrato e fechamento, com estados vazio, carregando e erro | Should | Given nenhum caixa aberto, When abre a tela, Then vê a ação "Abrir caixa" |
| R11 | Desativar uma unidade (0043 R5) com caixa aberto é recusado com 409 e a orientação de fechar o caixa antes; com o caixa fechado, a verificação não bloqueia | Must | Given uma unidade com caixa aberto, When o administrador a desativa, Then recebe 409 com a orientação de fechar o caixa; Given o caixa fechado, When desativa (sem outros bloqueios), Then é aceito |

## 5. Fluxos e estados

- **Estados do caixa:** Aberto → Fechado.
- **Caminho feliz:** abrir → lançar entradas e saídas → conferir o saldo → fechar com o valor contado.
- **Vazio:** sem lançamentos mostra o saldo inicial e estado vazio.
- **Carregando:** esqueleto; botões bloqueados durante o envio.
- **Erro:** caixa fechado (422), caixa duplicado (409), valor inválido (422), sem permissão (403).
- **Sucesso parcial:** cada lançamento é atômico; o fechamento é atômico.
- **Concorrência:** lançamento simultâneo ao fechamento entra antes dele ou é recusado (422), nunca depois; a abertura simultânea é decidida pela restrição de um caixa aberto por unidade.
- **Cancelamento/retry:** repetir abertura, lançamento com a mesma chave de idempotência e fechamento não duplica.

## 6. Acceptance Criteria

- [ ] Given o caixa aberto, When lança entradas e saídas, Then o saldo e o extrato batem.
- [ ] Given o evento de cobrança paga repetido, When processa, Then há um só lançamento.
- [ ] Given o fechamento com valor contado em dinheiro diferente do saldo em dinheiro, When fecha, Then a diferença é registrada, e lançamentos em Pix e cartão não entram nela.
- [ ] Given uma unidade com caixa aberto, When tenta desativá-la, Then recebe 409 com a orientação.
- [ ] Given um lançamento errado, When corrige, Then o original permanece e há um ajuste.
- [ ] Given um barbeiro, When tenta consultar o caixa, Then é recusado.
- [ ] Given duas aberturas simultâneas na mesma unidade, When executam, Then só uma é aceita.
- [ ] Given um lançamento de 50,00, When ajusta 60,00, Then recebe 422.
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
| Decidido (2026-12-22): com a unidade padrão sem caixa aberto, a entrada da mensalidade fica **pendente de caixa**, guarda a data real de confirmação do pagamento e é lançada no próximo caixa aberto da unidade padrão, sem perder nem duplicar | modelo e painéis (0052) | — | Bruno Lucildo |
| Decidido (2026-12-22): o valor contado do fechamento confere apenas o dinheiro físico; as demais formas aparecem separadas no resumo, sem diferença apurada (R4 e R5) | R4 e R5 | — | Bruno Lucildo |
| Premissa: o saldo inicial informado na abertura é em dinheiro (a gaveta); cartão e Pix não têm saldo inicial | R1, R4 e R5 | Não | Bruno Lucildo |
| Decidido (2026-12-22): desativar unidade com caixa aberto é bloqueado (409) com orientação (R11, estende 0043 R5). Risco de ordem: a 0043 vem antes e só ganha essa verificação aqui; ajustes de estoque e despesas ficam nas 0048 e 0047 | regra e ordem | — | Bruno Lucildo |
| Pergunta: categorias do lançamento manual (lista fixa, cadastrável ou texto) e se uma saída pode deixar o saldo negativo. Sugestão: lista fixa curta e saída permitida com aviso | R2 | Não | Bruno Lucildo |
| Premissa: o dia do caixa é a data de abertura no fuso da barbearia; o ajuste pode corrigir lançamento de caixa já fechado | regra | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R1 (saldo inicial, unidade ativa, abertura simultânea), R2 (data, origem do lançamento, idempotência), R3 (origem; manual também; aguarda pergunta), R6 (regra do ajuste), R9 (texto livre fora de logs); linha de concorrência; critérios e perguntas (entrada com caixa fechado, forma de pagamento no fechamento, categorias) | Lacunas: mensalidade sem caixa aberto, origem necessária ao painel 0052, regra de ajuste indefinida, concorrência |
| 2026-12-22 | Pergunta bloqueante do R3 decidida: entrada pendente até o próximo caixa aberto | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | R3: texto alinhado à decisão já registrada (entrada pendente de caixa, com critério); R4 e R5: saldo e valor contado só em dinheiro, demais formas separadas no resumo sem diferença; **R11 novo (Must)**: desativar unidade com caixa aberto é bloqueado (409); premissa do saldo inicial em dinheiro; risco de ordem com a 0043 | Decisão do responsável no quiz das perguntas abertas |
