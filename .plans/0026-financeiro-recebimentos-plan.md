# Plano — Financeiro: recebimentos

- **Status:** rascunho
- **Slug:** financeiro-recebimentos
- **Spec:** `.specs/0026-financeiro-recebimentos.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0026-financeiro-recebimentos
- **Depende de (planos):** `0009-clientes-cadastro`, `0013-agendamentos-tempo-real` (SSE), `0014-agenda-administrativa`, `0022-pagamentos-gateway`, `0023-assinaturas-gestao`, `0025-inadimplencia`
- **Bloqueios herdados da spec:** nenhum direto; herda indiretamente a pergunta bloqueante da 0022 (Mercado Pago): as telas e consultas usam cobranças geradas pelo adaptador falso ou por fixtures.

## Contexto
O administrador precisa ver o dinheiro que entra e o que está em atraso. É a camada de **consulta e operação** do módulo `financeiro` sobre as cobranças (0022) e assinaturas (0023); 0027 e 0028 reutilizam as mesmas consultas. Só mensalidades aparecem (o app não conhece pagamento de serviço avulso). Primeira entrada do módulo `financeiro`.

## Objetivo
Lista de cobranças com filtros e totais, lista de inadimplentes (além da tolerância), controle de vencimentos, histórico financeiro no detalhe do cliente e registro manual de pagamento, tudo só para o administrador.

## Não-objetivos
Criar/confirmar cobranças (0022), ciclo (0023), regras de tolerância e suspensão (0025), faturamento/MRR/receitas (0027), dashboard (0028), exportação, caixa e despesas.

## Usuários e permissões
Somente administrador (barbeiro e cliente: 403). RLS por `tenant_id`; CPF mascarado nas listas; auditoria no registro manual.

## Fluxos e estados
- Feliz: abrir recebimentos → filtrar → localizar inadimplente → abrir histórico → registrar pagamento.
- Vazio: sem cobranças ou sem inadimplentes. Carregando: esqueleto; botão de registrar bloqueado no envio. Erro: já paga (409), valor/data inválidos (422), 403, rede.
- Retry: mesmo envio com mesma chave de idempotência devolve o mesmo resultado; novo registro sobre cobrança Paga = 409.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | A lista de cobranças mostra cliente, plano, valor, vencimento, estado (Pendente, Paga, Vencida, Cancelada) e data de pagamento, com paginação | Must | Given 30 cobranças, When abre a lista, Then vê a primeira página e navega |
| R2 | Filtros por estado, período de vencimento, cliente e plano | Must | Given o filtro "Vencida" e um período, When aplica, Then só aparecem as vencidas do período |
| R3 | Totais do filtro: valor recebido, pendente e vencido, em centavos formatados | Must | Given um filtro, When exibe, Then os totais correspondem às linhas filtradas |
| R4 | A lista de inadimplentes mostra cliente, valor em aberto, vencimento mais antigo, dias em atraso, situação da assinatura e acesso ao histórico | Must | Given duas cobranças vencidas além da tolerância do mesmo cliente, When consulta, Then o valor em aberto é a soma e os dias contam do vencimento mais antigo; Given cobrança Vencida dentro da tolerância, Then o cliente não entra na lista |
| R5 | O administrador registra pagamento manual de uma mensalidade pela interface, informando forma e data; a ação gera auditoria | Must | Given cobrança Vencida, When registra, Then fica Paga e sai da lista de inadimplentes |
| R6 | O detalhe do cliente (0009) mostra o histórico de cobranças e pagamentos e a situação da assinatura | Must | Given um cliente com cobranças, When abre o detalhe, Then vê o histórico paginado |
| R7 | O controle de vencimentos mostra as cobranças que vencem nos próximos dias, em ordem de vencimento | Should | Given cobranças futuras, When abre a visão, Then vê as próximas em ordem crescente |
| R8 | Somente administradores acessam; dados isolados por barbearia; CPF mascarado nas listas | Must | Given um barbeiro, When abre o financeiro, Then recebe 403 |
| R9 | Estados vazio, carregando e erro; acessibilidade AA; atualização ao vivo quando uma cobrança muda de estado (pelo fluxo SSE da Fase 2, ADR 0012) | Should | Given nenhuma cobrança, When abre, Then vê o estado vazio |
| R10 | Cobranças Vencidas de assinatura Cancelada continuam nas listas e totais: o cliente entra na lista de inadimplentes se a cobrança passou da tolerância, com a situação da assinatura "Cancelada", e o registro de pagamento manual funciona sem reativar a assinatura (0023 R13, 0025 R11) | Must | Given assinatura Cancelada com cobrança Vencida além da tolerância, When abre a lista de inadimplentes, Then o cliente consta com situação "Cancelada" e o valor em aberto; Given o registro do pagamento, When confirma, Then a cobrança fica Paga, o cliente sai da lista e a assinatura segue Cancelada |

## Contratos de dados
- Leitura apenas, sem tabela de negócio nova no caso base: consultas compostas pelos **contratos públicos** de `pagamentos` (cobranças e pagamentos) e `assinaturas` (plano e situação), sem importar camadas internas (ARCHITECTURE §5.4). Premissa: projeção de leitura `financeiro_cobranca_visao` (visão/materialização leve) **só se** o desempenho exigir; caso contrário JOIN direto via contrato.
- Resposta de lista: id da cobrança, `cliente` {id, nome, `cpf_mascarado`}, plano, `valor_centavos`, vencimento, estado, `pago_em`. Totais em centavos (formatação é da tela). Sem e-mail, telefone ou nascimento.
- Registro manual usa `POST` da 0022 com chave de idempotência. PII: CPF só mascarado; histórico financeiro não é apagado.
- Índices: `(tenant_id, estado, vencimento)`, `(tenant_id, cliente_id, vencimento)` para os filtros.

## Integrações
Interna apenas. Chama a API/contrato da 0022 para o registro manual (idempotente). SSE (0013): tipo de evento "cobrança alterada" (identificador e estado, sem PII) adicionado ao catálogo, entregue só ao administrador. Falha: lista mostra erro com "Tentar de novo"; registro repetido é seguro.

## Decisões e premissas
- Decisão (spec): inadimplente = Vencida além da tolerância; cancelar assinatura não cancela Vencidas (R10).
- Premissa (spec): "valor em aberto" soma as Vencidas; "regularização" é o próprio pagamento manual.
- Premissa deste plano: a tolerância vem da configuração da 0025 por contrato público (mesma função usada por 0027 e 0028). Impacto: R4, R10.
- Premissa: total "vencido" de R3 mostra todas as cobranças Vencidas do filtro (inclusive dentro da tolerância), rotuladas como "Vencidas"; só a lista de inadimplentes e seus totais aplicam a tolerância. **Ambiguidade da spec**: R3 diz "vencido" e a decisão diz que dentro da tolerância não entra em "totais de inadimplentes". Impacto: números exibidos.
- Premissa: contratos "chave de idempotência" do registro manual são da 0022 (ver sua premissa).
- Dúvida: exportação para planilha fica em backlog.

## Abordagem
1. Definir as consultas no domínio do `financeiro` (portas de leitura) e as implementações via contratos públicos.
2. Endpoints `GET /v1/financeiro/cobrancas`, `/v1/financeiro/inadimplentes`, `/v1/financeiro/vencimentos` e `GET /v1/clientes/{id}/financeiro` (nomes finais no OpenAPI).
3. Índices em migration; paginação padrão 20/100.
4. Telas web de recebimentos, vencimentos, inadimplentes e a aba financeira do detalhe do cliente.
5. Ligação do registro manual com confirmação na UI.
6. Evento SSE de mudança de cobrança.
7. Atualizar `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: `GET /v1/financeiro/cobrancas` paginada para o administrador, com CPF mascarado, 403 de barbeiro e cliente e RLS | R1, R8 | Integração (Postgres real): 30 cobranças em 2 páginas, CPF mascarado, outro tenant invisível, 403; E2E API Playwright | pendente |
| 2 | Filtros por estado, período, cliente e plano, e totais em centavos | R2, R3 | Integração: filtro "Vencida" + período, totais batem com as linhas, Cancelada excluída dos recebidos; teste de plano de execução/índice nos filtros | pendente |
| 3 | Lista de inadimplentes (soma, dias do vencimento mais antigo, situação da assinatura) incluindo assinatura Cancelada | R4, R10 | Integração com relógio controlado: duas vencidas somam, dentro da tolerância não entra, Cancelada consta com situação "Cancelada" | pendente |
| 4 | Registro manual com idempotência e auditoria pela API do módulo | R5, R10 | Integração: Vencida → Paga e sai da lista, repetir com a mesma chave devolve o mesmo, segundo registro 409, assinatura Cancelada segue Cancelada; E2E API | pendente |
| 5 | Histórico no detalhe do cliente e visão de vencimentos próximos | R6, R7 | Integração: histórico paginado e situação da assinatura, vencimentos em ordem crescente; E2E API | pendente |
| 6 | Telas web e atualização ao vivo | R9, R1 a R7 (UI) | E2E Playwright web: filtrar, ver totais, localizar inadimplente, registrar pagamento, estado vazio/erro, atualização ao vivo, foco e rótulos (AA) | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/` — consultas de leitura e controllers (módulo `financeiro` novo).
- Contratos públicos expostos por `pagamentos` e `assinaturas` (consultas de leitura) — ajustes aditivos.
- `apps/api/src/db/migrations/` — índices; `apps/web` — telas de financeiro e aba do cliente.
- `.docs/API.md`.

## Testes
- Unitário: agregação de inadimplentes (soma, dias, tolerância) como função pura.
- Integração: filtros, totais, RLS, permissões, idempotência do registro.
- E2E: Playwright (API e web).
- Manual: checklist web de `QA.md` §5 (responsividade, teclado, contraste, temas, console).

## Riscos e rollback
- Risco: consultas lentas com muitos registros. Mitigação: índices e paginação; volumes são A DEFINIR (`DATA.md` §5).
- Risco: divergência entre 0026, 0027 e 0028 sobre "vencido". Mitigação: consulta compartilhada e uma só definição.
- Rollback: sem escrita de dados novos (além de índices); reverter o PR e o índice.

## Critério de pronto
- [ ] R1 a R10 verificados (R7 e R9 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); checklist manual web executado.
- [ ] ADR: nenhum previsto; registrar se criar projeção de leitura.
- [ ] `API.md` atualizado; CPF mascarado e sem PII em logs.
- [ ] PR sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar | Bruno Lucildo |
| "Vencido" nos totais de R3 inclui as dentro da tolerância? | números | Não (premissa acima) | Bruno Lucildo |
| Chave de idempotência do registro manual (falta em 0022 R6) | R5 | Não | Bruno Lucildo |
| Exportação para planilha | uso | Não (backlog) | Bruno Lucildo |
