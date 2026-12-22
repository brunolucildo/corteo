# Plano — Cadastro de planos

- **Status:** rascunho
- **Slug:** planos-cadastro
- **Spec:** `.specs/0021-planos-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0021-planos-cadastro
- **Depende de (planos):** Fase 1: `0005-identidade-vinculos-papeis`, `0006-servicos-cadastro`; Fase 2 concluída (por execução sequencial)
- **Bloqueios herdados da spec:** nenhum (a pergunta bloqueante da Fase 3 é da 0022). Bloqueios do plano: ver "Perguntas abertas".

## Contexto
O plano é o produto vendido pela barbearia (mensalidade com utilizações). Esta spec cria o **catálogo**; assinatura (0023) e utilização (0024) o consomem. É o primeiro código do módulo `assinaturas`. Período de cobrança só mensal; benefícios em texto, sem cálculo de desconto.

## Objetivo
O administrador cria, edita e (in)disponibiliza planos na web; qualquer vínculo ativo lista os disponíveis e vê o detalhe pela API, com isolamento por barbearia.

## Não-objetivos
Contratar/alterar/suspender/cancelar assinatura (0023), cobrança (0022), saldo e expiração de créditos (0024), desconto calculado, outros períodos, telas do cliente (0031).

## Usuários e permissões
Administrador: CRUD e disponibilidade. Cliente e barbeiro: só leitura dos disponíveis (administrador também vê os indisponíveis). Escrita por não administrador = 403. RLS por `tenant_id`; auditoria sem PII.

## Fluxos e estados
- Feliz: criar → incluir serviços e regras → marcar disponível → aparece na lista de disponíveis.
- Vazio: estado vazio com "Novo plano". Carregando: esqueleto; salvar bloqueado no envio. Erro: 422 (valor, serviço inativo, serviço repetido), 409 (nome), 403, rede.
- Parcial: plano e itens na mesma transação. Cancelamento: fechar formulário descarta, com aviso se houver mudanças.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O administrador cria e edita plano com nome (único entre os planos disponíveis da barbearia), descrição, valor mensal inteiro em centavos maior que zero, benefícios e regras de utilização em texto | Must | Given valor zero, When salva, Then recebe 422; Given nome já usado por plano disponível, Then 409; Given plano indisponível cujo nome já é de um disponível, When o torna disponível, Then recebe 409 |
| R2 | O plano inclui um ou mais serviços ativos; cada um com quantidade de utilizações por ciclo (inteiro maior que zero) ou ilimitado | Must | Given um serviço desativado, When tenta incluir, Then recebe 422; Given quantidade 4, Then salva; Given o mesmo serviço duas vezes no plano, Then recebe 422 |
| R3 | O plano pode ter limite de agendamentos por ciclo (opcional, inteiro maior que zero) | Must | Given limite 8, When consulta o plano, Then o limite aparece; Given em branco, Then sem limite |
| R4 | O plano define a regra de créditos: expiram no fim do ciclo ou acumulam para o ciclo seguinte | Must | Given "acumulam", When consulta, Then a regra aparece e fica disponível para a 0024 |
| R5 | O administrador ativa ou desativa a disponibilidade para contratação; plano indisponível não é oferecido a novas contratações mas mantém as assinaturas existentes | Must | Given plano indisponível, When o cliente lista planos, Then ele não aparece |
| R6 | Editar um plano não altera assinaturas existentes (condições copiadas na contratação, 0023) | Must | Given uma assinatura e o plano editado depois, When consulta a assinatura, Then mostra as condições contratadas |
| R7 | Plano que já teve alguma assinatura (inclusive cancelada) não pode ser excluído; só desativado | Must | Given plano com assinatura, When tenta excluir, Then recebe 409 |
| R8 | Qualquer vínculo ativo lista os planos disponíveis e consulta o detalhe; somente administrador cria, edita ou altera disponibilidade | Must | Given um cliente, When tenta editar, Then recebe 403; Given um cliente, When lista, Then vê só os disponíveis; Given o administrador, When lista, Then vê também os indisponíveis |
| R9 | Criações e alterações geram auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given duas barbearias, When cada uma lista, Then não vê os planos da outra |
| R10 | Tela de planos na web com listagem, filtro por disponibilidade, formulário e estados vazio, carregando e erro | Should | Given nenhum plano, When abre a lista, Then vê o estado vazio com a ação "Novo plano" |

## Contratos de dados
- `plano`: `id`, `tenant_id`, `nome`, `descricao`, `valor_mensal_centavos` (int > 0), `beneficios_texto`, `regras_texto`, `limite_agendamentos_ciclo` (nulo = sem limite), `regra_creditos` (`expiram` | `acumulam`), `disponivel` (bool), timestamps. Unicidade parcial de nome entre `disponivel = true` por tenant (índice único parcial, SQL à mão na migration).
- `plano_servico`: `plano_id`, `servico_id`, `quantidade_ciclo` (nulo = ilimitado), único `(plano_id, servico_id)`.
- Sem PII. Retenção: não se apaga plano com assinatura (R7); histórico preservado (`BUSINESS.md` 6.3).
- R6 só é verificável de ponta a ponta na 0023 (cópia na contratação); aqui o contrato de leitura expõe todas as condições necessárias à cópia.

## Integrações
Nenhuma externa. Contrato público do módulo `assinaturas` para leitura de plano (consumido por 0023, 0024, 0031). Dependência interna de `servicos` via contrato público (serviço ativo?).

## Decisões e premissas
- Decisão (spec): mensal apenas; benefícios texto; editar plano vale só para novas contratações.
- Premissa: créditos acumulados sem teto (0024). Premissa: plano mantém serviço desativado depois de incluído e a tela sinaliza "serviço desativado" (sugestão da spec §11). Impacto: 0024 trata serviço inativo.
- Premissa: nome único comparado sem diferenciar maiúsculas/minúsculas e sem espaços nas pontas. Impacto: validação R1.
- Premissa: remoção física só de plano sem assinatura (endpoint `DELETE`); caso contrário 409. Impacto: R7.
- Premissa: rotas `/v1/planos` (GET lista, GET detalhe, POST, PATCH, PATCH disponibilidade, DELETE).

## Abordagem
1. Criar o módulo `assinaturas` com as quatro camadas e o esqueleto de DI.
2. Domínio `Plano` e `PlanoServico` com validações (TDD).
3. Migration Drizzle de `plano`/`plano_servico` com RLS e índice único parcial.
4. Casos de uso (um por fluxo): criar, editar, listar, detalhar, alterar disponibilidade, excluir; auditoria.
5. Controller `/v1/planos`, DTOs e OpenAPI; regenerar cliente tipado.
6. Telas web (lista, filtro, formulário, estados).
7. Atualizar `API.md` e `DATA.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: módulo `assinaturas` + tabela `plano` com RLS; administrador cria plano (nome, valor) e lista; cliente lista só os disponíveis | R1, R5, R8, R9 | Unitário: validações de valor e nome; integração (Postgres real): criar, 422 valor zero, 403 do cliente, RLS entre tenants; E2E API Playwright: criar e listar | pendente |
| 2 | Serviços incluídos, limite de agendamentos e regra de créditos | R2, R3, R4 | Unitário: serviço duplicado, quantidade inválida; integração: serviço desativado = 422, leitura expõe regra e limite | pendente |
| 3 | Unicidade de nome entre disponíveis, disponibilidade e exclusão restrita | R1, R5, R7 | Integração: 409 de nome (criar e tornar disponível), plano indisponível sai da lista do cliente, exclusão com assinatura = 409 (assinatura criada por fixture direta no banco até a 0023) | pendente |
| 4 | Edição e auditoria sem PII; contrato de leitura para a cópia de condições | R6, R9 | Integração: auditoria presente e sem PII em criar/editar/disponibilidade; teste de contrato do DTO com todas as condições; R6 completo é verificado na 0023 | pendente |
| 5 | Telas web: lista, filtro, formulário, estados | R10 | E2E Playwright web: criar plano com dois serviços e regra de acúmulo, editar, indisponibilizar, estado vazio, barbeiro/cliente sem acesso | pendente |

