# 0030 — Estimativa de comissão e fechamento mensal

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** comissao-estimativa-fechamento
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0019, 0022, 0024 e 0029; ADRs 0008, 0013; `.docs/BUSINESS.md` §6.5

## 1. Escopo

### Dentro do escopo

- **Cálculo da estimativa** ao concluir um atendimento: atendimentos avulsos (preço do serviço × percentual) e atendimentos **por plano** (rateio da mensalidade).
- **Estimativa do mês** por barbeiro, com detalhe por atendimento.
- Telas: **administrador** (todos os barbeiros, na web) e **barbeiro** (só a própria, no app).
- **Fechamento mensal**: o administrador marca o mês como "pago".
- **Ajuste** no mês aberto seguinte para atendimento concluído após o fechamento.

### Fora do escopo

- Configuração de percentuais → 0029; evento de conclusão → 0019; mensalidades confirmadas → 0022.
- Pagamento efetivo ao barbeiro, folha, recibos e nota fiscal → fora do produto.
- Comissão sobre serviços avulsos "realmente recebidos" (o sistema não conhece esse pagamento).
- Gestão de despesas e caixa → Fase 5.
- Exportação do fechamento → backlog.

## 2. Contexto

Decisões do responsável (ADR 0013 e quiz de 2026-12-22):

- Atendimento avulso concluído entra com **preço fixo do serviço (do agendamento) × percentual efetivo do barbeiro** (0029).
- Atendimento **por plano** não gera comissão individual: a **mensalidade é rateada** entre os barbeiros pelo número de atendimentos por plano concluídos no mês, e cada barbeiro recebe o seu percentual sobre a sua parte.
- A base do rateio são as **mensalidades confirmadas no mês** (cobranças Pagas, data de confirmação no mês). Sem atendimento por plano no mês, **não há nada a ratear**.
- **Arredondamento half-up em centavos, em cada parte**. Consequência: a soma das partes pode diferir em centavos do total; o relatório mostra a diferença.
- Atendimento concluído **após o fechamento** entra como **ajuste** no mês aberto seguinte, identificado; o mês fechado nunca muda.

