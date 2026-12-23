# Plano — Cadastro de profissionais

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** profissionais-cadastro
- **Spec:** `.specs/0007-profissionais-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0007-profissionais-cadastro
- **Depende de (planos):** 0005-identidade-vinculos-papeis-plan, 0006-servicos-cadastro-plan
- **Bloqueios herdados da spec:** nenhum bloqueante; dados do profissional além do nome (telefone, e-mail de contato) ficam fora (LGPD, não bloqueante).

## Contexto
O profissional é a entidade que recebe agendamentos; a conta é a identidade de acesso (ADR 0005). Pode existir sem conta e ser associado depois, criando o vínculo de barbeiro pelo serviço interno da 0005, com auditoria.

## Objetivo
Administrador cria/edita/ativa/desativa profissionais, associa conta existente (por e-mail), define serviços executados e lista com busca e filtros; barbeiro associado entra com papel de barbeiro.

## Não-objetivos
Jornada, intervalos, folgas (0008); percentual de comissão (Fase 3); agenda individual (Fase 2); convite por e-mail; foto; criação de serviços/categorias (0006); criar contas.

## Usuários e permissões
Administrador gerencia; cliente e barbeiro com vínculo ativo só consultam profissionais ativos. `X-Barbearia`, `tenant_id` e RLS. A busca de conta por e-mail é restrita ao administrador, com resposta mínima e limite de tentativas (mecanismo da 0003).

## Fluxos e estados
- Feliz: criar profissional → associar conta → marcar serviços → ativar.
- Vazio: "Nenhum profissional"; "Nenhum serviço disponível". Carregando: esqueleto e botões bloqueados.
- Erro: conta inexistente (orienta a se cadastrar), conta já associada, serviço inativo, falha de rede. Parcial: associação e vínculo na mesma transação. Remover a associação desativa o vínculo de barbeiro sem apagar o profissional.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O administrador cria e edita profissionais com nome de exibição e estado | Must | Given dados válidos, When salva, Then o profissional é listado; Given nome vazio, Then é recusado |
| R2 | O administrador associa uma conta existente (pelo e-mail) ao profissional, criando o vínculo de barbeiro | Must | Given e-mail de conta existente, When associa, Then o vínculo de barbeiro é criado e auditado; Given e-mail inexistente, Then recebe mensagem orientando a pessoa a se cadastrar antes |
| R3 | Uma conta se associa a no máximo um profissional por barbearia, e um profissional a no máximo uma conta | Must | Given conta já associada, When tenta associar a outro, Then é recusado |
| R4 | O administrador define os serviços que o profissional executa, escolhendo entre os serviços ativos | Must | Given um profissional, When marca três serviços, Then a consulta mostra esses três; Given serviço desativado, Then não pode ser adicionado |
| R5 | O administrador ativa e desativa profissionais; desativar não apaga histórico nem serviços associados | Must | Given um profissional desativado, When consulta ativos, Then ele não aparece e o registro permanece legível |
| R6 | A listagem tem busca por nome e filtros por estado e por serviço, com paginação (convenção da 0006) | Must | Given 20 profissionais, When filtra por serviço, Then recebe o recorte correto |
| R7 | Qualquer vínculo ativo consulta profissionais ativos; só o administrador altera | Must | Given um cliente, When tenta criar, Then 403; When consulta, Then vê os ativos |
| R8 | Dados isolados por barbearia com RLS | Must | Given profissionais em A e B, When A lista, Then não vê os de B |
| R9 | Telas web de listagem, criação, edição, associação de conta e de serviços, com estados vazio, carregando e erro | Should | Given nenhum serviço ativo, When abre a associação de serviços, Then é orientado a cadastrar serviços |
| R10 | Associação e remoção de conta e mudanças de estado são auditadas | Must | Given a associação, When ocorre, Then existe registro de auditoria |

## Contratos de dados
- `profissional`: `id`, `tenant_id`, `nome_exibicao`, `ativo`, `conta_id` (nullable, FK à conta global), timestamps. Únicos parciais: `(tenant_id, conta_id) where conta_id is not null` (R3: conta em no máximo um profissional por barbearia; profissional com no máximo uma conta é garantido pela coluna única). _(Substituído: `conta_id` é FK composta para o `vinculo` da barbearia, não para a conta global; ver Modelo.)_
- `profissional_servico`: `tenant_id`, `profissional_id`, `servico_id` (PK composta), `criado_em`. A regra "só serviço ativo" é validada na aplicação (consulta ao contrato público de `servicos`); desativar serviço depois não remove a linha (histórico).
- PII: `nome_exibicao` e a ligação à conta; e-mail só é lido da conta para localizar, **não é copiado** nem devolvido na resposta além de "associada" (e, se necessário, o próprio e-mail já digitado pelo administrador). Não logar o e-mail. Retenção: indefinida; tratamento LGPD fica para a spec de exclusão (backlog).
- Contrato público de `profissionais` (consulta de profissionais ativos e de serviços executados) para a 0008 e a Fase 2. _(Substituído: não foi criado; `index.ts` exporta só o módulo.)_

## Integrações
Contratos internos: `servicos` (serviços ativos) e `identidade-acesso` (localizar conta por e-mail, `CriarVinculoBarbeiro`, desativar vínculo, auditoria). Associação e vínculo na mesma transação; se o vínculo falhar, nada persiste. Busca de conta sob limite da 0003 e resposta neutra quanto ao que não for necessário. _(Substituído: `CriarVinculoBarbeiro` deu lugar a `LocalizarContaPorEmail`, `GarantirVinculoBarbeiro` e `DesativarVinculoBarbeiro`; ADR 0029.)_

## Decisões e premissas
- Decisão (2026-12-22): profissional pode existir sem conta; desativar o profissional não desativa o vínculo (acesso gerido na 0005); remover a associação desativa o vínculo de barbeiro.
- Premissa: remover a associação também é auditada (R10) e idempotente; reassociar reativa o vínculo existente em vez de criar outro (vínculo único por conta e barbearia, R1 da 0005). Reversível.
- Premissa: a conta só pode ser associada se ainda não tiver vínculo de **administrador** na barbearia (evitar rebaixar administrador por engano); caso contrário, recusar. Impacto: evita perda do último administrador; confirmar com o responsável (não bloqueante). _(Substituído: também conta de cliente é recusada; P1.)_
- Premissa: lista de serviços executados pode ficar vazia; profissional sem serviços não é agendável (efeito na Fase 2).
- Sem ADR novo previsto (padrões herdados); registrar no ADR da 0005 se o contrato de vínculo mudar. _(Substituído: ADR 0029 `proposto` criado, com notas nos ADRs 0025 e 0026.)_

## Abordagem
1. Migrations de `profissional` e `profissional_servico` com RLS e índices únicos parciais.
2. Domínio com TDD: nome, estado, unicidade de associação, regra de serviços ativos.
3. Repositórios e casos de uso (criar, editar, ativar/desativar, associar/remover conta, definir serviços, listar/consultar), consumindo os contratos públicos de `servicos` e `identidade-acesso`.
4. Controllers `/v1/profissionais` (+ sub-rotas de conta e serviços) com a guarda de papel e a convenção de paginação da 0006.
5. Telas web (listagem, formulário, associação de conta, seleção de serviços).
6. Testes de integração (isolamento, papéis, transação da associação) e E2E.

## Reconciliação com o Advisor (2026-12-23)
Sem pendência bloqueante. **Prevalece** sobre as demais seções.

### Premissas não confirmadas (citar no PR)
- P1 conta ao associar: sem vínculo cria barbeiro; barbeiro ativo só associa; barbeiro inativo reativa e audita; cliente (qualquer estado) ou administrador: 409 orientando a mudar o papel em Acessos.
- P2 remover só desativa vínculo ainda `barbeiro` e ativo. P3 outra conta já associada: 409; mesma conta: 200 sem mudança, sem reativar.
- P4 busca por e-mail: 10 tentativas/15 min por conta do ator, bloqueio 15 min; sucesso também conta e nunca zera. P5 nomes repetidos ok, 1 a 120. P6 nasce ativo, `ativo` opcional no POST.
- P7 não administrador: 404 para inativo por id, 403 para `estado` != ativos, não recebe `contaAssociada` nem serviços inativos. P8 serviço inativo já marcado pode ficar; só os novos precisam ser ativos. P9 resposta só `contaAssociada: boolean`. P10 grupo de auditoria `profissionais`, sem rota de consulta.
- Avisar no PR: remover a associação tira todo o acesso da pessoa à barbearia e o código não reativa.

### Ajustes ao código
- `CriarVinculoBarbeiro` é substituído (sem código morto). Sem contrato público de `profissionais` agora (`index.ts` exporta só o módulo). Sem `PUT` (CORS): POST, PATCH, DELETE; serviços via `servicoIds`.
- Auditoria: estender grupo/alvo/ações e `DetalhesAuditoria` (`contaId`); atualizar ADR 0026. ADR novo 0029 (`proposto`): associação conta-profissional e contratos com `tx`.
- Mover sem mudar comportamento: `servicos/infrastructure/listagem-sql.ts` -> `src/infrastructure/`; `normalizarNome` e `TAMANHO_MAXIMO_NOME` -> `src/shared/texto.ts`.
- Web em `app/(area)/area/profissionais/`; testes ao lado do código; E2E `e2e/{api,web}/profissionais.spec.ts`; reversão em `REVERSAO.md`.

### Modelo (migration 0010, `when` > 1798027360114, sem política extra)
- `profissional(id, tenant_id, nome_exibicao, ativo, conta_id null, criado_em, atualizado_em)`: unique `(tenant_id,id)`; unique parcial `profissional_conta_unique (tenant_id, conta_id) WHERE conta_id IS NOT NULL`; FK composta `(tenant_id, conta_id)` -> `vinculo(tenant_id, conta_id)`; CHECK nome. Grants: REVOKE ALL PUBLIC, isolamento, REVOKE UPDATE, DELETE; `GRANT UPDATE (nome_exibicao, ativo, conta_id, atualizado_em)`.
- `profissional_servico(tenant_id, profissional_id, servico_id, criado_em)`: PK dos três; FKs compostas; índice `(tenant_id, servico_id)`; revogar só UPDATE (DELETE fica).

### Contratos (só via `index.ts`)
- identidade-acesso: `LocalizarContaPorEmail.executar({email, atorContaId})` -> `encontrada{contaId}|nao_encontrada|email_invalido` (limite embutido, lança `LimiteExcedidoError`); `GarantirVinculoBarbeiro.executar(tx,{contaId,barbeariaId,atorContaId})` -> `garantido|papel_incompativel|ja_vinculada|ator_sem_permissao`; `DesativarVinculoBarbeiro.executar(tx,...)` -> `concluido|ator_sem_permissao`.
- servicos: `ServicosDaBarbearia.travarAtivos(tx, barbeariaId, ids)` (FOR SHARE, ordem de id) e `resumir(tx, barbeariaId, ids)`.
- O caso de uso em `profissionais/application` abre `comBarbearia` e passa `tx`; portas em `application/portas.ts`; `application` só `import type` de outro módulo (valor no `.module.ts`); sem JOIN em `servico`/`conta`; nunca chamar `LocalizarContaPorEmail` dentro de `comBarbearia` (segunda conexão).

### Associar e concorrência
Validar; localizar conta (e-mail malformado não consome tentativa); na transação: `FOR NO KEY UPDATE` no profissional (404; mesma conta 200; outra 409); `GarantirVinculoBarbeiro` trava ator e alvo em ordem de id, reconfirma ator administrador ativo, `INSERT ... ON CONFLICT DO NOTHING` (conflito -> `ja_vinculada`); UPDATE e auditoria. `23505` de `profissional_conta_unique` **lança** `ContaJaAssociadaError` para desfazer tudo. Remover: zera `conta_id`, desativa vínculo, audita; `ator_sem_permissao` lança; sem conta: 204 sem auditoria. Serviços: trava profissional, diferença, `travarAtivos` só nos novos, insere/apaga. PATCH sem mudança: 200 sem tocar `atualizado_em` nem auditar.

### Auditoria
Grupo `profissionais`, alvo `profissional`; `profissional.ativado|desativado|conta_associada|conta_removida`; `detalhes {contaId}` nas de conta. Sem PII; e-mail nunca em log, auditoria, erro ou resposta.

### API
`GET /v1/profissionais` (3 papéis; listagem 0028 + `servicoId`; ordenar `nomeExibicao` padrão ou `atualizadoEm`), `GET /{id}` (3), `POST` (admin, 201), `PATCH /{id}` (admin; corpo sem campo 400), `POST /{id}/conta {email}` (admin, 200), `DELETE /{id}/conta` (admin, 204). DTO `id, nomeExibicao, ativo, servicos[{id,nome,ativo}], contaAssociada?, criadoEm, atualizadoEm`. `servicoIds` até 200, sem repetição; não admin filtrando serviço inativo: lista vazia.
Erros: 400 por campo (nome; `servicoIds` inválido/inexistente/alheio/inativo novo, mesma mensagem; `email` inválido ou sem conta: "Não há conta com este e-mail. Peça à pessoa para se cadastrar antes."); 403; 404 único; 409 em `email` (outra conta, conta em outro profissional, papel incompatível, `ja_vinculada`); 429 com `Retry-After`.

### Web
`/area/profissionais`, `/novo`, `/[id]`; menu só admin; reutilizar guarda, carga, paginação, aviso de saída; generalizar filtros com `servicoId` (manter `servicos.spec.ts` verde); serviços em fieldset de checkboxes (ativos paginados até o fim + inativos marcados "(inativo)"); vazio com link para Serviços; conta em seção própria (Associar / Remover com confirmação avisando perda de acesso), limpar e-mail após sucesso, tratar 429.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Mover utilitários; migration 0010; criar, listar ativos, consultar | R1, R7, R8 | Unit.; app 400/401/403/404; integração: catálogo, vazamento, FKs, grants; E2E API | concluída (412 + 24 unit, 265 integração, 117 E2E) |
| 2 | Editar, ativar/desativar com auditoria | R1, R5, R10 | Integração: sem mudança não audita; rollback; vínculo intacto | concluída (412 + 24 unit, 265 integração, 117 E2E) |
| 3 | Contrato de servicos e serviços executados | R4 | Inativo novo 400; marcado inativo se mantém; corrida marcar x desativar | concluída (412 + 24 unit, 265 integração, 117 E2E) |
| 4 | Contratos de identidade e associar conta | R2, R3, R10 | Cada situação de vínculo; corrida da mesma conta; limite 11ª; E2E: barbeiro loga | concluída (424 + 24 unit, 301 integração, 121 E2E) |
| 5 | Remover e reassociar | R3, R10 | Idempotente; papel mudado não é tocado; E2E API | concluída (424 + 24 unit, 301 integração, 121 E2E) |
| 6 | Busca, filtros, ordenação, paginação | R6 | 20 profissionais; `%`/`_`; ordem ICU; 403 | concluída (424 + 24 unit, 301 integração, 121 E2E) |
| 7 | Web | R9 | E2E web e regressão | concluída (424 + 30 unit, 301 integração, 136 E2E) |
| 8 | ADR 0029, documentos, REVERSAO, revisão | todos | Suíte completa | concluída (ADR, documentos, roteiro da 0010 exercitado, suíte completa); revisão no PR pendente |

## Arquivos previstos
- `apps/api/src/modules/profissionais/{domain,application,infrastructure,presentation}/`
- `apps/api/src/modules/servicos/application/` — contrato público consumido (se ainda não exposto na 0006)
- `apps/api/src/modules/identidade-acesso/application/` — contrato público de localizar conta e vínculo de barbeiro
- `apps/api/drizzle/*`; `apps/web/app/(admin)/profissionais/`; `packages/cliente-api` regenerado _(Substituído: a web ficou em `apps/web/app/(area)/area/profissionais/`.)_
- `apps/api/test/profissionais/*`, `e2e/profissionais.*`; `.docs/API.md`, `.docs/DATA.md` _(Substituído: testes ao lado do código em `apps/api/src/modules/profissionais/` e E2E em `e2e/{api,web}/profissionais*.spec.ts`.)_

## Testes
- Unitário: regras de associação, estado, serviços.
- Integração: isolamento, papéis, transação associação+vínculo, auditoria sem PII.
- E2E (Playwright, API e web): fluxo completo e acesso do barbeiro.
- Manual: mensagens de conta inexistente e já associada; teclado e estados nas telas.

## Riscos e rollback
- Risco: consulta por e-mail revela e-mails com conta → só administrador, resposta mínima, limite. Risco: profissional e vínculo inconsistentes → regra única de domínio e teste de integração.
- Risco: dependência circular entre módulos → só por contratos públicos (ADR 0003), verificada por ferramenta de dependências fora do gate.
- Reverter: migrations com `down`; vínculos criados permanecem na 0005 (desativar por CLI/tela se necessário). _(Substituído: não há `down`; roteiro da 0010 em `apps/api/drizzle/REVERSAO.md`.)_

## Critério de pronto
Evidência (2026-12-23): `pnpm test` 424 (`apps/api`) + 29 (`apps/web`), `pnpm test:integration` 300 e `pnpm test:e2e` 136, todos passando. "Integração" abaixo são os arquivos `profissionais*.integration.spec.ts`; "E2E" são `e2e/{api,web}/profissionais*.spec.ts`.

- [x] R1: E2E web "criar com serviço marcado e editar" e "nome vazio aparece junto do campo"; app "POST inválido".
- [x] R2: integração "sem vínculo: cria barbeiro ativo, associa e audita os dois lados" e "e-mail sem conta: 400 com a mensagem orientadora".
- [x] R3: integração "conta já associada a outro profissional", "profissional que já tem outra conta" e a corrida "mesma conta em dois profissionais".
- [x] R4: integração `profissionais-servicos` (inativo novo recusado, marcado se mantém, corridas); E2E web de serviços marcados.
- [x] R5: integração "desativar mantém os serviços executados"; E2E web "inativo some dos ativos e volta ao ativar".
- [x] R6: integração `profissionais-listagem` (20 profissionais, filtros, ordem pt-BR); E2E web de filtros e paginação.
- [x] R7: app (403 para quem não é administrador); E2E API "cliente só vê ativos e sem dados internos".
- [x] R8: integração "vazamento: nenhuma linha de outra barbearia", FKs compostas, RLS e prova de sensibilidade.
- [x] R9: E2E web "sem serviços", "erro de rede na lista", "id inexistente", "só por teclado".
- [x] R10: integração de ativação, associação e remoção com auditoria e rollback.
- [x] Spec, conta associada entra como barbeiro: E2E API "barbeiro associado entra e tem papel barbeiro".
- [x] Spec, desativado sai da consulta de ativos: E2E web de desativação.
- [x] Spec, serviço desativado é recusado: integração `profissionais-servicos` e app.
- [x] Spec, cada barbearia vê só os seus: E2E API "A e B isoladas" e integração de vazamento.
- [x] Spec, E2E cobre criar, associar, marcar serviços e desativar: `e2e/web/profissionais.spec.ts`.
- [x] Gates 1–3 de `QA.md` e isolamento do módulo na suíte: nesta fatia, `lint`, `format:check`, `typecheck`, `build`, `test:e2e`, `deps:verificar` e `verificar:contrato` verdes (o CI ainda não rodou: não há PR).
- [x] `API.md`, `DATA.md` e demais documentos atualizados.
- [x] ADR: o "nenhum previsto" foi substituído pelo ADR 0029 (`proposto`).
- [x] Auditoria e erros sem e-mail: integração "auditoria da barbearia não contém o e-mail" e E2E API "sem ecoar o e-mail". Logs: o logger só registra método, caminho sem query, status, duração e correlação; **não há teste de vazamento em log específico das rotas de profissionais**.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Confirmar P1 a P10 (em especial P1: não promover cliente automaticamente) | permissões | Não (registrar no PR) | Bruno Lucildo |
