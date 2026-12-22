# 0046 — Recebimento do atendimento no caixa

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** caixa-recebimento-atendimento
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0014, 0018, 0019 e 0045; `.docs/BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- **Registrar o recebimento** de um atendimento Concluído (avulso): valor, forma de pagamento e quem registrou, gerando uma **entrada no caixa** aberto da unidade.
- No **app do barbeiro** (ao concluir, ou depois) e na **agenda administrativa** da web.
- **Pendências de recebimento**: atendimentos concluídos sem recebimento registrado, visíveis ao administrador.
- Tratamento dos atendimentos **por plano** (sem recebimento) e dos concluídos com **recompensa de fidelidade** (0051).

### Fora do escopo

- Estrutura do caixa, abertura e fechamento → 0045.
- Venda de produtos → 0049.
- Pagamento processado pelo app e conciliação com maquininha → fora do produto.
- Comissão calculada sobre o valor efetivamente recebido (decidido na Fase 3: a comissão usa o preço do agendamento).
- Gorjetas e descontos negociados no balcão → backlog.

## 2. Contexto

O responsável decidiu o **lançamento manual**: ao concluir o atendimento, alguém registra o **recebimento**, com a **forma de pagamento**. O sistema **não processa nada**, só anota. Itens **por plano** não têm recebimento (o valor já veio pela mensalidade) e os **resgatados com recompensa** de fidelidade também não; o recebimento cobre só os itens avulsos do atendimento.

A **comissão não muda**: continua sendo calculada pelo preço guardado no agendamento (0030), independentemente do valor registrado no caixa. O valor recebido pode diferir do preço (ex.: desconto no balcão); a **diferença fica registrada** para o painel de resultado.

Decisões compartilhadas: dinheiro em centavos; auditoria; RLS; barbeiro registra só os próprios atendimentos; dados pessoais fora de logs; testes de componente no mobile.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Barbeiro (registra), administrador (registra, confere e cobra pendências) |
| Decisão ou ação que muda | O dinheiro dos serviços avulsos passa a constar no caixa, ligado ao atendimento |
| Resultado esperado | Cada atendimento avulso concluído tem recebimento registrado ou aparece como pendente |
| Métrica de sucesso | Zero atendimentos avulsos concluídos sem recebimento ao fechar o dia, ou justificados |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Ao concluir um atendimento avulso, o app do barbeiro sugere registrar o recebimento, com o valor dos itens a receber preenchido (itens avulsos: os não pagos por plano nem por recompensa) e a forma de pagamento a escolher | Must | Given um atendimento concluído, When o barbeiro registra, Then a entrada aparece no caixa com a forma de pagamento |
| R2 | O valor recebido é editável (maior que zero); a diferença para o valor dos itens a receber é guardada | Must | Given valor a receber 50,00 e recebido 45,00, When registra, Then guarda a diferença de 5,00 |
| R3 | Cada atendimento tem no máximo um recebimento; repetir o registro com a mesma chave é idempotente, e uma segunda tentativa com chave diferente recebe 409. Correção é ajuste no caixa (0045 R6), não novo recebimento | Must | Given recebimento registrado, When repete com a mesma chave, Then não duplica; Given dois registros simultâneos com chaves diferentes, When executam, Then um é aceito e o outro recebe 409 |
| R4 | O recebimento exige caixa aberto na unidade do atendimento (a do profissional no agendamento, 0043 e 0044 R11); sem caixa aberto, o registro é adiado e o atendimento fica como pendente (a pendência é derivada: atendimento avulso Concluído com valor a receber, sem recebimento e não baixado, R10) | Must | Given o caixa fechado, When tenta registrar, Then recebe 422 e o atendimento aparece nas pendências |
| R5 | Atendimentos sem valor a receber (todos os itens por plano e, quando a 0051 existir, por recompensa de fidelidade) não geram recebimento nem pendência e são identificados como tal; com itens mistos, o recebimento cobre só os itens avulsos | Must | Given atendimento por plano, When consulta as pendências, Then ele não aparece; Given itens por plano e avulso, When registra, Then o valor sugerido é só o dos itens avulsos (o caso da recompensa é verificado na 0051 R7) |
| R6 | O administrador registra, corrige (por ajuste, 0045) e consulta recebimentos na agenda da web, com a lista de pendências de recebimento | Must | Given três pendentes, When abre a lista, Then vê os três com filtros por data, profissional e unidade |
| R7 | O barbeiro registra e vê somente os recebimentos dos próprios atendimentos; o administrador, todos | Must | Given outro barbeiro, When tenta registrar atendimento alheio, Then recebe 403 |
| R8 | Cada registro gera auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given dois tenants, When cada um consulta, Then não vê o outro |
| R9 | Estados vazio, carregando e erro no app e na web; nenhum dado pessoal em log | Should | Given nenhuma pendência, When abre a lista, Then vê o estado vazio |
| R10 | O administrador pode **baixar** uma pendência de recebimento que não será cobrada (cortesia, erro de lançamento), informando motivo obrigatório (texto curto); a baixa é auditada, não lança valor no caixa, tira o atendimento da lista de pendências e o conta como "justificado" na métrica de sucesso; o barbeiro não baixa; o motivo (texto livre) nunca vai para logs nem para a auditoria em texto | Must | Given uma pendência, When o administrador a baixa com motivo, Then ela sai da lista, não há lançamento no caixa e há registro de auditoria sem dados pessoais; Given a baixa sem motivo, Then recebe 422; Given um barbeiro, When tenta baixar, Then recebe 403; Given um atendimento já baixado ou com recebimento, When baixa de novo, Then recebe 409; Given a mesma baixa repetida com a mesma chave de idempotência, Then não duplica |

## 5. Fluxos e estados

- **Caminho feliz:** o barbeiro conclui → registra o recebimento → a entrada aparece no caixa.
- **Vazio:** sem pendências mostra estado vazio.
- **Carregando:** botões bloqueados durante o envio, com chave de idempotência.
- **Erro:** caixa fechado (422), atendimento sem valor a receber (422), duplicidade (idempotente com a mesma chave; 409 com chave diferente), baixa sem motivo (422) ou de atendimento já baixado ou recebido (409), sem permissão (403).
- **Sucesso parcial:** o registro e a entrada no caixa são atômicos.
- **Cancelamento/retry:** repetir é idempotente; correção por ajuste.

## 6. Acceptance Criteria

- [ ] Given um atendimento avulso concluído e o caixa aberto, When o barbeiro registra o recebimento, Then a entrada aparece no extrato.
- [ ] Given o mesmo registro repetido, When processa, Then não há entrada duplicada.
- [ ] Given o caixa fechado, When tenta registrar, Then o atendimento fica pendente.
- [ ] Given um atendimento por plano, When consulta as pendências, Then não consta.
- [ ] Given uma pendência, When o administrador a baixa com motivo, Then sai da lista sem lançamento no caixa; When um barbeiro tenta, Then recebe 403.
- [ ] Given a suíte de componente e o E2E (Playwright, web e API), When rodam, Then passam; o checklist manual do mobile é executado.

## 7. O que fazer

1. Modelar `recebimento_atendimento` (atendimento, valor, forma, diferença, lançamento), com RLS e migrations.
2. Implementar o domínio e os endpoints (`/v1/atendimentos/{id}/recebimento`, `/v1/recebimentos/pendentes`, e a baixa de pendência), ligados ao caixa da 0045.
3. Criar as ações no app do barbeiro e na agenda da web, e a lista de pendências.
4. Escrever testes de integração (idempotência, permissões), de componente e E2E; atualizar `API.md`.

## 8. O que não fazer

- Não alterar o cálculo da comissão.
- Não processar pagamento nem integrar maquininha.
- Não registrar recebimento para atendimento por plano.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0014 e 0019 (agenda e status), 0045 (caixa) | Executar depois delas |
| Risco | Esquecimento de registrar | Lista de pendências e aviso no fechamento do caixa |
| Risco | Valor recebido diferente do preço | Diferença guardada e visível |
| Risco | Atendimento recompensado por fidelidade ainda inexistente na ordem (0051 vem depois) | R5 define a exclusão por "sem valor a receber"; o teste do caso recompensa é a 0051 R7 |

## 10. Resultado

- **Comando/verificação:** testes de integração, de componente (app) e E2E Playwright (web e API); checklist manual do mobile.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o barbeiro registra o recebimento ao concluir e o administrador acompanha as pendências.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): lançamento manual ao concluir o atendimento, com forma de pagamento | fluxo | — | Bruno Lucildo |
| Premissa: o valor recebido pode diferir do preço, e a diferença é guardada | regra | Não | Bruno Lucildo |
| Premissa: recebimento pode ser registrado depois, enquanto houver caixa aberto da unidade | regra | Não | Bruno Lucildo |
| Premissa: atendimento de dia anterior sem recebimento é regularizado registrando o recebimento no caixa aberto (lançamento com a data do registro; o atendimento mantém a sua data); o ajuste da 0045 só corrige recebimento já registrado | regra | Não | Bruno Lucildo |
| Decidido (2026-12-22): o administrador baixa a pendência com motivo obrigatório (cortesia, erro), com auditoria; a baixada sai da lista, conta como "justificada" na métrica e não conta no aviso de pendências do painel 0052; o barbeiro recebe 403 (R10) | regra e painel 0052 | — | Bruno Lucildo |
| Pergunta (default sugerido: o atendimento baixado não aceita recebimento depois, 409; reabrir a baixa está fora do escopo): interação entre baixa e recebimento | R3 e R10 | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R1, R2, R5 e contexto: recebimento cobre os itens avulsos (valor a receber) em vez do preço do agendamento inteiro; R3 (um recebimento por atendimento, 409 com chave diferente, correção por ajuste); R4 (unidade e definição de pendência); R6 (filtro por unidade); premissa de regularização reescrita; pergunta de baixa de pendência; critérios e risco | Agendamento misto (plano ou recompensa mais avulso, 0051 R4) tornava o valor indefinido; premissa citava ajuste sem lançamento original; R5 dependia da 0051 (número maior); "justificados" sem requisito |
| 2026-12-22 | **R10 novo (Must)**: baixa da pendência pelo administrador com motivo obrigatório e auditoria (cria os "justificados" da métrica); R4: pendência exclui os baixados; §5, critério e §11 | Decisão do responsável no quiz das perguntas abertas |
