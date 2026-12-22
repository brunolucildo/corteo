# 0053 — Séries históricas e comparativos

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** paineis-historicos
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0027, 0028 e 0043; ADR 0008

## 1. Escopo

### Dentro do escopo

- **Séries mês a mês** de faturamento (mensalidades recebidas), **MRR**, atendimentos concluídos e assinaturas ativas.
- **Comparativos**: mês atual contra o anterior e contra o mesmo mês do ano anterior (quando houver dado).
- **Comparativo entre unidades** nos mesmos indicadores.
- **Fotografia mensal** (snapshot) gravada por job na virada do mês, para o MRR e as assinaturas ativas, que hoje só existem no presente.
- Gráficos simples na web, com tabela equivalente acessível.

### Fora do escopo

- Resultado do período (receitas menos despesas) → 0052.
- Indicadores de operação e de clientes → 0054.
- Previsões, metas e alertas → não pedidos.
- Reconstrução retroativa de meses anteriores à ativação do snapshot → backlog (premissa: o MRR histórico começa na primeira fotografia).
- Exportação para arquivo → backlog.

## 2. Contexto

A Fase 3 calculou o MRR e as assinaturas ativas **no presente**, sem histórico. Para mostrar evolução é preciso **guardar uma fotografia por mês**: um job (pg-boss) grava, no fim de cada mês e por unidade quando aplicável, os números daquele momento. Faturamento e atendimentos podem ser **recalculados do passado** porque derivam de lançamentos com data; **MRR e assinaturas ativas** não, e por isso precisam do snapshot.

O painel é de **leitura**. Os números são os mesmos das specs de origem (0027), apenas **ao longo do tempo**.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; somente administrador; gráficos com tabela equivalente (acessibilidade); estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O dono enxerga a tendência do negócio e compara filiais |
| Resultado esperado | Séries e comparativos corretos, com snapshot confiável |
| Métrica de sucesso | O valor de um mês na série é igual ao que o relatório daquele mês mostrava |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Um job grava, na virada do mês (00:00 do dia 1 no fuso de cada barbearia, atribuída ao mês que termina), a fotografia de MRR (definição da 0027 R5) e de assinaturas ativas (por barbearia; por unidade só conforme a pergunta bloqueante da seção 11), de forma idempotente, em transação própria por barbearia, registrando o instante da captura | Must | Given o job rodado duas vezes no mesmo mês, When consulta, Then há uma só fotografia; Given o job executado com atraso, When consulta, Then a fotografia mostra o instante real da captura |
| R2 | A série mensal de faturamento e de atendimentos concluídos é calculada, para os últimos 12 meses, das cobranças Pagas (faturamento de mensalidades, mesma definição da 0027 R1) e dos atendimentos Concluídos (por unidade do agendamento, 0044 R11) | Must | Given 12 meses de dados, When consulta, Then devolve 12 pontos corretos |
| R3 | A série de MRR e de assinaturas ativas usa as fotografias, e meses sem fotografia aparecem como "sem dado" | Must | Given um mês sem snapshot, When consulta, Then aparece "sem dado" e não zero |
| R4 | O comparativo mostra o mês atual contra o anterior e contra o mesmo mês do ano anterior, em valor e em percentual; quando o mês atual está em andamento, o comparativo é rotulado como parcial | Must | Given os dois meses, When compara, Then a variação está correta; Given divisão por zero, Then mostra "não se aplica" |
| R5 | O comparativo entre unidades mostra lado a lado os indicadores que têm unidade (só atendimentos concluídos, conforme a decisão da seção 11), no mesmo período, com a soma fechando com o total da barbearia | Must | Given duas unidades, When compara, Then cada uma mostra seus números e a soma fecha com o total |
| R6 | O mês corrente é exibido como parcial, identificado como "em andamento", e usa os valores atuais calculados na hora (nunca uma fotografia) | Must | Given o mês atual, When abre a série, Then é marcado como em andamento |
| R7 | Cada gráfico tem tabela equivalente e rótulos acessíveis; não depende só de cor | Must | Given o leitor de tela, When navega, Then lê os valores da tabela |
| R8 | Somente administradores acessam; dados isolados por barbearia com RLS | Must | Given um barbeiro, When acessa, Then recebe 403 |
| R9 | Estados vazio, carregando e erro; barbearia nova mostra a explicação de que o histórico se forma com o tempo | Should | Given barbearia sem fotografia, When abre, Then vê a explicação |

