# 0047 — Gestão de despesas

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** despesas-gestao
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0043 e 0045; ADR 0008; `.docs/DATA.md`

## 1. Escopo

### Dentro do escopo

- **Categorias de despesa** da barbearia.
- **Lançamento de despesas** com valor, categoria, unidade, vencimento, descrição e situação (**a pagar** ou **paga**).
- **Recorrência mensal**: uma despesa recorrente gera, por job, o lançamento do mês seguinte.
- **Pagar** uma despesa: registra a saída no caixa aberto da unidade (0045) com forma de pagamento.
- Lista de despesas com filtros e destaque das **vencidas** e das **que vencem em breve**.

### Fora do escopo

- Estrutura do caixa → 0045; resultado do período → 0052.
- Contas a pagar com boleto, integração bancária e anexos de comprovante → não pedidos.
- Folha de pagamento e emissão de nota fiscal → fora do produto.
- Pagamento de comissão aos barbeiros → fora do produto (o fechamento da Fase 3 só marca "pago"); gerar uma despesa a partir do fechamento é premissa abaixo.
- Rateio de despesas entre unidades → backlog.

## 2. Contexto

O responsável decidiu o alcance: **categorias, vencimento, situação (a pagar ou paga) e recorrência mensal**. A despesa pertence a uma **unidade** (ou à barbearia como um todo, na unidade padrão, a decidir no plano) e, **ao ser paga**, vira uma **saída no caixa** da unidade.

A recorrência é gerada por **job** (pg-boss), de forma idempotente. Despesas **não são apagadas** depois de pagas; podem ser **canceladas** com motivo, mantendo o histórico.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; auditoria; RLS; dados pessoais fora de logs; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | A barbearia controla o que gasta, o que vence e o que já pagou |
| Resultado esperado | Despesas organizadas, recorrentes automáticas e integradas ao caixa |
| Métrica de sucesso | Uma despesa recorrente gera o lançamento do mês seguinte uma única vez |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria e edita categorias de despesa (nome único), podendo desativá-las sem apagar despesas existentes | Must | Given nome repetido, When salva, Then recebe 409 |
| R2 | O administrador lança uma despesa com valor em centavos maior que zero, categoria, unidade, vencimento, descrição e situação inicial A pagar (ou Paga já, o que equivale a lançar e pagar na mesma operação: exige forma de pagamento e caixa aberto, gera a saída e a data de pagamento é a do registro no caixa; pagamento retroativo não é suportado, premissa) | Must | Given valor zero, When salva, Then recebe 422 |
| R3 | Pagar uma despesa A pagar exige forma de pagamento e caixa aberto da unidade; gera a saída de origem despesa no caixa (0045) e marca como Paga uma única vez; repetir com a mesma chave de idempotência devolve o mesmo resultado, e uma segunda tentativa com chave diferente recebe 409 | Must | Given o caixa aberto, When paga, Then há uma saída no extrato e a despesa fica Paga; Given dois pagamentos simultâneos da mesma despesa, When executam, Then há uma só saída |
| R4 | Despesa marcada como recorrente mensal gera, por job diário, o lançamento de cada mês seguinte (dia de vencimento da primeira despesa da série; último dia em meses curtos, sem deslocar o dia nos meses seguintes), A pagar, uma só vez por série e mês; se o job atrasar, recupera os meses faltantes até o próximo mês, sem gerar além dele | Must | Given recorrência, When o job roda duas vezes, Then há um só lançamento do mês; Given vencimento dia 31, When gera fevereiro e março, Then vencem em 28 (ou 29) e 31 |
| R5 | A lista de despesas filtra por período, categoria, unidade e situação, e destaca vencidas e a vencer nos próximos 7 dias | Must | Given vencimento ontem, When lista, Then aparece como vencida |
| R6 | O administrador cancela uma despesa A pagar com motivo; despesa Paga só é desfeita por ajuste no caixa (0045) | Must | Given uma Paga, When tenta cancelar, Then é orientado ao ajuste |
| R7 | Alterar ou encerrar a recorrência vale para os próximos meses e não muda os lançamentos já gerados | Must | Given a recorrência encerrada, When o mês vira, Then não gera lançamento |
| R8 | Somente administradores acessam; dados isolados por barbearia com RLS; criação, pagamento e cancelamento geram auditoria sem dados pessoais; descrição e motivo (texto livre) nunca vão para logs | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R9 | Telas na web (lista, formulário, pagamento) com estados vazio, carregando e erro | Should | Given nenhuma despesa, When abre, Then vê o estado vazio com a ação "Nova despesa" |
| R10 | Desativar uma unidade (0043 R5) com despesas A pagar nela é recusado com 409 e a orientação de quitá-las ou cancelá-las antes; despesas Pagas ou Canceladas não bloqueiam | Must | Given uma unidade com uma despesa A pagar, When o administrador a desativa, Then recebe 409 com a orientação; Given a despesa paga ou cancelada, When desativa (sem outros bloqueios), Then é aceito |

