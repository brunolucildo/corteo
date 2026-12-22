# Plano — Notificações push

- **Status:** rascunho
- **Slug:** push-envio
- **Spec:** `.specs/0033-push-envio.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência
- **Branch sugerida:** feat/0033-push-envio
- **Depende de (planos):** `.plans/0020-notificacoes-basicas-plan.md`, `.plans/0025-inadimplencia-plan.md`, `.plans/0032-notificacoes-preferencias-plan.md` (e `.plans/0010-app-esqueleto-login-plan.md`)
- **Bloqueios herdados da spec:** **BLOQUEANTE** — condições da Expo Notifications, do FCM e do APNs (contas e credenciais, limites do plano gratuito, exigências para iOS) estão "a conferir" e a spec as marca como pergunta bloqueante; a spec manda conferi-las **antes de planejar** (§7, passo 1) e registrar em `INTEGRATIONS.md` §4. **Enquanto não houver resposta explícita do responsável, nenhuma fatia deste plano começa** (`AGENTS.md` §4, regras 2 e 10; `RULES.md` §8). A fatia de integração real (6) fica `bloqueada`; as fatias 1 a 5 usam o adaptador falso e só podem iniciar depois da resposta.

## Contexto
Até a Fase 3 os avisos existem só dentro do app. Esta spec adiciona o canal push: cada notificação criada (0020/0025, e a de comunicado da 0036) gera um envio por job se a preferência da categoria (0032) estiver ligada. Nada implementado.

## Objetivo
Cada notificação elegível gera exatamente um push por dispositivo ativo do destinatário com vínculo ativo, com texto fixo, toque que abre a tela certa, falha de envio sem afetar a operação de negócio.

## Não-objetivos
Preferências (0032); criação e tipos de notificação (0020/0025/0036); push do administrador; e-mail/SMS; notificações agendadas no aparelho; tipos novos de aviso; push enviado de dentro de transação de negócio.

## Usuários e permissões
Cliente e barbeiro registram o **próprio** dispositivo; ninguém registra ou remove token alheio. O servidor só envia a destinatários com **vínculo ativo** na barbearia (R10). Job usa papel de banco administrativo de forma controlada, sempre filtrando por tenant. Tokens completos e textos nunca em log.

## Fluxos e estados
- Feliz: login → explicação → permissão → token registrado → evento gera notificação → job envia → toque abre a tela.
- Vazio: sem dispositivo registrado, sem envio. Erro: permissão negada (lista continua), token inválido, Expo indisponível (retry), sem vínculo.
- Parcial: envio por dispositivo é independente. Retry: job, registro e remoção do token são idempotentes.

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O app pede permissão de notificações em um momento explicado ao usuário e registra o token da Expo no servidor, associado à conta, plataforma e dispositivo | Must | Given permissão concedida, When o app abre logado, Then o token fica registrado uma única vez por dispositivo |
| R2 | Ao sair da conta ou revogar a permissão, o token deixa de receber push | Must | Given logout, When chega uma notificação, Then o dispositivo não recebe push; Given a permissão revogada no sistema, When o app abre, Then o token é desativado no servidor |
| R3 | Cada notificação gerada pelo sistema produz um job de envio para os dispositivos ativos do destinatário, se a preferência da categoria estiver ligada | Must | Given categoria desligada, When a notificação é gerada, Then não há envio; Given ligada, Then há um envio por dispositivo |
| R4 | O envio é idempotente (chave única por notificação e dispositivo): a mesma notificação reprocessada não gera push duplicado | Must | Given o job repetido, When processa duas vezes, Then o dispositivo recebe um só push |
| R5 | O texto do push é fixo por tipo, sem nome de terceiros e sem dados sensíveis; o toque abre a tela relacionada | Must | Given um push de cancelamento, When o usuário toca, Then o app abre o detalhe do agendamento |
| R6 | Token reportado como inválido pela Expo é desativado; falhas temporárias (inclusive timeout da chamada à Expo) são repetidas com limite e espera crescente, e esgotado o limite o envio é registrado como falho, sem nova repetição | Must | Given token inválido, When o recibo indica erro, Then o token é desativado; Given timeout da Expo, When o job repete até o limite, Then o envio fica registrado como falho |
| R7 | A falha de envio nunca desfaz nem bloqueia a operação de negócio que gerou a notificação | Must | Given a Expo indisponível, When um agendamento é cancelado, Then o cancelamento conclui e o envio é repetido depois |
| R8 | Um usuário com vários dispositivos recebe em todos; o mesmo dispositivo com duas contas recebe só para a conta ativa | Must | Given dois dispositivos, When chega a notificação, Then ambos recebem; Given o mesmo dispositivo usado pela conta B e depois pela A, When a A entra, Then o token passa a pertencer só à A |
| R9 | Adaptador da Expo atrás de interface, com adaptador falso para testes; segredos só por variável de ambiente; tokens e textos não são logados por inteiro | Must | Given os logs de um envio, When inspeciona, Then não há token completo nem texto da notificação |
| R10 | Dados isolados por barbearia com RLS; o servidor só envia a destinatários com vínculo ativo na barbearia | Must | Given vínculo desativado, When chega a notificação, Then não há push |
| R11 | O app trata o estado "permissão negada" explicando como ativar e continua mostrando a lista dentro do app | Should | Given permissão negada, When abre a lista, Then todas as notificações aparecem normalmente |

## Contratos de dados
- `dispositivo_push` (id, conta_id, token_expo — dado pessoal indireto, plataforma, dispositivo_id, ativo, criado/desativado_em). Registro de envio `envio_push` (tenant_id, notificacao_id, dispositivo_id, estado, tentativas, recibo_id, erro_codigo), **chave única (notificacao_id, dispositivo_id)** para idempotência.
- Fonte de verdade: tabelas acima; notificação é da 0020. Texto do push = texto fixo por tipo, sem nome de terceiros.
- Retenção (premissa, a confirmar): token desativado removido após 30 dias; `envio_push` 30 dias (alinhado ao job de limpeza); revisar com `COMPLIANCE.md`. O pedido de exclusão (0035) remove os dispositivos da conta.

## Integrações
Expo Push (FCM/APNs por trás), atrás da interface `EnviadorPush` com adaptador falso para testes (R9). Autenticação por token de acesso da Expo em variável de ambiente (nunca commitado; onde ficam os segredos é A DEFINIR em `SECURITY.md` §3). Timeout curto por chamada (valor definido no plano de implementação, ex.: 10 s — a conferir), retry com espera crescente e limite de tentativas via pg-boss (ADR 0008); esgotado → `envio_push` = falho, sem nova repetição; recibos verificados por job posterior (período a definir); idempotência por chave única. Caminho de falha: Expo fora do ar nunca desfaz a operação (R7). **Todos os limites e exigências são "a conferir" no provedor.**

## Decisões e premissas
- Decisão (spec): todos os tipos de aviso existentes viram push, respeitando preferências; envio por job.
- Premissa (spec): permissão pedida após o primeiro login, com tela explicativa; texto do push reutiliza o texto fixo da notificação.
- **Decisão pendente de modelo (spec §11, não bloqueante, "decidida no plano antes das migrations")**: o dispositivo pertence à **conta** (global, como as sessões, ADR 0005), sem `tenant_id`, com o envio filtrado por vínculo ativo (R10). **Atenção:** `AGENTS.md` §4.6 e o ADR 0004 dizem que toda tabela de negócio tem `tenant_id` e RLS; a spec §1/§7 também fala em `tenant_id` e RLS no dispositivo. Proposta: `dispositivo_push` com RLS por `conta_id` (política própria, documentada em ADR) e `envio_push` com `tenant_id`. **O Advisor deve confirmar ou rejeitar antes da migration**, por tocar multi-tenancy.
- Premissa: um mesmo `token_expo` pertence a uma só conta ativa (troca de conta no aparelho reatribui; R8).
- ADRs a escrever: (1) dispositivo de push por conta × por vínculo e a RLS correspondente; (2) política de retry/timeout e retenção do envio de push.
- Dúvida em aberto: **condições Expo/FCM/APNs (bloqueante, ver topo)**; retenção (definida aqui, premissa).

## Abordagem
0. **Pré-requisito:** obter a resposta do responsável sobre Expo/FCM/APNs e registrá-la em `INTEGRATIONS.md` §4; só então prosseguir.
1. Migration Drizzle de `dispositivo_push` e `envio_push` com RLS (SQL à mão) e chaves únicas.
2. Interface `EnviadorPush` + adaptador falso (padrão de teste); contrato público de dispositivos.
3. Endpoints `/v1/dispositivos` (registrar, remover) e casos de uso com reatribuição de token.
4. Job `enviar-push` (pg-boss) disparado por notificação gravada: checa preferência (0032), vínculo ativo, dispositivos ativos; grava `envio_push` e chama o adaptador fora de qualquer transação de negócio.
5. Job de recibos e tratamento de token inválido; retry com limite.
6. Textos fixos por tipo e payload de navegação (rota interna).
7. App: tela explicativa e permissão, registro do token, remoção no logout, tratamento de toque e links profundos.
8. Adaptador real da Expo (slice 6) e checklist manual com aparelhos.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino no servidor: registrar/remover dispositivo e job que envia 1 push pelo adaptador falso | R1, R2, R3, R9 | Integração: registrar token (único por dispositivo), remover no logout; notificação gerada com categoria ligada → 1 envio por dispositivo ativo; categoria desligada → nenhum. E2E API (Playwright) do registro | pendente (só após a resposta da pergunta bloqueante) |
| 2 | Idempotência, vínculo ativo e vários dispositivos/contas | R4, R8, R10 | Integração: job repetido → 1 push; 2 dispositivos recebem ambos; mesmo aparelho com contas B e A → token passa à A; vínculo desativado → sem push; RLS | pendente (idem) |
| 3 | Resiliência: token inválido, timeout, retry com limite, falha isolada da operação | R6, R7 | Integração com adaptador falso configurável: recibo de erro desativa o token; timeout repete até o limite e marca falho; Expo indisponível → cancelamento do agendamento conclui e envio é repetido depois | pendente (idem) |
| 4 | Textos fixos e payload de navegação; logs sem token/texto | R5, R9 | Unitário: texto por tipo sem nome de terceiros; payload aponta a rota interna. Integração: inspeção dos logs sem token completo nem texto | pendente (idem) |
| 5 | App: permissão, registro do token, logout, toque e links profundos, permissão negada | R1, R2, R5, R11 | Componente: tela explicativa antes do pedido; token registrado uma vez; logout remove; toque abre o detalhe do agendamento; permissão negada mantém a lista. Manual: checklist mobile | pendente (idem) |
| 6 | Integração real Expo/FCM/APNs e verificação em aparelhos Android (e iOS, se viável) | R1–R9 (canal real) | Manual: push real recebido e toque abre a tela certa (evidência `QA.md` §7, sem dados pessoais); contrato do adaptador real contra o falso | **bloqueada** (resposta sobre Expo/FCM/APNs; credenciais e conta iOS) |

## Arquivos previstos
- `apps/api/src/modules/notificacoes/domain/push/*`, `application/push/*` (casos de uso, interface `EnviadorPush`), `infrastructure/push/*` (adaptadores Expo e falso, repositórios), `presentation/dispositivos.controller.ts`.
- `apps/api/src/modules/notificacoes/application/push/enviar-push.job.ts` — job pg-boss.
- `apps/api/drizzle/*` — migration com RLS.
- `apps/mobile/**` — permissão, registro, links profundos, toque.
- `.docs/INTEGRATIONS.md` §4, `.docs/SECURITY.md`, `.docs/API.md`, `.docs/DATA.md`, `.adrs/*`.

## Testes
- Unitário: mapa tipo → texto fixo; política de retry.
- Integração (PostgreSQL real, adaptador falso): idempotência, RLS, falhas, preferência, vínculo.
- E2E: Playwright de API para dispositivos; app só componente.
- Manual: checklist mobile `QA.md` §5 (push real, economia de bateria, tela bloqueada).

## Riscos e rollback
- Risco: iOS exige credenciais/conta possivelmente pagas (a conferir). Mitigação: validar Android primeiro; fatia 6 bloqueada até a resposta.
- Risco: texto aparece na tela bloqueada. Mitigação: texto mínimo e fixo.
- Risco: push não chega com economia de bateria. Mitigação: checklist; a lista dentro do app é o registro confiável.
- Risco: conflito de modelo (dispositivo sem `tenant_id`). Mitigação: ADR e validação do Advisor antes da migration.
- Como reverter: desativar o job (feature flag/registro do worker) interrompe o push sem afetar notificações; migration reversível (drop das duas tabelas); revert do PR.

## Critério de pronto
- [ ] Resposta sobre Expo/FCM/APNs registrada em `INTEGRATIONS.md` §4 e pergunta bloqueante fechada.
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] Idempotência, RLS e falha isolada provadas; nenhum token/texto/segredo em log ou repositório.
- [ ] Push real recebido em Android (e iOS, se possível), com evidência sem dados pessoais.
- [ ] `API.md`, `SECURITY.md`, `INTEGRATIONS.md`, `DATA.md` e ADRs atualizados.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Condições da Expo Notifications, FCM e APNs: contas, credenciais, limites gratuitos, exigências do iOS | viabilidade do push; todo o plano | **Sim** (bloqueia o plano inteiro; fatia 6 `bloqueada`) | Bruno Lucildo |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Dispositivo por conta (sem `tenant_id`) × por vínculo, versus a regra de `tenant_id` em toda tabela | modelo e RLS | Não (spec), mas o Advisor confirma antes da migration | Bruno Lucildo / Advisor |
| Retenção do registro de envio e dos tokens desativados (proposta: 30 dias) | LGPD | Não | Bruno Lucildo |
| Timeout, número de tentativas e período de verificação dos recibos | resiliência | Não (valores fixados na implementação, a conferir no provedor) | Dev / Advisor |