## Arquivos previstos
- `apps/api/src/modules/assinaturas/domain/plano.ts` — entidade e regras.
- `apps/api/src/modules/assinaturas/application/*.ts` — casos de uso de plano.
- `apps/api/src/modules/assinaturas/infrastructure/` — repositório Drizzle, migration SQL (índice único parcial, RLS).
- `apps/api/src/modules/assinaturas/presentation/planos.controller.ts`.
- `apps/web` — telas de planos; `.docs/API.md`, `.docs/DATA.md`.

## Testes
- Unitário (domínio): valor, nome, itens, regra de créditos.
- Integração: RLS, permissões, unicidade parcial, auditoria.
- E2E: Playwright (API e web).
- Manual: criar plano, torná-lo indisponível e conferir que o cliente não o vê.

## Riscos e rollback
- Risco: modelar mal créditos prejudica a 0024. Mitigação: dados explícitos (`regra_creditos`, `quantidade_ciclo`) e teste de leitura.
- Risco: índice único parcial esquecido no Drizzle. Mitigação: SQL manual revisado e teste de integração.
- Rollback: migration reversa (drop de `plano_servico` e `plano`); sem dados de outros módulos ainda.

## Critério de pronto
- [ ] R1 a R10 verificados (R10 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); isolamento entre tenants provado.
- [ ] `API.md` e `DATA.md` atualizados; OpenAPI e cliente tipado regenerados.
- [ ] ADRs: nenhum estrutural previsto (módulo já descrito em `ARCHITECTURE.md`); registrar se o índice único parcial gerar convenção de migration.
- [ ] Sem PII em logs; PR sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar (RULES §8) | Bruno Lucildo |
| Serviço desativado depois de incluído no plano | tela e 0024 | Não | Bruno Lucildo |
| Créditos acumulados sem teto | 0024 | Não | Bruno Lucildo |
| Idioma dos campos JSON e colunas (A DEFINIR em `DEVELOPMENT.md`); aqui, português sem acento | contratos | Não | Bruno Lucildo |
