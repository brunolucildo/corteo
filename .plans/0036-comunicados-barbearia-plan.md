# Plano — Comunicados e apresentação da barbearia

- **Status:** rascunho
- **Slug:** comunicados-barbearia
- **Spec:** `.specs/0036-comunicados-barbearia.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência
- **Branch sugerida:** feat/0036-comunicados-barbearia
- **Depende de (planos):** `.plans/0002-barbearias-isolamento-plan.md`, `.plans/0020-notificacoes-basicas-plan.md`, `.plans/0032-notificacoes-preferencias-plan.md`, `.plans/0033-push-envio-plan.md` (e `.plans/0010-app-esqueleto-login-plan.md`)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante própria. Herda a da 0033 (Expo/FCM/APNs): a entrega por **push** (fatia 7) fica `bloqueada` até a 0033 estar liberada; a notificação dentro do app (0020) não depende dela.

## Contexto
O contexto pede, no início do app do cliente, apresentação da barbearia, destaques e comunicados e, para o barbeiro, avisos administrativos. O responsável decidiu o formato: texto com título, público e período, sem imagens; apresentação com nome, descrição, endereço, horário e contato. Nada implementado.

## Objetivo
O administrador edita a apresentação e gerencia comunicados na web; o app mostra a apresentação e os comunicados vigentes ao público certo; o público é notificado uma só vez por destinatário na data de início da exibição.

## Não-objetivos
Imagens/capa/editor rico/HTML; segmentação por cliente ou plano; e-mail/SMS; lista geral de notificações e push em si (0020/0033); mapa e rotas; página pública da barbearia.

## Usuários e permissões
Administrador cria, edita, publica, arquiva; cliente e barbeiro (qualquer vínculo ativo) **leem** o que lhes cabe (público clientes/barbeiros/todos). Cliente criando comunicado → 403. RLS por `tenant_id`; auditoria dos cadastros administrativos.

## Fluxos e estados
- Comunicado: Rascunho → Publicado → Arquivado (arquivar é reversível voltando a rascunho); "vigente" = Publicado dentro do período; sem fim = vigente até arquivar.
- Feliz: escreve → pré-visualiza → publica → notificação na data de início (na hora, se já chegou) → aparece no início até o fim do período.
- Vazio: estados vazios na web e no app (início mostra só a apresentação). Carregando: esqueletos; publicar bloqueado no envio.
- Erro: 422 (fim < início; título/texto acima do limite), 403, rede.
- Parcial: publicação e evento gravados na mesma transação; consumo por job; início futuro → job programado que reconfirma "ainda Publicado".
- Retry: publicar duas vezes é idempotente; job repetido não duplica notificação; republicar após arquivar notifica de novo.

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador edita a apresentação da barbearia: nome, descrição, endereço, horário de funcionamento (texto) e contato (telefone) | Must | Given dados válidos, When salva, Then o app mostra a apresentação atualizada |
| R2 | O administrador cria, edita, publica e arquiva comunicados com título, texto, público (clientes, barbeiros ou todos), início e fim de exibição | Must | Given fim anterior ao início, When salva, Then recebe 422; Given título ou texto acima do limite da premissa da seção 11, When salva, Then recebe 422 |
| R3 | O comunicado só aparece no app dentro do período, para o público escolhido, e deixa de aparecer ao ser arquivado | Must | Given comunicado de barbeiros, When o cliente abre o início, Then não o vê |
| R4 | O início do cliente mostra a apresentação da barbearia e os comunicados vigentes (destaques) em ordem do mais recente | Must | Given dois vigentes, When abre, Then vê os dois, o mais novo primeiro |
| R5 | O barbeiro vê os comunicados vigentes para barbeiros ou todos em uma seção de avisos | Must | Given um comunicado para barbeiros, When o barbeiro abre os avisos, Then o vê |
| R6 | O sistema notifica o público (lista dentro do app e push conforme a preferência "Comunicados"), uma vez por destinatário com vínculo ativo no momento da notificação, na **data de início da exibição**, desde que o comunicado ainda esteja Publicado: se o início já chegou ao publicar, a notificação sai na publicação; se o início é futuro, um job notifica quando a data chega; arquivado antes disso, não notifica; republicar após arquivar notifica de novo | Must | Given a publicação com início agora, When processa duas vezes, Then há uma só notificação por destinatário; Given a publicação com início daqui a 3 dias, When publica, Then ninguém é notificado; When chega a data de início e o comunicado segue Publicado, Then o público é notificado uma só vez, mesmo que o job rode duas vezes; Given o comunicado arquivado antes do início, When chega a data, Then não há notificação; Given um comunicado arquivado e publicado de novo, When processa, Then o público é notificado outra vez |
| R7 | O título e o texto do comunicado são puros, com limite de tamanho (valores na seção 11), e são exibidos sem interpretar marcação (sem HTML) | Must | Given texto com HTML, When exibe, Then aparece literal |
| R8 | Somente administradores criam e alteram; qualquer vínculo ativo lê o que lhe cabe; dados isolados por barbearia com RLS; alterações geram auditoria | Must | Given um cliente, When tenta criar comunicado, Then recebe 403 |
| R9 | A web tem telas de apresentação e de comunicados (lista, filtro por vigência, formulário, pré-visualização) com estados vazio, carregando e erro | Should | Given nenhum comunicado, When abre a lista, Then vê o estado vazio com a ação "Novo comunicado" |
| R10 | O app mostra estados vazio, carregando e erro; sem comunicados, o início mostra só a apresentação | Should | Given nenhum comunicado vigente, When abre o início, Then vê só a apresentação |

## Contratos de dados
- Apresentação: ampliar o cadastro da barbearia (0002) com `descricao`, `endereco`, `horario_funcionamento` (texto livre), `contato_telefone`; o **nome** é o nome da barbearia (campo único, premissa). `comunicado` (tenant_id, titulo ≤ 80, texto ≤ 1000, publico clientes|barbeiros|todos, inicio, fim nulo, estado, publicado_em, versao_publicacao, autor_id, timestamps). Controle de notificação por (comunicado, versao_publicacao, destinatário), garantindo **uma notificação por destinatário por publicação**.
- Texto puro, exibido sem interpretar marcação (HTML literal). Datas em UTC, vigência avaliada no fuso da barbearia. PII: telefone de contato da **barbearia** (dado comercial, não do titular); comunicado não contém dado pessoal de cliente. Retenção: comunicados não são apagados (arquivo).

## Integrações
Interna: evento "comunicado publicado" na tabela de eventos transacional (mesma transação da publicação), consumido por job pg-boss (ADR 0008) que cria as notificações da 0020 para vínculos **ativos** do público no momento do envio; job agendado por `inicio` para comunicados futuros, que confirma o estado Publicado antes de enviar; consumidor idempotente. Push: gerado pela 0033 a partir da notificação, categoria "Comunicados" (0032). Falha do job é repetida e nunca desfaz a publicação.

## Decisões e premissas
- Decisões (spec): formato do comunicado; notificar na data de início se ainda Publicado; republicar após arquivar notifica de novo.
- Premissas (spec): título ≤ 80 e texto ≤ 1000; horário de funcionamento é texto livre; sem fim = vigente até arquivar; quem entra depois vê o comunicado vigente mas não recebe notificação.
- Premissa conservadora (default da spec): se o `inicio` for alterado antes de a notificação sair, ela é **reprogramada**; depois de enviada, editar não notifica de novo. Impacto: R6; reversível.
- Premissa: o "nome" da apresentação é o nome da barbearia da 0002 (campo único editável pelo administrador); se a 0002 o criou imutável, ajustar lá (desvio registrado). Impacto: modelo.
- Premissa: tipo de notificação "comunicado" é adicionado ao mapa tipo → categoria "Comunicados" da 0032 (a 0033 não cria tipos novos; esta spec cria o tipo).
- Premissa: módulo dono — `notificacoes` (comunicados e job) e apresentação no cadastro da barbearia (núcleo da 0002). Se o núcleo não tiver módulo, usar `identidade-acesso` para a apresentação; reversível.
- ADRs a escrever: nenhum (decisões cobertas pelo ADR de eventos da 0020 e por este plano).
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Migration: colunas da apresentação e tabela `comunicado` (+ controle de notificação), com RLS.
2. Domínio do comunicado (estados, validações, vigência no fuso) com TDD.
3. Casos de uso: editar apresentação, criar/editar/publicar/arquivar/republicar, listar vigentes por papel; endpoints `/v1/barbearia/apresentacao` e `/v1/comunicados` com auditoria.
4. Evento de publicação + job de notificação (imediata e programada por `inicio`), ligado à 0020.
5. Telas da web (apresentação; lista com filtro de vigência; formulário; pré-visualização; confirmação antes de publicar).
6. App: início do cliente (apresentação + destaques) e seção de avisos do barbeiro.
7. Ligar a categoria "Comunicados" ao push da 0033 (quando liberada); atualizar `API.md` e `DATA.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: apresentação da barbearia (migration, PUT/GET, auditoria, tela web mínima) | R1, R8 | Integração: dados válidos salvam e a leitura os devolve; cliente → 403; dois tenants isolados; auditoria. E2E Playwright: administrador edita e a API devolve o novo valor | pendente |
| 2 | Comunicado: CRUD, estados e validações | R2, R7, R8 | Unitário: fim < início → erro, limites 80/1000, transições Rascunho/Publicado/Arquivado. Integração: 422 nos limites; publicar duas vezes idempotente; 403 de cliente; HTML guardado literal | pendente |
| 3 | Leitura por público e vigência (API do app) | R3, R4, R5 | Integração: comunicado de barbeiros não chega ao cliente; fora do período ou arquivado some; dois vigentes mais recente primeiro; barbeiro vê "barbeiros" e "todos"; sem fim fica vigente | pendente |
| 4 | Notificação dentro do app: na publicação, na data de início e na republicação | R6 | Integração (relógio injetável): início agora e job duas vezes → 1 notificação por destinatário; início futuro → nada na publicação e uma só na data; arquivado antes → nenhuma; republicar após arquivar → notifica de novo; só vínculos ativos; reprogramação ao mudar o início | pendente |
| 5 | Telas web de comunicados | R9, R2 | E2E Playwright (web e API): criar, pré-visualizar, publicar, vigência e público; filtro por vigência; vazio com "Novo comunicado"; erro | pendente |
| 6 | App: início do cliente e avisos do barbeiro | R4, R5, R10, R7 | Componente: dois vigentes, mais novo primeiro; sem comunicados mostra só a apresentação; HTML aparece literal; vazio/carregando/erro. Manual: checklist mobile `QA.md` §5 | pendente |
| 7 | Push da categoria "Comunicados" | R6 (canal push) | Integração com adaptador falso da 0033: preferência ligada gera push, desligada não, notificação sempre na lista; manual: push real depois da 0033 | **bloqueada** (0033 e a pergunta de Expo/FCM/APNs) |

