# Plano — Gestão de assinaturas

- **Status:** rascunho
- **Slug:** assinaturas-gestao
- **Spec:** `.specs/0023-assinaturas-gestao.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0023-assinaturas-gestao
- **Depende de (planos):** `0009-clientes-cadastro`, `0020-notificacoes-basicas`, `0021-planos-cadastro`, `0022-pagamentos-gateway`
- **Bloqueios herdados da spec:** nenhum direto; **herda indiretamente** a pergunta bloqueante da 0022 (condições do Mercado Pago): toda a 0023 é planejada contra a interface e o adaptador falso da 0022 e só roda com gateway real depois da resposta.

## Contexto
Cada cliente tem no máximo uma assinatura viva (Pendente, Ativa ou Suspensa) por barbearia, ciclo mensal com vencimento no dia da contratação (último dia em meses curtos). Nasce Pendente e fica Ativa quando a primeira cobrança é paga (evento "cobrança paga", 0022). A troca de plano vale no próximo ciclo; o cliente cancela direto (efeito no fim do ciclo pago); a alteração é solicitada e o administrador decide.

## Objetivo
O administrador gere assinaturas na web (consultar, vincular, trocar plano, suspender, cancelar, reativar, decidir solicitações) e a API sustenta a contratação e o cancelamento pelo cliente, com cobrança mensal gerada por job e histórico preservado.

## Não-objetivos
Catálogo de planos (0021), cobrança no gateway (0022), saldo/consumo/expiração de créditos (0024), suspensão automática por atraso (0025), telas do cliente (0031), relatórios (0026, 0027), cartão salvo e débito automático, devolução proporcional.

## Usuários e permissões
Administrador: tudo. Cliente: contrata, consulta a própria, cancela (fim do ciclo) e solicita alteração. Barbeiro: sem acesso (403). Outro cliente: 403/404. RLS por `tenant_id`; auditoria das ações do administrador sem PII.

## Fluxos e estados
- Estados: Pendente → Ativa → Suspensa → Ativa; Ativa/Suspensa → Cancelada; Pendente → Cancelada.
- Feliz: contratar → pagar → Ativa → cobrança mensal gerada 5 dias antes do vencimento.
- Vazio: cliente sem assinatura. Carregando: botões bloqueados. Erro: plano indisponível (422), duplicada (409), gateway indisponível na criação da cobrança (assinatura não é criada), 403.
- Parcial: assinatura e primeira cobrança na mesma transação (se a cobrança falhar, nada é criado). Retry: cancelar, suspender e reativar repetidos são idempotentes.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Contratar cria a assinatura Pendente com cópia das condições do plano e a primeira cobrança (0022); a contratação aceita chave de idempotência por tentativa (mesma convenção da 0015) | Must | Given plano disponível, When o cliente contrata, Then a assinatura fica Pendente e a cobrança é criada; Given a mesma tentativa repetida, When contrata, Then não cria segunda assinatura nem segunda cobrança |
| R2 | Um cliente tem no máximo uma assinatura Pendente, Ativa ou Suspensa por barbearia | Must | Given uma assinatura Ativa, When tenta contratar outra, Then recebe 409 |
| R3 | A assinatura fica Ativa quando a primeira cobrança é paga; o dia de vencimento dos ciclos seguintes é o dia da contratação (último dia do mês nos meses curtos), independentemente da data do pagamento | Must | Given cobrança paga em 31/01, When ativa, Then o próximo vencimento é o último dia de fevereiro; Given contratada em 31/01 e paga em 02/02, When ativa, Then o próximo vencimento continua no último dia de fevereiro |
| R4 | Um job gera a cobrança de cada ciclo antes do vencimento (antecedência de 5 dias, premissa da seção 11) para assinaturas Ativas | Must | Given assinatura Ativa, When chega a janela, Then existe uma cobrança Pendente do ciclo e nunca duas |
| R5 | O administrador altera o plano: a mudança vale no próximo ciclo e os créditos não usados do plano anterior não migram | Must | Given troca solicitada no meio do ciclo, When consulta, Then o plano atual segue até o fim do ciclo e o novo começa no seguinte |
| R6 | O cliente solicita a alteração de plano; o administrador aprova ou recusa, com motivo opcional na recusa e uma solicitação pendente por assinatura; a aprovação equivale à troca do R5 (vale no próximo ciclo) | Must | Given solicitação pendente, When o cliente pede outra, Then recebe 409; Given solicitação pendente, When o administrador aprova, Then a troca fica agendada para o próximo ciclo; Given a recusa com motivo, When o cliente consulta, Then vê o estado e o motivo e a assinatura não muda |
| R7 | O administrador suspende e reativa uma assinatura; a suspensão bloqueia só os créditos do plano (0024) | Must | Given assinatura suspensa, When reativada, Then volta a Ativa e os créditos voltam a valer |
| R8 | O administrador cancela a assinatura a qualquer momento, com efeito imediato; o cliente cancela direto, com efeito no fim do ciclo pago (assinatura Pendente: efeito imediato); cobranças Pendentes futuras são canceladas | Must | Given o cancelamento do cliente, When consulta, Then a assinatura segue Ativa até o fim do ciclo e depois fica Cancelada; Given o cancelamento pelo administrador, When consulta, Then a assinatura fica Cancelada na hora |
| R9 | O administrador vincula um cliente a um plano na web (contratação em nome do cliente), gerando a cobrança | Should | Given o administrador, When vincula, Then a assinatura é criada e a cobrança, gerada |
| R10 | O histórico de estados e de planos da assinatura é preservado e consultável; ações do administrador geram auditoria sem dados pessoais | Must | Given uma assinatura cancelada, When consulta, Then o histórico completo permanece |
| R11 | Consulta e listagem por cliente, plano e estado, com paginação; o cliente vê só a própria; o administrador vê todas; o barbeiro não tem acesso; dados isolados por barbearia com RLS | Must | Given outro cliente, When consulta a assinatura alheia, Then recebe 403 ou 404; Given um barbeiro, When consulta, Then recebe 403 |
| R12 | Estados e ações têm eventos de domínio (contratada, ativada, suspensa, reativada, cancelada, plano alterado) para os outros módulos | Must | Given uma ativação, When ocorre, Then o evento é gravado na tabela de eventos |
| R13 | O cancelamento da assinatura (do administrador ou do cliente) não cancela nem perdoa as cobranças Vencidas: elas permanecem devidas, continuam Vencidas e visíveis ao administrador (listas e totais da 0026), e podem ser pagas pelo gateway ou manualmente; só as cobranças Pendentes futuras são canceladas (R8) | Must | Given uma assinatura Ativa com uma cobrança Vencida, When o administrador a cancela, Then a assinatura fica Cancelada, a cobrança Vencida continua Vencida e consta na lista do administrador, e as Pendentes futuras ficam Canceladas; Given essa cobrança Vencida, When é paga, Then fica Paga e a assinatura continua Cancelada |

## Contratos de dados
- `assinatura`: `id`, `tenant_id`, `cliente_id`, `plano_id`, `condicoes_contratadas` (JSON/colunas: valor, serviços e quantidades, limite, regra de créditos — cópia imutável), `estado`, `dia_vencimento`, `ciclo_inicio`, `proximo_vencimento`, `cancelamento_efetivo_em`, `plano_proximo_id` (troca agendada), `motivo_suspensao`, `chave_idempotencia`. Índice único parcial: uma assinatura Pendente/Ativa/Suspensa por `(tenant_id, cliente_id)`.
- `assinatura_historico`: de, para, motivo, ator, instante, plano. `solicitacao_alteracao_plano`: assinatura, plano desejado, estado (pendente/aprovada/recusada), motivo da recusa; única pendente por assinatura.
- Fonte de verdade da cobrança é a 0022; aqui só `cobranca_id` por ciclo (única por `(assinatura_id, ciclo)`). PII: nenhuma além de `cliente_id`. Retenção: histórico não é apagado.

## Integrações
Interna: contrato público de `pagamentos` (criar cobrança idempotente, cancelar Pendente) e de `assinaturas` (planos). Consome "cobrança paga" por job (0020/0022). Gateway indisponível na criação: a contratação falha inteira (sem assinatura órfã). Jobs pg-boss: geração de cobrança por ciclo (chave única por assinatura e ciclo, repetição segura, tentativas limitadas), efetivação de cancelamento e troca no fim do ciclo.

## Decisões e premissas
- Decisões (spec): ciclo mensal e vencimento no dia da contratação; troca vale no próximo ciclo sem migrar créditos; cancelamento do cliente no fim do ciclo pago, alteração solicitada; cobranças Vencidas mantêm-se devidas (R13).
- Premissas (spec): cobrança do ciclo gerada 5 dias antes; Pendente cancela sozinha se a primeira cobrança vencer sem pagamento (executado pelo job da 0025, conforme a pergunta da 0025); sem devolução no cancelamento.
- Premissas deste plano (reversíveis): prazo da primeira cobrança = fim do dia do vencimento, fuso da barbearia; Suspensa mantém ciclo e datas, mas não gera nova cobrança; só Ativa ou Suspensa solicita alteração; troca aprovada depois de a cobrança do próximo ciclo existir cancela a Pendente e gera outra com o novo valor; aviso ao cliente da decisão da solicitação por tipo novo da 0020.
- Dúvida: ordem 0023 antes de 0025 faz o job "Pendente → Cancelada" ficar para a 0025; até lá a Pendente vencida só é cancelada à mão.

## Abordagem
1. Domínio `Assinatura` (estados, ciclo e cálculo de vencimento em fuso da barbearia) com TDD, incluindo bordas (31/01, ano bissexto).
2. Migrations com `tenant_id`, RLS e índice único parcial.
3. Casos de uso: contratar, ativar por evento, gerar cobrança do ciclo, trocar plano, solicitar/decidir alteração, suspender, reativar, cancelar (administrador e cliente), consultar.
4. Endpoints `/v1/assinaturas` e `/v1/solicitacoes-alteracao-plano`; eventos na tabela transacional; auditoria.
5. Jobs pg-boss (ciclo; efetivação no fim do ciclo).
6. Telas web (lista, detalhe, ações, decisão das solicitações).
7. Atualizar `API.md` e `DATA.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: contratar (cliente ou administrador via API) cria assinatura Pendente com cópia das condições e primeira cobrança (adaptador falso), com idempotência e unicidade | R1, R2, R9 (API) | Unitário da cópia de condições; integração (Postgres real): repetição = 1 assinatura e 1 cobrança, 409 com viva, gateway falho não cria nada, RLS; E2E API Playwright | pendente |
| 2 | Ativação por "cobrança paga" e cálculo do ciclo; histórico e eventos | R3, R10, R12 | Unitário TDD: 31/01 pago em 31/01 e em 02/02 → fim de fevereiro, bissexto; integração: evento processado 2x = 1 ativação | pendente |
| 3 | Job de cobrança do ciclo, 5 dias antes, sem duplicar | R4 | Integração com relógio controlado: janela, nunca duas cobranças, Suspensa não gera | pendente |
| 4 | Suspender, reativar e cancelar (administrador e cliente) com efeitos no fim do ciclo e cobranças Vencidas preservadas | R7, R8, R13 | Integração: cancelamento do cliente segue Ativa até o fim do ciclo; do administrador é imediato; Pendentes futuras Canceladas, Vencida intacta e paga depois sem reativar; repetições idempotentes; E2E API | pendente |
| 5 | Troca de plano pelo administrador e solicitação de alteração | R5, R6 | Integração: plano atual segue até o fim do ciclo, novo no seguinte, 409 na segunda solicitação, recusa com motivo visível ao cliente, troca depois da cobrança gerada | pendente |
| 6 | Consulta, listagem, permissões e auditoria | R10, R11 | Integração: filtros e paginação, cliente alheio 403/404, barbeiro 403, auditoria sem PII; confirmação de R6 da 0021 (plano editado não altera assinatura) | pendente |
| 7 | Web: lista, detalhe, ações (vincular, trocar, suspender, cancelar, reativar) e decisão de solicitações | R9, R5, R6, R7, R8 | E2E Playwright web: fluxo completo com adaptador falso, estados vazio/erro, permissões | pendente |

