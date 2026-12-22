# Plano — Unidades: cadastro, unidade padrão e profissional por unidade

- **Status:** rascunho
- **Slug:** 0043-unidades-cadastro
- **Spec:** `.specs/0043-unidades-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 5 — Evolução (`.plans/fase-5-evolucao-breakdown.md`)
- **Branch sugerida:** feat/0043-unidades-cadastro (a partir da `main` atualizada após a Fase 4; Fase 5 inicia a sequência)
- **Depende de (planos):** `0002-barbearias-isolamento`, `0005-identidade-vinculos-papeis`, `0007-profissionais-cadastro` (e, para o mapa, entregue depois das Fases 1 a 4)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Atenção (RULES §8): a migração retroativa (backfill de unidade padrão) e a decisão estrutural exigem ADR e a aprovação do responsável antes de qualquer migration; tratadas como pergunta bloqueante deste plano até o plano ser aprovado

## Contexto
Hoje a barbearia é o tenant e o profissional pertence só à barbearia. A Fase 5 introduz filiais: a unidade é um nível dentro da barbearia (um tenant, várias filiais), sem alterar o isolamento por barbearia (ADR 0004 inalterado). O administrador vê e gere todas as unidades; barbeiros ficam em uma unidade. Esta spec é habilitadora: cria a entidade, a unidade padrão, o vínculo do profissional, a unidade ativa na web e o contrato técnico da coluna de unidade usado por 0044 a 0054. Estado atual: nada implementado.

## Objetivo
Barbearias (existentes e novas) têm ao menos uma unidade ativa e uma unidade padrão; o administrador cria, edita, ativa e desativa unidades, transfere profissionais, escolhe a unidade ativa na web; a API aceita a unidade como parâmetro explícito validado; migração retroativa reversível sem alterar agendamentos.

## Não-objetivos
- Escolha de unidade no agendamento, disponibilidade e agendas por unidade (0044).
- Caixa, despesas e estoque por unidade (0045, 0047, 0048); relatórios comparativos (0053).
- Administrador restrito a uma unidade; clientes, serviços e planos por unidade (decidido: da barbearia).
- Troca da unidade padrão; transferência de estoque entre unidades (backlog).

## Usuários e permissões
- Administrador: cria, edita, ativa, desativa, transfere profissionais, escolhe unidade ativa; vê todas as unidades.
- Barbeiro: enxerga só a própria unidade (403 ao pedir outra, R7); consulta o catálogo de unidades ativas.
- Cliente e qualquer vínculo ativo: consultam o catálogo de unidades ativas (nome, endereço, contato); não alteram (R11, 403).
- Isolamento: `tenant_id` e RLS em `unidade` (ADR 0004); a unidade nunca substitui o tenant.

## Fluxos e estados
- Feliz: criar unidade → transferir profissionais → escolher a unidade ativa → listas filtradas; seletor só com duas ou mais unidades (R10).
- Erro: nome duplicado (409), última unidade ativa (409), unidade padrão (409), transferência bloqueada por agendamento futuro (409 com orientação), desativação com profissional ativo ou agendamento futuro (409), sem permissão (403).
- Concorrência: verificação e transferência/desativação na mesma transação com bloqueio do profissional ou da unidade; agendamento simultâneo impede (409) ou antecede.
- Retry: ativar e desativar idempotentes; transferência atômica.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria, edita, ativa e desativa unidades com nome (único na barbearia), endereço e contato | Must | Given nome já usado, When salva, Then recebe 409 |
| R2 | Toda barbearia tem pelo menos uma unidade ativa; a última ativa não pode ser desativada | Must | Given uma só unidade ativa, When tenta desativar, Then recebe 409 |
| R3 | A migração cria uma unidade padrão em cada barbearia existente e associa todos os profissionais a ela, sem alterar agendamentos | Must | Given dados antigos, When migra, Then todos os profissionais têm unidade e a agenda segue igual |
| R4 | Cada profissional pertence a exatamente uma unidade; o administrador o transfere para outra unidade ativa. A transferência é bloqueada enquanto o profissional tiver agendamentos futuros (Agendado, Confirmado ou Em atendimento), com a orientação de cancelá-los ou trocar o profissional antes (premissa). A transferência guarda o histórico (unidade anterior e data) e não altera a unidade de agendamentos passados | Must | Given agendamento futuro, When transfere, Then recebe 409 com a orientação; Given transferência concluída, When consulta um agendamento passado, Then ele continua na unidade anterior |
| R5 | Desativar uma unidade exige que ela não tenha profissionais ativos nem agendamentos futuros, nem caixa aberto, estoque com saldo ou despesas a pagar (409 com a orientação: fechar o caixa, zerar o estoque por saída ou ajuste, quitar ou cancelar as despesas); a unidade padrão não pode ser desativada (premissa). As verificações de caixa, estoque e despesas são acrescentadas pelas 0045, 0047 e 0048, que vêm depois; até lá vale só a verificação de profissionais e agendamentos | Must | Given profissional ativo, When desativa a unidade, Then recebe 409; Given a unidade padrão, When tenta desativar, Then recebe 409; Given (com as 0045, 0047 e 0048 entregues) caixa aberto, estoque com saldo ou despesa a pagar na unidade, When desativa, Then recebe 409 com a orientação correspondente (critérios nas 0045 R11, 0047 R10 e 0048 R12) |
| R6 | O administrador escolhe a unidade ativa na web (ou "todas") e a escolha persiste na sessão do navegador e filtra as listas que têm unidade (a API não guarda a unidade ativa: a web a envia em cada consulta, conforme R7) | Must | Given a unidade B ativa, When abre a lista de profissionais, Then vê só os dela |
| R7 | A API aceita a unidade como parâmetro explícito, validada contra a barbearia e o papel; barbeiro só enxerga a própria | Must | Given um barbeiro, When pede outra unidade, Then recebe 403 |
| R8 | A criação de barbearia pela CLI cria a unidade padrão; as unidades herdam o fuso da barbearia | Must | Given a CLI, When cria a barbearia, Then ela já tem uma unidade |
| R9 | Alterações geram auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given duas barbearias, When cada uma lista, Then não vê as unidades da outra |
| R10 | Tela de unidades na web com listagem, formulário e seletor de unidade ativa, com estados vazio, carregando e erro | Should | Given uma só unidade, When abre o seletor, Then o seletor não aparece (sem ruído para barbearia simples) |
| R11 | Qualquer vínculo ativo consulta o catálogo de unidades ativas (nome, endereço e contato); só o administrador altera. O catálogo não é filtrado pela unidade do barbeiro (o filtro de R7 vale para dados da unidade) | Must | Given um cliente, When consulta as unidades, Then vê só as ativas e, When tenta criar ou editar, Then recebe 403 |

## Contratos de dados
- Tabela `unidade` (tenant_id, id, nome único por tenant, endereço, contato, ativa, padrao, fuso herdado da barbearia, timestamps); índice único parcial para uma unidade padrão por tenant; RLS por `tenant_id`.
- `profissional.unidade_id` (NOT NULL após backfill) com chave estrangeira composta (tenant_id, unidade_id) para impedir unidade de outro tenant; `profissional_unidade_historico` (unidade anterior, data) sem apagar nada; agendamentos passados mantêm sua unidade (0044 R11).
- Contrato de API: parâmetro explícito de consulta `unidade_id` (premissa; o nome definitivo segue a convenção de campos JSON, ainda `A DEFINIR` em `DEVELOPMENT.md` §2), validado contra a barbearia e o papel; a API não guarda a unidade ativa, a web a persiste na sessão do navegador (R6).
- Catálogo `GET /v1/unidades` (ativas) para todo vínculo; mutações só administrador. Auditoria sem dados pessoais; endereço e contato da unidade não são dados pessoais de titulares.

## Integrações
- Nenhuma integração externa. CLI de criação de barbearia (0002) passa a criar a unidade padrão (R8).
- Migration: SQL escrito à mão para RLS (ADR 0004); Drizzle (ADR 0007); migration em passos expand → backfill → contract, com `down` real.
- Falha da migração: transação única por passo, validação de contagens antes e depois; abortar sem estado parcial.

## Decisões e premissas
- Decisão (spec, 2026-12-22): unidade é nível dentro da barbearia; administrador vê todas; barbeiro em uma unidade.
- ADR a escrever (`NNNN`, sequencial livre): "Unidade como nível dentro do tenant" (ADR 0004 inalterado; coluna `unidade_id` com FK composta; parâmetro explícito de unidade na API; unidade do agendamento guardada, não derivada); `aceito` só com aprovação do responsável.
- Premissa (spec): clientes, serviços, planos, assinaturas, cobranças e comissões são da barbearia; unidade padrão não desativável e sem troca nesta fase; transferência com agendamento futuro bloqueada.
- Premissa de arquitetura: `ARCHITECTURE.md` §5.1 fixa 9 módulos e nenhum é de unidades. Propomos `unidades` como submódulo dentro de `profissionais` (reversível, a confirmar no ADR); registrar em `ARCHITECTURE.md` na mesma mudança.
- Premissa: R5 só verifica profissionais e agendamentos até 0045, 0047 e 0048 acrescentarem caixa, despesas e estoque (cada uma implementa e testa sua verificação).
- Migração retroativa reversível: criar unidade padrão por barbearia e associar todos os profissionais, sem alterar agendamentos; testada em cópia com dados semeados; `down` remove coluna e tabela e confere contagens.

## Abordagem
1. Escrever o ADR (proposto) e obter a aprovação do plano antes da migration.
2. Criar migration `expand`: tabela `unidade` com RLS, índices e coluna `unidade_id` anulável em `profissional`; testar `up` e `down` em cópia semeada.
3. Backfill: uma unidade padrão por barbearia existente, associar profissionais e fixar NOT NULL; teste de que a agenda segue igual (R3).
4. Caso de uso e endpoints CRUD de unidade com regras R1, R2, R5 (parcial) e catálogo R11; CLI da 0002 cria a padrão (R8).
5. Transferência de profissional com histórico e bloqueio por agendamentos futuros (R4), transação com bloqueio.
6. Autorização e parâmetro `unidade_id` validado por barbearia e papel (R7); auditoria (R9).
7. Telas web: lista, formulário e seletor de unidade ativa (R6, R10).

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: ADR (proposto) + migration expand/backfill/contract da tabela `unidade` e `profissional.unidade_id` com unidade padrão, `down` testado, e consulta do catálogo de unidades ativas | R3, R8, R9 (RLS), R11 (leitura) | Integração (PostgreSQL real): migração em dados semeados mantém a agenda; `down` restaura; RLS entre duas barbearias; catálogo só ativas e 403 em escrita por cliente | pendente |
| 2 | CRUD de unidade: criar, editar, ativar e desativar com nome único, última ativa e unidade padrão protegidas | R1, R2, R5 (profissionais e agendamentos), R9 | Unitário: regras de nome e última ativa; integração: 409 de nome, 409 de última ativa e de unidade padrão, desativação com profissional ou agendamento futuro; auditoria | pendente |
| 3 | Transferência de profissional entre unidades com histórico e bloqueio por agendamento futuro, atômica | R4 | Integração: 409 com orientação, histórico gravado, agendamento passado mantém a unidade; concorrência com agendamento simultâneo | pendente |
| 4 | Parâmetro explícito de unidade validado por barbearia e papel; barbeiro só a própria | R7, R11 | Integração: barbeiro pede outra unidade → 403; unidade de outra barbearia → 404/403; cliente consulta só ativas | pendente |
| 5 | Web: tela de unidades e seletor de unidade ativa persistido na sessão filtrando a lista de profissionais | R6, R10 | E2E Playwright: criar unidade, transferir profissional, escolher a ativa e ver a lista filtrada; seletor oculto com uma só unidade; estados vazio, carregando e erro | pendente |
| 6 | Fechamento: CLI, documentação e contratos para as specs seguintes | R8, R9 | Integração: CLI cria barbearia com unidade padrão e fuso herdado; atualizar `ROADMAP.md`, `BUSINESS.md`, `DATA.md`, `ARCHITECTURE.md` | pendente |

## Arquivos previstos
- `apps/api/src/modules/profissionais/{domain,application,infrastructure,presentation}/` — unidade (submódulo proposto), casos de uso, repositório, controller
- `apps/api/src/database/migrations/` (caminho `A DEFINIR` na 0001) — migrations com SQL de RLS manual e `down`
- `apps/api/src/modules/identidade-acesso/` — verificação de papel/unidade no contrato público
- `apps/api` (CLI da 0002) — criação da unidade padrão
- `apps/web/` — telas de unidades e seletor
- `packages/` (cliente gerado) e OpenAPI; `.adrs/NNNN-unidade-como-nivel-no-tenant.md`
- `.docs/ROADMAP.md`, `BUSINESS.md`, `DATA.md`, `ARCHITECTURE.md`, `API.md` — decisão registrada
- `.plans/0043-unidades-cadastro-plan.md`

## Testes
- Unitário: regras de nome único, última unidade ativa, unidade padrão e elegibilidade de transferência.
- Integração: migração up/down com dados semeados, RLS entre barbearias, FK composta impede unidade de outro tenant, concorrência da transferência e da desativação, papéis (administrador, barbeiro, cliente); PostgreSQL real em contêiner.
- E2E: Playwright (web e API): ciclo de unidades, transferência e seletor; gate 3 de `QA.md`.
- Manual: migrar uma cópia de dados semeados, conferir a agenda antes e depois; revisar o seletor com uma e com duas unidades; temas claro e escuro.

## Riscos e rollback
- Risco: migração em dados reais → expand/backfill/contract, testada em cópia semeada, contagens conferidas, `down` testado.
- Risco: decisão estrutural tocando muitas tabelas → ADR e contrato da coluna definidos aqui, aplicados por spec.
- Risco: submódulo não previsto em `ARCHITECTURE.md` → registrado e validado pelo Advisor.
- Risco: seletor confuso em barbearia simples → oculto com uma só unidade.
- Rollback: `down` da migration (remove FK, coluna `unidade_id`, histórico e `unidade`) enquanto nenhuma tabela posterior depender; após 0044 em diante, reverter na ordem inversa; sem perda de agendamentos.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] ADR escrito e aceito pelo responsável; ADR 0004 inalterado
- [ ] Migração testada em cópia semeada, `up` e `down`; agenda inalterada
- [ ] Docs (`ROADMAP`, `BUSINESS`, `DATA`, `ARCHITECTURE`, `API`) atualizados na mesma mudança
- [ ] Nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Aprovar a migração retroativa com backfill (unidade padrão por barbearia) e o ADR antes de criar a migration (RULES §8: mudança de modelo com backfill) | modelo de dados | Sim, para a fatia 1 | Bruno Lucildo |
| Submódulo `unidades` dentro de `profissionais` (ARCHITECTURE §5.1 tem só 9 módulos) | estrutura | Não (validar no ADR) | Bruno Lucildo |
| Nome do parâmetro de unidade e idioma dos campos JSON (`DEVELOPMENT.md` §2 `A DEFINIR`) | contrato | Não (premissa `unidade_id`) | Bruno Lucildo |
