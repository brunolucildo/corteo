# Plano — Cadastro de profissionais

- **Status:** rascunho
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
- `profissional`: `id`, `tenant_id`, `nome_exibicao`, `ativo`, `conta_id` (nullable, FK à conta global), timestamps. Únicos parciais: `(tenant_id, conta_id) where conta_id is not null` (R3: conta em no máximo um profissional por barbearia; profissional com no máximo uma conta é garantido pela coluna única).
- `profissional_servico`: `tenant_id`, `profissional_id`, `servico_id` (PK composta), `criado_em`. A regra "só serviço ativo" é validada na aplicação (consulta ao contrato público de `servicos`); desativar serviço depois não remove a linha (histórico).
- PII: `nome_exibicao` e a ligação à conta; e-mail só é lido da conta para localizar, **não é copiado** nem devolvido na resposta além de "associada" (e, se necessário, o próprio e-mail já digitado pelo administrador). Não logar o e-mail. Retenção: indefinida; tratamento LGPD fica para a spec de exclusão (backlog).
- Contrato público de `profissionais` (consulta de profissionais ativos e de serviços executados) para a 0008 e a Fase 2.

## Integrações
Contratos internos: `servicos` (serviços ativos) e `identidade-acesso` (localizar conta por e-mail, `CriarVinculoBarbeiro`, desativar vínculo, auditoria). Associação e vínculo na mesma transação; se o vínculo falhar, nada persiste. Busca de conta sob limite da 0003 e resposta neutra quanto ao que não for necessário.

## Decisões e premissas
- Decisão (2026-12-22): profissional pode existir sem conta; desativar o profissional não desativa o vínculo (acesso gerido na 0005); remover a associação desativa o vínculo de barbeiro.
- Premissa: remover a associação também é auditada (R10) e idempotente; reassociar reativa o vínculo existente em vez de criar outro (vínculo único por conta e barbearia, R1 da 0005). Reversível.
- Premissa: a conta só pode ser associada se ainda não tiver vínculo de **administrador** na barbearia (evitar rebaixar administrador por engano); caso contrário, recusar. Impacto: evita perda do último administrador; confirmar com o responsável (não bloqueante).
- Premissa: lista de serviços executados pode ficar vazia; profissional sem serviços não é agendável (efeito na Fase 2).
- Sem ADR novo previsto (padrões herdados); registrar no ADR da 0005 se o contrato de vínculo mudar.

## Abordagem
1. Migrations de `profissional` e `profissional_servico` com RLS e índices únicos parciais.
2. Domínio com TDD: nome, estado, unicidade de associação, regra de serviços ativos.
3. Repositórios e casos de uso (criar, editar, ativar/desativar, associar/remover conta, definir serviços, listar/consultar), consumindo os contratos públicos de `servicos` e `identidade-acesso`.
4. Controllers `/v1/profissionais` (+ sub-rotas de conta e serviços) com a guarda de papel e a convenção de paginação da 0006.
5. Telas web (listagem, formulário, associação de conta, seleção de serviços).
6. Testes de integração (isolamento, papéis, transação da associação) e E2E.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: criar e listar profissionais (domínio, RLS, endpoint, papéis) | R1, R7, R8 | Unitário: nome vazio; integração: isolamento A×B; E2E API: admin cria, cliente lista ativos, cliente cria → 403 | pendente |
| 2 | Ativar/desativar sem apagar nada | R5 | Integração: desativado fora dos ativos e legível; serviços preservados | pendente |
| 3 | Serviços executados por profissional | R4 | Unitário/integração: três serviços listados; serviço desativado recusado | pendente |
| 4 | Associação de conta por e-mail com vínculo de barbeiro na mesma transação, unicidade e auditoria | R2, R3, R10 | Integração: vínculo criado e auditado; e-mail inexistente → mensagem; conta já associada recusada; rollback se o vínculo falhar; limite de tentativas; E2E API: barbeiro entra com papel de barbeiro | pendente |
| 5 | Remover associação (desativa vínculo) e auditoria de estado | R10 | Integração: vínculo desativado, profissional preservado, auditoria registrada | pendente |
| 6 | Listagem com busca, filtros por estado e serviço, paginação | R6 | Integração: 20 profissionais filtrados por serviço | pendente |
| 7 | Telas web | R9 | E2E Playwright web: criar, associar conta, marcar serviços, desativar; vazio orienta cadastrar serviços | pendente |

## Arquivos previstos
- `apps/api/src/modules/profissionais/{domain,application,infrastructure,presentation}/`
- `apps/api/src/modules/servicos/application/` — contrato público consumido (se ainda não exposto na 0006)
- `apps/api/src/modules/identidade-acesso/application/` — contrato público de localizar conta e vínculo de barbeiro
- `apps/api/drizzle/*`; `apps/web/app/(admin)/profissionais/`; `packages/cliente-api` regenerado
- `apps/api/test/profissionais/*`, `e2e/profissionais.*`; `.docs/API.md`, `.docs/DATA.md`

## Testes
- Unitário: regras de associação, estado, serviços.
- Integração: isolamento, papéis, transação associação+vínculo, auditoria sem PII.
- E2E (Playwright, API e web): fluxo completo e acesso do barbeiro.
- Manual: mensagens de conta inexistente e já associada; teclado e estados nas telas.

## Riscos e rollback
- Risco: consulta por e-mail revela e-mails com conta → só administrador, resposta mínima, limite. Risco: profissional e vínculo inconsistentes → regra única de domínio e teste de integração.
- Risco: dependência circular entre módulos → só por contratos públicos (ADR 0003), verificada por ferramenta de dependências fora do gate.
- Reverter: migrations com `down`; vínculos criados permanecem na 0005 (desativar por CLI/tela se necessário).

## Critério de pronto
- [ ] Critérios de aceite R1–R10 e os 5 da spec verificados com evidência.
- [ ] Gates 1–3 de `QA.md` passando; isolamento do módulo na suíte.
- [ ] `API.md` e `DATA.md` atualizados.
- [ ] ADR: nenhum previsto (registrar nota se algo estrutural surgir).
- [ ] Auditoria e logs sem e-mail ou dados pessoais.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Sim até a 0001 concluir | Bruno Lucildo |
| Recusar associar conta que já é administrador da barbearia (premissa) | segurança de acesso | Não | Bruno Lucildo |
| Dados do profissional além do nome (telefone, e-mail de contato) | LGPD | Não | Bruno Lucildo |