O cálculo é feito por **job** que consome o evento "atendimento concluído" da 0019 (tabela de eventos transacional), de forma idempotente por agendamento.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; auditoria do fechamento; o barbeiro vê só o próprio; dados pessoais fora de logs.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (acompanha e fecha) e barbeiro (vê a própria estimativa) |
| Decisão ou ação que muda | O barbeiro sabe quanto deve receber e o administrador fecha o mês com base em números do sistema |
| Resultado esperado | Estimativa correta, atualizada a cada atendimento concluído, e fechamento sem retroatividade |
| Métrica de sucesso | A soma das comissões detalhadas de um barbeiro é igual ao total exibido do mês |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Ao concluir um atendimento avulso, cada item gera comissão igual ao preço do item (snapshot do agendamento) × percentual efetivo vigente, arredondado half-up em centavos | Must | Given corte de R$ 50,00 e 40%, When conclui, Then a comissão é R$ 20,00; Given R$ 33,33 e 40%, Then R$ 13,33 |
| R2 | O percentual usado é copiado no momento da conclusão; alterações posteriores (0029) não mudam a comissão já calculada | Must | Given percentual alterado depois, When consulta o atendimento, Then o valor calculado permanece; Given barbeiro sem percentual na conclusão, When consulta, Then o lançamento fica "sem comissão definida" (valor zero) e não é recalculado quando o percentual for definido |
| R3 | Atendimentos por plano não geram comissão individual e entram na contagem do rateio do mês do barbeiro | Must | Given um atendimento por plano, When conclui, Then não há comissão individual e a contagem do barbeiro aumenta em um |
| R4 | A mensalidade a ratear do mês é a soma das cobranças Pagas com confirmação no mês; é dividida entre os barbeiros em proporção aos atendimentos por plano concluídos; cada parte × percentual base do barbeiro, half-up | Must | Given R$ 300,00, barbeiro A com 2 atendimentos e B com 1, A e B com 40%, When calcula, Then A recebe R$ 80,00 e B, R$ 40,00 |
| R5 | Sem atendimentos por plano no mês, a mensalidade não é rateada e a tela mostra que não há rateio | Must | Given mês sem atendimento por plano, When consulta, Then o rateio é zero e há a explicação |
| R6 | A estimativa do mês por barbeiro mostra avulso, rateio, ajustes e total, com detalhe por atendimento | Must | Given um mês com atendimentos, When abre o detalhe, Then cada linha tem serviço, valor, percentual e comissão |
| R7 | O cálculo é idempotente por agendamento: o mesmo evento processado duas vezes gera uma única comissão | Must | Given o evento repetido, When o job processa, Then não há duplicidade |
| R8 | O administrador fecha o mês marcando "pago"; o fechamento congela os valores por barbeiro e registra autor e instante | Must | Given mês aberto, When o administrador fecha, Then o mês fica Pago e os valores não mudam mais |
| R9 | Atendimento concluído após o fechamento do seu mês (o mês da data do atendimento, no fuso da barbearia) gera um ajuste no mês aberto seguinte, identificado como ajuste de mês anterior | Must | Given mês fechado, When um atendimento daquele mês conclui depois, Then o ajuste aparece no mês seguinte |
| R10 | O administrador vê todos os barbeiros; o barbeiro vê apenas a própria estimativa no app; mês fechado é somente leitura | Must | Given o barbeiro A, When consulta a estimativa do B, Then recebe 403 |
| R11 | Dados isolados por barbearia com RLS; o fechamento gera auditoria sem dados pessoais | Must | Given duas barbearias, When cada uma consulta, Then não vê a outra |
| R12 | Telas na web (administrador) e no app (barbeiro) com estados vazio, carregando e erro; a tela do barbeiro avisa que é uma estimativa | Should | Given mês sem atendimentos, When abre, Then vê o estado vazio e o aviso de estimativa |

## 5. Fluxos e estados

- **Caminho feliz:** o barbeiro conclui o atendimento → o job calcula → a estimativa do mês atualiza → no fim do mês o administrador fecha.
- **Vazio:** barbeiro sem atendimentos mostra total zero e explicação.
- **Carregando:** esqueleto; botão de fechar bloqueado durante o envio.
- **Erro:** barbeiro sem percentual definido (a comissão fica "sem comissão definida" e a tela avisa), mês já fechado (409), sem permissão (403).
- **Sucesso parcial:** cada atendimento é processado em transação própria; o fechamento é atômico para todos os barbeiros do mês.
- **Cancelamento/retry:** fechar de novo um mês fechado é idempotente; o job repete sem duplicar.

## 6. Acceptance Criteria

- [ ] Given um atendimento avulso concluído, When o job processa, Then a comissão corresponde ao preço do agendamento e ao percentual vigente.
- [ ] Given um mês com R$ 300,00 de mensalidades e atendimentos por plano distribuídos, When consulta, Then o rateio por barbeiro segue a proporção e o arredondamento decidido.
- [ ] Given um mês fechado, When um atendimento daquele mês conclui, Then o ajuste aparece no mês seguinte e o mês fechado não muda.
- [ ] Given o barbeiro, When abre a estimativa no app, Then vê só a própria.
- [ ] Given o evento duplicado, When processa, Then não duplica a comissão.
- [ ] Given o E2E (Playwright, web e API) e testes de componente no app, When rodam, Then cobrem cálculo, rateio, fechamento e ajuste.

## 7. O que fazer

