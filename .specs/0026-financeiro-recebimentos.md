# 0026 — Recebimentos e inadimplentes (financeiro)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** financeiro-recebimentos
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0022, 0023 e 0025 (e 0009 da Fase 1); `.docs/BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- Módulo `financeiro` (web, administrador): **consulta de cobranças e pagamentos**, com filtros.
- Visões de **recebidos**, **pendentes** e **vencidos**, e controle de vencimentos.
- **Histórico de cobranças** e de pagamentos por cliente (aba no detalhe do cliente, 0009).
- **Lista de inadimplentes:** cliente, valor em aberto, vencimento, dias em atraso, histórico de cobranças e situação da assinatura.
- **Registro de pagamento manual** e de regularização pela interface (usa a API da 0022).

### Fora do escopo

- Criação e confirmação de cobranças → 0022; ciclo e estados da assinatura → 0023.
- Regras de tolerância e suspensão → 0025.
- Faturamento, MRR e receita por plano, serviço e profissional → 0027.
- Indicadores do dashboard → 0028.
- Exportação de dados e relatórios em arquivo → backlog.
- Caixa e despesas → Fase 5.

## 2. Contexto

O administrador precisa **ver o dinheiro que entra e o que está em atraso** sem abrir planilhas. Esta spec é a camada de **consulta e operação** sobre as cobranças da 0022 e as assinaturas da 0023. Os relatórios agregados (0027) e o dashboard (0028) reutilizam as mesmas consultas.

Só mensalidades de assinatura aparecem aqui: o app não conhece pagamento de serviço avulso.

Decisões compartilhadas: dinheiro em centavos; paginação; fuso da barbearia; auditoria das ações manuais; dados pessoais mínimos e fora de logs; CPF mascarado em listas.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O administrador cobra quem deve e confere quem pagou sem planilha |
| Resultado esperado | Recebimentos e inadimplência claros, com ação de registro manual |
| Métrica de sucesso | O administrador localiza um inadimplente e registra a regularização em poucos passos |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** abrir recebimentos → filtrar → localizar inadimplente → abrir histórico → registrar pagamento.
- **Vazio:** sem cobranças ou sem inadimplentes, estado vazio com explicação.
- **Carregando:** esqueleto da lista; botão de registrar bloqueado durante o envio.
- **Erro:** cobrança já paga (409), valor ou data inválidos (422), sem permissão (403), falha de rede.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** repetir o mesmo envio do registro (mesma chave de idempotência) devolve o mesmo resultado, sem segundo pagamento; um registro novo sobre cobrança já Paga recebe 409.

## 6. Acceptance Criteria

- [ ] Given cobranças de estados diferentes, When filtra por Vencida, Then só aparecem as vencidas e os totais batem.
- [ ] Given um cliente inadimplente, When o administrador registra o pagamento, Then ele sai da lista e a assinatura volta a Ativa se estava suspensa por atraso.
- [ ] Given o detalhe do cliente, When abre, Then mostra o histórico de cobranças.
- [ ] Given um barbeiro, When acessa o financeiro, Then é recusado.
- [ ] Given dois tenants, When cada um lista, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre filtros, inadimplentes e registro manual.

## 7. O que fazer

1. Criar as consultas do módulo `financeiro` (leitura sobre cobranças, pagamentos e assinaturas, obtidas pelos contratos públicos dos módulos `pagamentos` e `assinaturas`, sem importar camadas internas deles; `ARCHITECTURE.md` §5.4) e os endpoints (`/v1/financeiro/cobrancas`, `/v1/financeiro/inadimplentes`), com índices para os filtros.
2. Criar as telas de recebimentos, vencimentos e inadimplentes na web.
3. Acrescentar o histórico financeiro ao detalhe do cliente.
4. Ligar o registro manual à API da 0022, com confirmação.
5. Escrever testes de integração e E2E; atualizar `API.md`.

## 8. O que não fazer

- Não calcular faturamento, MRR nem relatórios agregados (0027).
- Não alterar regras de vencimento ou suspensão.
- Não incluir pagamento de serviço avulso.
- Não expor CPF completo nem dados além do necessário.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0022, 0023 e 0025 | Executar depois delas |
| Risco | Consultas lentas com muitos registros | Índices por estado, vencimento e cliente; medir antes de otimizar |
| Risco | Divergência entre totais e linhas | Mesma consulta para linhas e totais, com teste |

## 10. Resultado

- **Comando/verificação:** testes de integração e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo filtros, totais, inadimplentes e registro manual.
- **Comportamento observável:** o administrador acompanha recebimentos e inadimplência e regulariza pela web.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Premissa: "valor em aberto" soma as cobranças Vencidas (as Pendentes dentro do prazo não entram) | inadimplentes | Não | Bruno Lucildo |
| Premissa: "registro de regularização" é o próprio pagamento manual (sem tela extra) | escopo | Não | Bruno Lucildo |
| Exportação para planilha | uso | Não (backlog) | Bruno Lucildo |
| Decidido (2026-12-22): inadimplente é o cliente com cobrança Vencida **além da tolerância** (`BUSINESS.md` §3); a cobrança Vencida dentro da tolerância aparece como "vencida" e não entra nas listas e totais de inadimplentes | listas, totais e dashboard | — | Bruno Lucildo |
| Decidido (2026-12-22): cancelar a assinatura não cancela as cobranças Vencidas: elas seguem devidas e visíveis ao administrador (R10, 0023 R13) | listas e totais | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | §5: retry do registro manual (idempotência por chave versus 409) reconciliado; R9: fluxo SSE citado sem nova dependência; §7: consultas via contratos públicos; pergunta sobre a definição de inadimplente | Contradição interna (idempotente versus 409), regra de módulos de `ARCHITECTURE.md` §5.4 e divergência com `BUSINESS.md` |
| 2026-12-22 | Definição de inadimplente decidida (além da tolerância, como no BUSINESS.md); requisitos de lista e totais a alinhar ao ler esta decisão | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | R4: lista de inadimplentes só com cobrança Vencida além da tolerância | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | **R10 novo (Must)**: cobranças Vencidas de assinatura Cancelada seguem nas listas, totais e na lista de inadimplentes (situação "Cancelada"), com registro manual sem reativar | Decisão do responsável no quiz das perguntas abertas |