## 5. Fluxos e estados

- **Estados:** A pagar → Paga; A pagar → Cancelada.
- **Caminho feliz:** lançar → vence → pagar (saída no caixa).
- **Vazio:** sem despesas mostra estado vazio.
- **Carregando:** esqueleto; botões bloqueados durante o envio.
- **Erro:** caixa fechado ao pagar (422), valor inválido (422), despesa já paga por outra requisição (409), sem permissão (403).
- **Sucesso parcial:** pagamento e saída no caixa são atômicos.
- **Cancelamento/retry:** pagar e cancelar repetidos com a mesma chave são idempotentes; o job de recorrência é idempotente por série e mês.

## 6. Acceptance Criteria

- [ ] Given uma despesa A pagar, When o administrador paga com o caixa aberto, Then há uma saída correspondente e a despesa fica Paga.
- [ ] Given uma despesa recorrente, When o mês vira duas vezes o job, Then há um só lançamento novo.
- [ ] Given o caixa fechado, When tenta pagar, Then é recusado com orientação.
- [ ] Given uma despesa Paga, When tenta cancelar, Then é orientado ao ajuste.
- [ ] Given a recorrência com vencimento dia 31, When os meses curtos são gerados, Then o dia cai no último dia e volta ao 31 depois.
- [ ] Given dois pagamentos simultâneos, When executam, Then há uma só saída no caixa.
- [ ] Given uma unidade com despesa A pagar, When tenta desativá-la, Then recebe 409 com a orientação de quitar ou cancelar.
- [ ] Given dois tenants, When cada um lista, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre lançar, pagar, recorrência e cancelar.

## 7. O que fazer

1. Modelar `categoria_despesa`, `despesa` e a série de recorrência, com `tenant_id`, unidade, RLS e migrations.
2. Implementar o domínio e os casos de uso (lançar, pagar, cancelar, recorrência) com TDD, integrados ao caixa da 0045.
3. Implementar endpoints (`/v1/despesas`, `/v1/categorias-despesa`), o job de recorrência (pg-boss) e a auditoria.
4. Criar as telas na web.
5. Escrever testes unitários, de integração e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não apagar despesas pagas.
- Não integrar banco, boleto nem anexos.
- Não pagar sem caixa aberto.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0043 (unidade) e 0045 (caixa) | Executar depois delas |
| Risco | Geração duplicada da recorrência | Chave única por série e mês |
| Risco | Pagar com caixa fechado frustra o fluxo | Mensagem clara e atalho para abrir o caixa |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (job, idempotência, RLS) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo pagamento, recorrência e cancelamento.
- **Comportamento observável:** o administrador controla as despesas e as vê saírem do caixa ao pagar.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): despesas com categoria, vencimento, situação e recorrência mensal | escopo | — | Bruno Lucildo |
| Premissa: despesas gerais da barbearia ficam na unidade padrão | modelo | Não | Bruno Lucildo |
| Premissa: não há geração automática de despesa a partir do fechamento de comissão (o administrador lança à mão) | escopo | Não | Bruno Lucildo |
| Premissa: despesa recorrente sem data final continua até ser encerrada | regra | Não | Bruno Lucildo |
| Premissa: a despesa Paga desfeita por ajuste no caixa permanece Paga na lista; o ajuste corrige o caixa e os painéis (0052) | regra | Não | Bruno Lucildo |
| Pergunta: o que o job faz quando a categoria ou a unidade da série foi desativada. Sugestão: gerar mesmo assim e sinalizar na lista, sem perder o lançamento. Atenção: como a desativação da unidade exige zero despesas A pagar (R10), uma série recorrente que continue gerando A pagar em unidade inativa a deixaria com pendência nova; a resposta desta pergunta deve considerar isso (ex.: encerrar ou transferir a série antes de desativar) | regra | Não | Bruno Lucildo |
| Decidido (2026-12-22): desativar unidade com despesas A pagar é bloqueado (409) com orientação para quitar ou cancelar (R10, estende 0043 R5). Risco de ordem: a 0043 vem antes e ganha essa verificação aqui; caixa e estoque ficam nas 0045 e 0048 | regra e ordem | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R2 (despesa já Paga equivale a lançar e pagar, exige caixa aberto; data de pagamento é a do registro), R3 (idempotência e concorrência), R4 (job diário, dia da série, recuperação de atraso), R8 (texto livre fora de logs); erro e retry coerentes; critérios; premissa e pergunta | Ambiguidade da despesa criada como Paga sem saída no caixa; 409 versus idempotência; geração da recorrência sem regra de dia e de atraso |
| 2026-12-22 | **R10 novo (Must)**: desativar unidade com despesas A pagar é bloqueado (409) com orientação; pergunta da série em unidade desativada ganha a ressalva do bloqueio; risco de ordem com a 0043 | Decisão do responsável no quiz das perguntas abertas |