1. Modelar `comissao_lancamento`, `comissao_rateio` e `comissao_fechamento`, com `tenant_id`, RLS e migrations.
2. Implementar o domínio do cálculo (avulso, rateio, arredondamento, ajuste) com TDD, em tipos de dinheiro inteiro.
3. Implementar o job que consome o evento de conclusão (lendo cobranças pagas e atendimentos por plano pelos contratos públicos de `pagamentos` e `assinaturas`, sem importar camadas internas) e o fechamento mensal; endpoints (`/v1/comissoes/estimativas`, `/v1/comissoes/fechamentos`) com auditoria.
4. Criar as telas da web (administrador) e do app (barbeiro).
5. Escrever testes unitários (matriz de casos e bordas de arredondamento), de integração e E2E; atualizar `API.md`, `DATA.md` e `BUSINESS.md` §6.5 com as regras decididas.

## 8. O que não fazer

- Não usar valores em ponto flutuante.
- Não recalcular meses fechados.
- Não calcular comissão sobre pagamento de serviço avulso (o sistema não o conhece).
- Não mostrar a estimativa de um barbeiro a outro.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0019 (evento), 0022 (mensalidades), 0024 (atendimentos por plano) e 0029 (percentuais) | Executar depois delas |
| Risco | Spec grande, com dois papéis (administrador e barbeiro) | Mantida por compartilhar o cálculo; o `refine-spec` pode separar a tela do barbeiro |
| Risco | A soma das partes difere em centavos do total | Mostrar a diferença no detalhe do rateio |
| Risco | Mensalidade confirmada depois que o mês fechou | Entra no mês em que foi confirmada (regra fixa); testes de borda de virada de mês |

## 10. Resultado

- **Comando/verificação:** testes unitários do cálculo, de integração (job, idempotência, RLS), de componente (app) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo os exemplos numéricos desta spec.
- **Comportamento observável:** o barbeiro vê a estimativa crescer a cada conclusão e o administrador fecha o mês.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): rateio sobre as mensalidades confirmadas no mês; sem atendimento por plano, nada a ratear | cálculo | — | Bruno Lucildo |
| Decidido (2026-12-22): arredondamento half-up em cada parte, aceitando diferença de centavos | cálculo | — | Bruno Lucildo |
| Decidido (2026-12-22): atendimento após o fechamento entra como ajuste no mês aberto seguinte | fechamento | — | Bruno Lucildo |
| Premissa: há um único pool por barbearia por mês (soma de todas as mensalidades confirmadas), rateado entre todos os barbeiros | cálculo | Não | Bruno Lucildo |
| Premissa: no rateio vale o percentual base do barbeiro (a exceção por serviço vale só nos atendimentos avulsos) | cálculo | Não | Bruno Lucildo |
| Premissa: o fechamento "pago" é um único marcador por mês para toda a barbearia | fechamento | Não | Bruno Lucildo |
| Premissa: o mês de um atendimento é o da data do atendimento (a mesma que o evento da 0019 traz), no fuso da barbearia; já o mês da mensalidade é o da confirmação do pagamento | R4 e R9 | Não | Bruno Lucildo |
| Pergunta (sugestão: só meses já encerrados podem ser fechados): o administrador pode fechar o mês corrente antes de ele terminar? | R8 | Não | Bruno Lucildo |
| Decidido (2026-12-22): o ajuste de atendimento **por plano** concluído após o fechamento usa o **valor por atendimento por plano congelado no fechamento do mês original** e é lançado no mês aberto seguinte; o rateio fechado não muda | R9 para atendimentos por plano | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R2: critério para barbeiro sem percentual; R9: define "seu mês"; §7: leitura por contratos públicos; três linhas novas na seção 11 (mês do atendimento, fechar mês corrente, ajuste por plano) | "Mês" ambíguo, comportamento sem percentual não testável, regra de módulos de `ARCHITECTURE.md` §5.4 e lacuna no ajuste por plano |
| 2026-12-22 | Pergunta bloqueante sobre o ajuste por plano decidida: valor por atendimento do mês original, lançado no mês seguinte | Decisão do responsável no quiz de perguntas bloqueantes |