## Arquivos previstos
- `apps/api/src/modules/notificacoes/{domain,application,infrastructure,presentation}/comunicado/*` — domínio, casos de uso, job, controller `/v1/comunicados`.
- `apps/api/src/modules/identidade-acesso/**` (ou módulo do núcleo da 0002) — apresentação e `/v1/barbearia/apresentacao`.
- `apps/api/drizzle/*` — migration com RLS.
- `apps/web/**` — telas; `apps/web/e2e/comunicados.spec.ts`; `apps/mobile/**` — início e avisos.
- `.docs/API.md`, `.docs/DATA.md`.

## Testes
- Unitário: validações, estados, vigência no fuso.
- Integração (PostgreSQL real, relógio injetável): público, vigência, notificação única, RLS.
- E2E: Playwright (web e API); app só componente.
- Manual: checklists Web e mobile de `QA.md` §5.

## Riscos e rollback
- Risco: comunicado ao público errado. Mitigação: pré-visualização e confirmação antes de publicar.
- Risco: notificação duplicada por job repetido. Mitigação: controle por (comunicado, versão, destinatário).
- Risco: spec com web e app. Mitigação: fatias separadas; dividir o app se necessário.
- Como reverter: migration reversível (colunas e tabela novas, sem backfill); desligar o job; revert do PR. Notificações já criadas permanecem na lista (retenção de 90 dias da 0020).

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] Notificação única por destinatário provada; HTML nunca interpretado; RLS provada.
- [ ] Fatia 7 concluída ou registrada como pendente por causa da 0033, sem bloquear as demais.
- [ ] `API.md` e `DATA.md` atualizados; plano com evidências.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Condições de Expo/FCM/APNs (0033): push de comunicado só após a resposta | fatia 7 | Sim para a fatia 7 (herdada) | Bruno Lucildo |
| Edição de comunicado Publicado: reprogramar a notificação (adotado o default da spec) | R6 | Não | Bruno Lucildo |
| Nome da apresentação: campo único da barbearia (0002) | modelo | Não | Bruno Lucildo |
