# Plano — Dashboard administrativo

- **Status:** rascunho
- **Slug:** dashboard-administrativo
- **Spec:** `.specs/0028-dashboard-administrativo.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0028-dashboard-administrativo
- **Depende de (planos):** `.plans/0014-agenda-administrativa-plan.md`, `.plans/0026-financeiro-recebimentos-plan.md`, `.plans/0027-financeiro-relatorios-plan.md` (e, por elas, 0013 e 0019)
- **Bloqueios herdados da spec:** nenhum bloqueio próprio. Herda, via 0026/0027, a condição bloqueante do Mercado Pago (0022): sem cobranças reais, os blocos financeiros são validados só com o adaptador falso.

## Contexto
O administrador não tem hoje uma tela inicial que resuma o dia e o mês. A spec reúne números que as specs 0014, 0026 e 0027 já calculam; **não cria regra de negócio nova**. Estado atual: nada implementado; as consultas de origem existirão quando as specs anteriores forem concluídas.

## Objetivo
Ao entrar na web, o administrador vê blocos independentes (agenda, atendimentos, clientes e profissionais, assinaturas, financeiro), cada número igual ao da listagem para a qual o bloco leva; os blocos de agenda atualizam ao vivo.

## Não-objetivos
Relatórios detalhados e filtros de período (0027); listagens (0026, 0014); dashboard de barbeiro ou cliente; gráficos avançados e painéis personalizáveis (Fase 5); metas; dados pessoais nos blocos.

## Usuários e permissões
Somente administrador (barbeiro e cliente recebem 403). Isolamento por barbearia (`tenant_id` + RLS, ADR 0004); o tenant vem de `X-Barbearia`. Nenhum dado pessoal nos agregados.

## Fluxos e estados
- Feliz: entra → vê blocos → clica num indicador → chega à lista já filtrada.
- Vazio: barbearia nova mostra zeros e atalhos para os primeiros cadastros.
- Carregando: esqueleto por bloco. Erro: por bloco, com "Tentar novamente"; perda do SSE mostra aviso discreto.
- Retry: recarga manual e reconsulta ao reconectar.

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Mostra os agendamentos do dia e os próximos (próximas horas) com atalho para a agenda do dia | Must | Given agendamentos hoje, When abre, Then a contagem e a lista curta batem com a agenda |
| R2 | Mostra atendimentos concluídos, cancelamentos e "Cliente ausente" do dia e do mês (data do atendimento, fuso da barbearia) | Must | Given um cancelamento hoje, When abre, Then a contagem de cancelamentos o inclui |
| R3 | Mostra clientes cadastrados e profissionais ativos, com atalho para as listagens | Must | Given um profissional desativado, When abre, Then ele não entra na contagem de ativos |
| R4 | Mostra assinaturas ativas e inadimplentes, com atalho para as listagens; "inadimplentes" usa a mesma definição e a mesma consulta da lista de inadimplentes da 0026 (clientes com cobrança Vencida além da tolerância) | Must | Given um cliente com cobrança Vencida além da tolerância, When abre, Then entra em inadimplentes e o total é o da lista da 0026; Given uma assinatura suspensa por atraso, Then o cliente dela está entre os inadimplentes (a suspensão por atraso só ocorre após a tolerância) |
| R5 | Mostra faturamento mensal, receita recorrente mensal e valores pendentes de recebimento do mês atual | Must | Given pagamentos do mês, When abre, Then os valores coincidem com os da 0027 |
| R6 | Cada indicador leva à listagem ou ao relatório correspondente já filtrado | Must | Given o indicador "vencidas", When clica, Then abre a lista de cobranças vencidas |
| R7 | Os indicadores de agenda se atualizam ao vivo pelo fluxo SSE da agenda (herdado da 0014) | Should | Given o dashboard aberto, When um agendamento é criado, Then a contagem do dia atualiza |
| R8 | Somente administradores acessam; dados isolados por barbearia | Must | Given um barbeiro, When abre o endereço do dashboard, Then recebe 403 |
| R9 | Cada bloco carrega de forma independente e falha sem derrubar os demais; estados vazio, carregando e erro | Should | Given falha em um bloco, When abre, Then os outros aparecem e o bloco mostra "Tentar novamente" |
| R10 | Responsivo e acessível (AA): valores com rótulo textual, não só cor | Should | Given leitor de tela, When navega, Then cada indicador tem nome e valor |

## Contratos de dados
Sem tabelas novas (premissa). Respostas somente leitura por bloco, `/v1/dashboard/<bloco>`: contagens inteiras e valores em **centavos**; sem PII. Fonte de verdade: as consultas de origem (agenda 0014, `financeiro` 0026/0027, clientes 0009, profissionais 0007, assinaturas 0023), obtidas por **contratos públicos** dos módulos (`ARCHITECTURE.md` §5.4). Fuso da barbearia para "dia" e "mês". Sem retenção própria.

## Integrações
Nenhuma externa. Interna: fluxo SSE da agenda (0013, usado pela 0014; ADR 0012) para R7; falha do SSE → aviso e reconsulta ao reconectar. Sem escrita, portanto sem idempotência a tratar.

## Decisões e premissas
- Decisão (spec): inadimplente = cliente com cobrança Vencida **além da tolerância** (BUSINESS.md §3), mesma consulta da 0026.
- Decisão (spec): o dashboard reutiliza as consultas de origem; é proibida consulta paralela diferente.
- Premissa: endpoints agregadores ficam no módulo `financeiro` (camada `presentation`, caso de uso por bloco em `application`), lendo outros módulos por contrato público. Impacto: só localização; reversível. Registrar em nota no plano da 0026 se ela já tiver criado outra estrutura.
- Premissa (spec): "próximos agendamentos" = próximas 3 horas; mês = mês corrente, sem seletor.
- Premissa: direção visual e tokens ainda A DEFINIR em `DESIGN.md`; usar o padrão de componentes da web já criado nas Fases 1–2.
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Confirmar nos planos 0014/0026/0027 os nomes dos contratos públicos de consulta que o dashboard reutilizará; se faltar um, registrar desvio nesses planos, não criar consulta nova aqui.
2. Criar um caso de uso por bloco em `apps/api/src/modules/financeiro/application/dashboard/` que chama o contrato público e devolve só agregados.
3. Expor `GET /v1/dashboard/{agenda,atendimentos,cadastros,assinaturas,financeiro}` com guarda de papel administrador.
4. Criar a página inicial do administrador em `apps/web`, um componente por bloco com estados próprios e links para as listagens já filtradas.
5. Assinar o SSE da agenda e reconsultar só os blocos de agenda.
6. Escrever os testes comparando cada número com a listagem de origem; atualizar `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: bloco "agenda do dia" ponta a ponta (endpoint, guarda de papel, RLS, tela com um bloco e atalho) | R1, R8 | Integração: contagem do bloco = contagem da agenda 0014; barbeiro → 403; dois tenants isolados. E2E Playwright: admin abre e vê o bloco | pendente |
| 2 | Atendimentos do dia e do mês (concluídos, cancelamentos, Cliente ausente) | R2 | Integração: cancelamento de hoje entra na contagem; fuso da barbearia na virada do dia. Unitário: janela dia/mês | pendente |
| 3 | Clientes cadastrados e profissionais ativos | R3 | Integração: profissional desativado fora da contagem; igualdade com as listagens 0009/0007 | pendente |
| 4 | Assinaturas ativas e inadimplentes (consulta da 0026) | R4 | Integração: Vencida além da tolerância entra; Vencida dentro da tolerância não; total = lista da 0026; suspensa por atraso listada | pendente |
| 5 | Financeiro: faturamento mensal, MRR e pendentes do mês | R5 | Integração: valores = relatório 0027 para o mesmo mês (virada de mês, fuso) | pendente |
| 6 | Navegação com filtros e estado vazio de barbearia nova | R6 | E2E Playwright: clicar em "vencidas" abre a lista filtrada com o mesmo total; barbearia nova mostra zeros e atalhos | pendente |
| 7 | Blocos independentes, estados e acessibilidade | R9, R10 | E2E: falha forçada em um bloco mostra "Tentar novamente" e os demais aparecem; verificação de rótulos (nome e valor) por leitor de tela/axe | pendente |
| 8 | Ao vivo dos blocos de agenda via SSE | R7 | E2E Playwright: agendamento criado por outra sessão atualiza a contagem do dia; desconexão mostra aviso e reconsulta | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/application/dashboard/*` — um caso de uso por bloco.
- `apps/api/src/modules/financeiro/presentation/dashboard.controller.ts` — rotas `/v1/dashboard/*`, só tradução HTTP.
- `apps/web/**` (página inicial do administrador, componentes de bloco; estrutura de pastas A DEFINIR em DEVELOPMENT §4).
- `apps/api/test/dashboard/*`, `apps/web/e2e/dashboard.spec.ts` — integração e Playwright.
- `.docs/API.md` — endpoints do dashboard.

## Testes
- Unitário: janelas de dia/mês no fuso; formatação de centavos.
- Integração (PostgreSQL real): igualdade número × listagem por bloco; RLS entre dois tenants; 403 para barbeiro.
- E2E (Playwright, web e API): indicadores, navegação com filtro, ao vivo.
- Manual: checklist Web de `QA.md` §5 (responsividade, teclado, tema escuro, estados).

## Riscos e rollback
- Risco: números divergentes das listagens. Mitigação: reutilizar contratos e testar igualdade em cada fatia.
- Risco: muitas consultas na abertura. Mitigação: blocos independentes; medir antes de otimizar.
- Como reverter: não há migration; remover rotas e a página inicial (revert do PR) devolve o estado anterior.

## Critério de pronto
- [ ] Todos os critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] Igualdade número × listagem provada para cada bloco.
- [ ] `API.md` atualizado; sem A DEFINIR bloqueante aberto.
- [ ] Nenhum dado pessoal nos agregados nem em log.
- [ ] Plano atualizado com a evidência de cada fatia.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; este plano fica em `rascunho` | status do plano | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | execução dos gates | Sim, até a 0001 | Bruno Lucildo |
| Nomes finais dos contratos públicos de 0014/0026/0027 (definidos nos planos delas) | fatias 1, 4 e 5 | Não | Dev, ao implementar |
