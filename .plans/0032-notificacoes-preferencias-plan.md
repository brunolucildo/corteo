# Plano — Preferências de notificação

- **Status:** rascunho
- **Slug:** notificacoes-preferencias
- **Spec:** `.specs/0032-notificacoes-preferencias.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência
- **Branch sugerida:** feat/0032-notificacoes-preferencias
- **Depende de (planos):** `.plans/0010-app-esqueleto-login-plan.md`, `.plans/0020-notificacoes-basicas-plan.md` (e `.plans/0025-inadimplencia-plan.md`, que define os tipos de aviso de plano e cobrança)
- **Bloqueios herdados da spec:** nenhum. (A pergunta bloqueante de push é da 0033, que consome este contrato.)

## Contexto
Hoje todo aviso existe só na lista dentro do app (0020/0025). Antes de haver push (0033), cada pessoa precisa poder escolher o que receberá. Nada implementado.

## Objetivo
Cliente e barbeiro ligam e desligam o push por categoria (agendamentos, lembretes, plano e cobrança, comunicados) em "Preferências de notificação"; a lista dentro do app não é afetada; o módulo de envio consulta a preferência por contrato público.

## Não-objetivos
Registro de dispositivo e envio (0033); lista de notificações e seus tipos (0020/0025); preferências de e-mail; tela de perfil (0034); comunicados em si (0036); preferências do administrador; preferência por tipo individual; desligar a lista dentro do app.

## Usuários e permissões
Cliente vê Agendamentos, Lembretes, Plano e cobrança, Comunicados; barbeiro vê só Agendamentos e Comunicados. Cada usuário lê e altera **só as próprias** preferências (alheias → 403). Preferência é por conta **e** barbearia; RLS por `tenant_id`.

## Fluxos e estados
- Feliz: abrir "Preferências de notificação" → desligar uma categoria → push dessa categoria deixa de sair (efeito verificado na 0033, R3).
- Carregando: esqueleto; interruptor bloqueado no envio. Erro: falha ao salvar reverte o interruptor com mensagem; sem rede.
- Vazio: não se aplica. Parcial: cada interruptor é independente. Retry: repetir a mesma alteração é idempotente.
- Permissão do sistema operacional negada: aviso com o caminho para ativar (R8).

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Cada conta tem, por barbearia, uma preferência de push por categoria (ligada ou desligada), com padrão ligada | Must | Given conta nova, When consulta, Then todas as categorias do papel estão ligadas |
| R2 | As categorias exibidas dependem do papel, conforme os tipos de aviso da 0020 e da 0025: o cliente vê Agendamentos, Lembretes, Plano e cobrança e Comunicados; o barbeiro vê só Agendamentos e Comunicados (não recebe lembrete nem aviso de plano) | Must | Given um barbeiro, When abre a tela, Then vê só "Agendamentos" e "Comunicados" e não vê "Plano e cobrança" nem "Lembretes" |
| R3 | O usuário liga e desliga cada categoria, e a alteração vale imediatamente para os próximos envios | Must | Given "Lembretes" desligada, When a API de consulta é chamada em seguida, Then devolve "desligada"; o efeito no envio (sem push no horário do lembrete) é verificado na 0033, R3 |
| R4 | Desligar uma categoria não remove nem esconde as notificações dela na lista dentro do app | Must | Given "Agendamentos" desligada, When um agendamento é cancelado, Then a notificação aparece na lista |
| R5 | A API de preferências é consultável pelo módulo de envio de push e só altera a preferência do próprio usuário | Must | Given outro usuário, When tenta alterar a preferência alheia, Then recebe 403 |
| R6 | A preferência é por conta e barbearia: trocar de barbearia mostra as preferências daquela barbearia | Must | Given dois vínculos, When troca de barbearia, Then vê as preferências correspondentes |
| R7 | Contas existentes antes desta spec recebem o padrão sem ação do usuário | Must | Given conta antiga, When consulta, Then as categorias aparecem ligadas |
| R8 | Tela com estados carregando e erro, rótulos de acessibilidade e explicação curta de cada categoria; informa quando o sistema operacional bloqueou as notificações do app | Should | Given permissão negada no aparelho, When abre a tela, Then vê o aviso com o caminho para ativar |
| R9 | Dados isolados por barbearia com RLS; nenhum dado pessoal em log | Must | Given duas barbearias, When cada uma consulta, Then só vê as próprias |

## Contratos de dados
`preferencia_notificacao` (tenant_id, conta_id, categoria enum, ligada bool, atualizada_em), unicidade (tenant_id, conta_id, categoria). **Ausência de linha = ligada** (padrão). Fonte de verdade: esta tabela. Mapa fixo **tipo de notificação → categoria** em código (domínio de `notificacoes`), coberto por teste que falha se um tipo existente não tiver categoria. Contrato público: `obterPreferencia(contaId, tenantId, categoria): boolean` para o envio (0033). PII: só ids. Retenção: enquanto existir o vínculo; o pedido de exclusão (0035) anonimiza/remove as linhas da conta.

## Integrações
Nenhuma externa. Interna: contrato público do módulo `notificacoes` consumido pelo job da 0033 (ADR 0003); consulta de papel do vínculo via contrato de `identidade-acesso`. Sem timeout/retry próprios (leitura local).

## Decisões e premissas
- Decisão (spec): quatro categorias, granularidade por categoria; push respeita a preferência; lista dentro do app não é controlada.
- Premissa (spec): padrão ligado em todas as categorias.
- Premissa deste plano: o padrão é **calculado pela ausência de linha** (sem backfill de contas existentes, que satisfaz R7 sem migration de dados). Diverge em forma do §7 da spec ("migration com padrão retroativo"), mas não no comportamento observável; reversível (um backfill posterior não muda o resultado). Impacto: R1, R7.
- Premissa (spec §11, não confirmada): ponto de entrada do barbeiro = item "Preferências de notificação" na tela de notificações da 0020. Impacto: navegação do barbeiro.
- Premissa: a lista de categorias por papel é derivada do papel do vínculo (3 papéis fixos, ADR 0005); administrador não tem preferências.
- ADRs a escrever: nenhum (decisão pequena e reversível, registrada neste plano).
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Migration Drizzle de `preferencia_notificacao` com `tenant_id`, RLS (SQL à mão) e unicidade.
2. Domínio: enum de categorias, matriz papel × categoria, mapa tipo → categoria (TDD).
3. Casos de uso `ConsultarPreferencias` e `AlterarPreferencia` (upsert idempotente) e contrato público para o envio.
4. Controller `/v1/preferencias-notificacao` (GET lista por papel, PUT por categoria) sem regra de negócio.
5. Tela do app com interruptores, explicação curta por categoria e aviso de permissão do sistema.
6. Atualizar `API.md`; checklist manual.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: GET devolve as categorias do papel, todas ligadas (conta nova e antiga), por barbearia, com RLS | R1, R2, R6, R7, R9 | Integração: conta nova e conta anterior à spec → tudo ligado; barbeiro vê só Agendamentos e Comunicados; dois vínculos/dois tenants isolados. E2E API (Playwright) do GET | pendente |
| 2 | PUT por categoria (idempotente) e proteção contra alteração alheia | R3, R5 | Integração: desligar Lembretes e reconsultar → desligada; repetir o PUT sem efeito extra; usuário B altera a de A → 403; alteração de um usuário não muda a do outro | pendente |
| 3 | Contrato público para o envio e mapa tipo → categoria | R5, R3 | Unitário: todo tipo de aviso das 0020/0025 mapeia para categoria (teste falha se faltar). Integração: contrato devolve "desligada" após o PUT | pendente |
| 4 | Lista dentro do app não é afetada | R4 | Integração com a 0020: categoria "Agendamentos" desligada, agendamento cancelado → notificação aparece na lista | pendente |
| 5 | Tela "Preferências de notificação" no app (cliente e barbeiro) | R2, R8, R3 | Componente: categorias por papel, interruptor reverte em erro, estados carregando/erro, aviso de permissão negada do SO. Manual: checklist mobile `QA.md` §5 | pendente |

## Arquivos previstos
- `apps/api/src/modules/notificacoes/domain/preferencia/*` — categorias, matriz, mapa tipo → categoria.
- `apps/api/src/modules/notificacoes/application/preferencia/*` — casos de uso e contrato público.
- `apps/api/src/modules/notificacoes/infrastructure/*` e `.../presentation/preferencias.controller.ts`.
- `apps/api/drizzle/*` — migration com RLS.
- `apps/mobile/**` — tela e entrada de navegação (cliente: ponto da 0034, ainda oculto; barbeiro: tela de notificações).
- `.docs/API.md`.

## Testes
- Unitário: matriz papel × categoria; mapa de tipos completo.
- Integração (PostgreSQL real): RLS, padrão, idempotência, 403.
- E2E: Playwright de API; nativo só componente (0041 decide a ferramenta).
- Manual: checklist mobile `QA.md` §5, incluindo permissão negada no sistema.

## Riscos e rollback
- Risco: tipo de aviso novo sem categoria. Mitigação: teste do mapa.
- Risco: spec pequena. Mantida (habilita o push).
- Como reverter: migration reversível (drop da tabela; ausência de linha = ligada, comportamento anterior preservado); revert do PR e esconder o item de navegação.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] RLS e isolamento entre usuários provados; lista da 0020 intacta.
- [ ] Checklist manual mobile executado; nenhum dado pessoal em log.
- [ ] `API.md` atualizado; plano com evidências.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Ponto de entrada da tela para o barbeiro (sugestão: tela de notificações da 0020) | navegação | Não | Bruno Lucildo |