## 5. Fluxos e estados

- **Caminho feliz:** abrir o painel → ver as séries → comparar com o mês anterior e entre unidades.
- **Vazio:** sem dados, estado vazio com a explicação.
- **Carregando:** esqueletos por gráfico.
- **Erro:** falha de um bloco com nova tentativa; falha do job (repetido, idempotente).
- **Sucesso parcial:** blocos independentes.
- **Cancelamento/retry:** o job de fotografia repete sem duplicar.

## 6. Acceptance Criteria

- [ ] Given o fim do mês, When o job roda, Then grava a fotografia de MRR e assinaturas ativas, uma vez.
- [ ] Given a fotografia do mês, When consulta a série, Then o valor coincide com o do relatório do mês (0027).
- [ ] Given um mês sem fotografia, When consulta, Then aparece "sem dado".
- [ ] Given o mês em andamento, When abre a série, Then aparece como parcial e com valores atuais.
- [ ] Given o job executado com atraso, When consulta a fotografia, Then o instante da captura é exibido.
- [ ] Given o comparativo entre unidades, When soma, Then fecha com o total da barbearia.
- [ ] Given dois tenants, When cada um consulta, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API) com dados semeados e relógio controlado, When roda, Then cobre séries, comparativos e fotografia.

## 7. O que fazer

1. Modelar `fotografia_mensal` (indicadores por barbearia e unidade), com `tenant_id`, RLS e migrations.
2. Implementar o job de fotografia (pg-boss, idempotente) e as consultas das séries e comparativos.
3. Implementar endpoints (`/v1/paineis/series`, `/v1/paineis/comparativos`) e atualizar `API.md` e `OBSERVABILITY.md` (métrica do job).
4. Criar o painel na web com gráficos simples e tabela equivalente.
5. Escrever testes de integração com relógio controlado e E2E.

## 8. O que não fazer

- Não inventar histórico de MRR de meses sem fotografia.
- Não incluir previsões nem metas.
- Não depender só de cor nos gráficos.
- Não expor dados pessoais.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0027, 0028 (indicadores) e 0043 (unidade) | Executar depois delas |
| Risco | Fotografia perdida por falha do job, ou capturada tarde com o estado já alterado | Repetição e alerta; o instante da captura fica registrado e visível; meses perdidos aparecem como "sem dado" (não se reconstrói) |
| Risco | Histórico só começa a partir da fotografia | Explicação na tela e premissa registrada |
| Risco | Biblioteca de gráficos pesada | Escolher no plano, com acessibilidade como critério |

## 10. Resultado

- **Comando/verificação:** testes de integração com relógio controlado e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes com séries e variações conferidas à mão.
- **Comportamento observável:** o administrador vê a evolução mensal e compara com o mês anterior e entre filiais.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): entram séries históricas e comparativos de faturamento, MRR e atendimentos | escopo | — | Bruno Lucildo |
| Premissa: o histórico de MRR e de assinaturas ativas começa na primeira fotografia | dados | Não | Bruno Lucildo |
| Premissa: janela de 12 meses nas séries | experiência | Não | Bruno Lucildo |
| Decidido (2026-12-22): o comparativo entre unidades cobre **só atendimentos concluídos** (e o valor deles); MRR, assinaturas ativas e faturamento de mensalidades só no total da barbearia | modelo da fotografia e do comparativo | — | Bruno Lucildo |
| Premissa: faturamento desta spec é o de mensalidades da 0027 (data de confirmação), diferente das receitas do painel de resultado (0052, regime de caixa); a tela rotula a diferença | cálculo | Não | Bruno Lucildo |
| Biblioteca de gráficos para a web | UI | Não (escolhida no plano, com acessibilidade) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R1 (instante de referência no fuso da barbearia, transação por barbearia, instante da captura; unidade condicionada à pergunta), R2 (fontes), R4 (comparativo parcial), R5 e R6; risco do job tardio; novas perguntas (indicadores por unidade, bloqueante) e premissa de rótulo; critérios | MRR e assinaturas não têm unidade no modelo (0043/0044); fotografia tardia gravaria estado errado; mês em andamento e comparativos ambíguos |
| 2026-12-22 | Pergunta bloqueante de R1 e R5 decidida: comparativo só de atendimentos | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | Texto de requisito atualizado para refletir a decisão já registrada na seção 11 | Referência a pergunta bloqueante já decidida |
