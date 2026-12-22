# Plano — Configuração de comissão

- **Status:** rascunho
- **Slug:** comissao-configuracao
- **Spec:** `.specs/0029-comissao-configuracao.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0029-comissao-configuracao
- **Depende de (planos):** `.plans/0006-servicos-cadastro-plan.md`, `.plans/0007-profissionais-cadastro-plan.md` (e, por elas, 0002/0005); estrutura do módulo `financeiro` criada pelo plano da 0026, se já concluído
- **Bloqueios herdados da spec:** nenhum.

## Contexto
A regra de comissão (ADR 0013) é preço do serviço × percentual do barbeiro, com exceção por serviço. Esta spec guarda só a **configuração**; o cálculo é da 0030. Nada implementado.

## Objetivo
O administrador define o percentual base de cada barbeiro e exceções por serviço, com histórico; o barbeiro consulta o próprio percentual efetivo por serviço.

## Não-objetivos
Cálculo, rateio e fechamento (0030); evento de conclusão (0019); pagamento ao barbeiro/folha; faixas e bônus; percentual padrão da barbearia; recalcular atendimentos já concluídos.

## Usuários e permissões
Administrador lê e altera tudo; barbeiro lê **só o próprio** percentual efetivo (outro barbeiro → 403); cliente sem acesso. Isolamento por `tenant_id` + RLS; auditoria sem dados pessoais.

## Fluxos e estados
- Feliz: abrir comissões → escolher barbeiro → definir base → adicionar exceção por serviço.
- Vazio: sem profissionais → estado vazio com link ao cadastro. Carregando: esqueleto; botão bloqueado no envio.
- Erro: 422 (percentual fora da faixa; serviço inativo/inexistente), 403.
- Retry: repetir o mesmo valor é idempotente e não gera histórico novo.

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador define o percentual base de cada barbeiro, de 0 a 100, com até duas casas decimais | Must | Given 40,5, When salva, Then guarda 4050; Given 120, Then recebe 422 |
| R2 | O administrador define uma exceção de percentual para um serviço de um barbeiro (mesma faixa e precisão do R1) | Must | Given barbeiro com 40% e exceção de 30% em "Barba", When consulta, Then o percentual efetivo de "Barba" é 30% |
| R3 | O percentual efetivo de um serviço é a exceção, se existir, senão o percentual base | Must | Given serviço sem exceção, When consulta, Then devolve o percentual base |
| R4 | O administrador remove uma exceção, voltando ao percentual base | Must | Given uma exceção, When remove, Then o efetivo volta ao base |
| R5 | Barbeiro sem percentual configurado fica "sem comissão definida" e a tela avisa o administrador | Must | Given barbeiro novo, When abre a configuração, Then vê o aviso |
| R6 | A alteração vale para atendimentos concluídos a partir dela; cada alteração (percentual base, criação, mudança ou remoção de exceção) guarda quem alterou e quando | Must | Given uma alteração, When consulta o histórico, Then mostra o valor anterior, o novo, o autor e o instante |
| R7 | O barbeiro consulta pela API apenas o próprio percentual efetivo por serviço (o app o mostra nas linhas da estimativa da 0030); o administrador consulta todos | Must | Given o barbeiro A, When consulta o B, Then recebe 403 |
| R8 | Somente administradores alteram; alterações geram auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given um barbeiro, When tenta alterar, Then recebe 403 |
| R9 | Tela de comissões na web com lista de barbeiros, percentual base, exceções e estados vazio, carregando e erro | Should | Given nenhum profissional, When abre, Then vê o estado vazio orientando o cadastro |

## Contratos de dados
- `comissao_barbeiro` (tenant_id, profissional_id, percentual_centesimos int 0..10000), `comissao_excecao_servico` (tenant_id, profissional_id, servico_id, percentual_centesimos), `comissao_historico` (tenant_id, alvo, valor_anterior, valor_novo, autor_id, instante). Percentual guardado como inteiro em centésimos de ponto percentual (40,50% = 4050).
- Fonte de verdade da configuração: estas tabelas; a 0030 **copia** o valor na conclusão. Retenção: histórico não é apagado. PII: nenhuma (ids apenas); auditoria sem nomes. Nomes de tabelas/colunas em português sem acento e `snake_case` (DATA.md; idioma dos campos JSON ainda A DEFINIR).
- Contrato público para a 0030: `obterPercentualEfetivo(profissionalId, servicoId)` e `obterPercentualBase(profissionalId)`.

## Integrações
Nenhuma externa. Interna: leitura de profissionais (0007) e serviços (0006) por contrato público.

## Decisões e premissas
- Decisão (spec/ADR 0013): percentual por barbeiro com exceção por serviço.
- Premissa (spec): até duas casas decimais; sem percentual padrão da barbearia (sem configuração = "sem comissão definida"). Impacto: cálculo da 0030.
- Premissa (spec): percentual definido depois não recalcula atendimentos já concluídos. Impacto: regra da 0030.
- Premissa: tipo `Percentual` próprio no domínio (value object) para evitar 4050 × 40,50. Reversível.
- Premissa: o módulo `financeiro` é o dono das tabelas (como diz a spec), embora `DATA.md` §2 liste "percentual de comissão" em `profissionais` e a exceção em `servicos` — inconsistência a corrigir em `DATA.md` na fatia final.
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Escrever a migration Drizzle com as três tabelas, `tenant_id` e RLS (SQL à mão), mais constraint de faixa 0..10000 e unicidade (profissional, serviço).
2. Implementar o value object `Percentual` e o serviço de domínio do percentual efetivo (TDD).
3. Casos de uso: definir base, definir/remover exceção, consultar efetivo, listar histórico; repositórios em `infrastructure`.
4. Controller `/v1/comissoes` com guarda de papel e auditoria.
5. Tela web de comissões (lista de barbeiros, base, exceções, aviso "sem comissão definida").
6. Atualizar `DATA.md` (entidades, arredondamento permanece da 0030) e `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: percentual base do barbeiro (migration + RLS, `Percentual`, PUT/GET, 403 de barbeiro) | R1, R8 | Unitário: 40,5→4050, 120→erro, 100,001→erro. Integração: PUT 200/422, barbeiro altera → 403, dois tenants isolados. E2E API (Playwright) do PUT/GET | pendente |
| 2 | Exceção por serviço e percentual efetivo | R2, R3, R4 | Unitário: efetivo = exceção, senão base; remoção volta ao base. Integração: serviço inativo/inexistente → 422; unicidade | pendente |
| 3 | Histórico e idempotência de alteração | R6 | Integração: cada alteração (base, criar/mudar/remover exceção) grava anterior, novo, autor e instante; repetir o mesmo valor não gera registro; auditoria sem PII | pendente |
| 4 | Consulta do barbeiro (próprio) e contrato público para a 0030 | R7 | Integração: barbeiro A lê o próprio; B → 403; admin lê todos; contrato público devolve efetivo | pendente |
| 5 | Tela web de comissões | R5, R9 | E2E Playwright (web e API): definir base, excepcionar, remover, aviso "sem comissão definida", estado vazio, permissões | pendente |
| 6 | Documentação | R1–R9 | Revisão: `DATA.md` (entidades corrigidas), `API.md`; conferência de que nenhum A DEFINIR bloqueante restou | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/domain/comissao/*` — `Percentual`, percentual efetivo.
- `apps/api/src/modules/financeiro/application/comissao/*` — casos de uso (um por fluxo).
- `apps/api/src/modules/financeiro/infrastructure/comissao/*` — repositórios Drizzle e schema.
- `apps/api/src/modules/financeiro/presentation/comissoes.controller.ts` — `/v1/comissoes`.
- `apps/api/drizzle/*` — migration com RLS.
- `apps/web/**` — tela de comissões; `apps/web/e2e/comissoes.spec.ts`.
- `.docs/DATA.md`, `.docs/API.md`.

## Testes
- Unitário (TDD): `Percentual`, percentual efetivo.
- Integração (PostgreSQL real): RLS, faixa, unicidade, histórico, papéis.
- E2E (Playwright, web e API): definir, excepcionar, remover, permissões.
- Manual: checklist Web de `QA.md` §5.

## Riscos e rollback
- Risco: confusão 4050 × 40,50. Mitigação: value object e testes de conversão.
- Risco: módulo `financeiro` ainda sem estrutura se a 0026 não rodou. Mitigação: criar apenas pastas necessárias e alinhar ao plano da 0026.
- Como reverter: migration reversível (drop das três tabelas, sem dados de terceiros); revert do PR. Se a 0030 já consumir os dados, reverter junto.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] RLS provada com dois tenants; barbeiro não altera nem lê o de outro.
- [ ] `DATA.md` e `API.md` atualizados na mesma mudança.
- [ ] Plano atualizado com evidências.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Dono das tabelas: `financeiro` (spec) ou `profissionais`/`servicos` (DATA.md §2)? | fronteira de módulo | Não (seguir a spec; corrigir DATA.md) | Bruno Lucildo |