## Arquivos previstos
- `apps/api/src/modules/assinaturas/domain/{assinatura.ts,ciclo.ts,solicitacao-alteracao-plano.ts}`.
- `apps/api/src/modules/assinaturas/application/*.ts` — casos de uso e jobs.
- `apps/api/src/modules/assinaturas/infrastructure/` — repositórios, consumidor de "cobrança paga", jobs.
- `apps/api/src/modules/assinaturas/presentation/` — controllers.
- `apps/api/src/db/migrations/`; `apps/web` — telas; `.docs/API.md`, `.docs/DATA.md`.

## Testes
- Unitário: estados, ciclo e datas em bordas, cópia de condições.
- Integração: idempotência, concorrência na contratação, jobs, RLS, permissões.
- E2E: Playwright (API e web) com adaptador falso; sem teste de app (telas do cliente são da 0031).
- Manual: contratar, simular pagamento no adaptador falso, observar ativação e próxima cobrança.

## Riscos e rollback
- Risco: datas de ciclo em fusos/meses curtos. Mitigação: cálculo no fuso da barbearia e testes de borda.
- Risco: cobrança duplicada. Mitigação: chave única por assinatura e ciclo.
- Risco: spec grande. Mitigação: fatias independentes; divisão adicional possível no refinamento.
- Rollback: migrations aditivas; desligar jobs de ciclo; reverter o PR. Assinaturas já criadas permanecem consultáveis.

## Critério de pronto
- [ ] R1 a R13 verificados (R9 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); isolamento entre tenants e idempotência provados.
- [ ] ADR: modelo de ciclo e agendamento de efeitos no fim do ciclo (cancelamento e troca), se virar convenção.
- [ ] `API.md` e `DATA.md` atualizados; auditoria dos grupos "planos" de `SECURITY.md` §6 cobertos.
- [ ] Sem PII em logs; PR sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Pergunta bloqueante da 0022 (Mercado Pago) | execução real com gateway | Sim para gateway real; não para as fatias com adaptador falso | Bruno Lucildo |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar | Bruno Lucildo |
| Prazo da primeira cobrança; ciclo da Suspensa; troca após cobrança gerada; quem solicita alteração; aviso da decisão | R3, R5, R6 | Não | Bruno Lucildo |
| Premissa de antecedência de 5 dias e Pendente que se cancela sozinha | R4 | Não | Bruno Lucildo |
