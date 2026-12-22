# Plano — Cadastro de serviços e categorias

- **Status:** rascunho
- **Slug:** servicos-cadastro
- **Spec:** `.specs/0006-servicos-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0006-servicos-cadastro
- **Depende de (planos):** 0005-identidade-vinculos-papeis-plan
- **Bloqueios herdados da spec:** nenhum bloqueante; granularidade mínima de horário (Fase 2) fica em aberto, não bloqueante.

## Contexto
Primeira spec de negócio: o módulo `servicos` é a referência de estrutura para os demais (`ARCHITECTURE.md` §5.3). O serviço é item vendável com preço fixo; duração e tempo adicional definem o tempo ocupado na agenda (Fase 2).

## Objetivo
Administrador mantém categorias e serviços na web; qualquer vínculo ativo consulta os serviços ativos; a convenção de paginação, filtros e ordenação nasce aqui e é documentada em `API.md`.

## Não-objetivos
Profissionais por serviço (0007); percentual de comissão por serviço e serviços em planos (Fase 3); congelamento de preço no agendamento (Fase 2); fotos; exclusão física.

## Usuários e permissões
Administrador: cria, edita, ativa, desativa. Cliente e barbeiro (vínculo ativo): só consultam ativos. Sem vínculo: 403. Tudo com `X-Barbearia`, `tenant_id` e RLS.

## Fluxos e estados
- Feliz: criar categoria → criar serviço → listar → editar → desativar.
- Vazio: "Nenhum serviço cadastrado" com ação; "Crie uma categoria primeiro". Carregando: esqueleto e botões bloqueados.
- Erro: validação por campo, nome duplicado, categoria com serviços ativos, falha de rede com repetir. Cancelamento: descarta alterações com aviso.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O administrador cria e edita serviços com nome, descrição, categoria, preço em centavos de real, duração em minutos e tempo adicional em minutos | Must | Given dados válidos, When salva, Then o serviço aparece na listagem; Given preço negativo ou duração menor ou igual a zero, Then é recusado |
| R2 | O nome do serviço é único por barbearia entre os serviços ativos | Must | Given um nome já usado entre ativos, When salva, Then é recusado |
| R3 | O administrador cria, edita, ativa e desativa categorias; um serviço pertence a uma categoria | Must | Given uma categoria com serviços ativos, When tenta desativá-la, Then a desativação é recusada com mensagem indicando que há serviços ativos (decidido) |
| R4 | Serviços e categorias não são excluídos; apenas desativados, preservando o histórico | Must | Given um serviço, When desativa, Then deixa de aparecer na consulta de ativos e continua legível por identificador |
| R5 | A listagem tem busca por nome e filtros por categoria e estado, com paginação por página e tamanho (padrão 20, máximo 100), convenção que esta spec documenta em `API.md` | Must | Given 30 serviços, When filtra por categoria e busca, Then recebe o recorte paginado |
| R6 | Qualquer vínculo ativo consulta os serviços ativos; só o administrador altera | Must | Given um cliente, When chama a consulta, Then recebe os ativos; When tenta criar, Then 403 |
| R7 | Os dados de cada barbearia são isolados por `tenant_id` e RLS | Must | Given serviços em A e B, When A lista, Then não vê os de B (teste de isolamento do módulo) |
| R8 | Telas web de listagem, criação e edição, com estados vazio, carregando e erro | Should | Given nenhuma categoria, When abre o cadastro de serviço, Then é orientado a criar uma categoria |
| R9 | A consulta de um serviço devolve preço, duração e tempo adicional vigentes e a data da última alteração, para a Fase 2 copiá-los ao agendamento | Must | Given um serviço com preço alterado, When consulta por identificador, Then recebe o preço atual e a data da alteração |

## Contratos de dados
- `categoria_servico`: `id`, `tenant_id`, `nome`, `ativa`, timestamps. Nome único por barbearia entre ativas (índice parcial) — premissa, a spec só exige unicidade para serviço.
- `servico`: `id`, `tenant_id`, `categoria_id` (obrigatória), `nome`, `descricao`, `preco_centavos` (inteiro ≥ 0), `duracao_minutos` (> 0), `tempo_adicional_minutos` (≥ 0), `ativo`, `criado_em`, `atualizado_em` (UTC; é a "data da última alteração", R9). Índice único parcial `(tenant_id, lower(nome)) where ativo`.
- Sem PII. Histórico: nenhuma exclusão; o valor anterior não é guardado (a Fase 2 copia ao agendar). Retenção: indefinida.
- Convenção de lista (em `API.md`): `?pagina=1&tamanho=20` (máx. 100), resposta `{ itens, pagina, tamanho, total }`, ordenação `?ordenar=campo` e `-campo` com campos permitidos por rota, padrão por nome. Nomes finais são premissa; as 0007 e 0009 reutilizam.

## Integrações
Nenhuma externa. Contrato público do módulo (consulta de serviço ativo por id e listagem de ativos) para a 0007 e a Fase 2, sem expor camadas internas.

## Decisões e premissas
- Decisão (2026-12-22): dinheiro em inteiro de centavos BRL; duração e tempo adicional em minutos inteiros; nome único só entre ativos; categoria obrigatória; desativar categoria com serviços ativos é recusado; paginação página/tamanho (20/100); filtros e ordenação definidos aqui.
- Premissa: R9 (valores vigentes + data) como reescrito no refine (confirmar com o responsável se basta, spec marca "confirmar").
- Premissa: ordenação padrão por nome ascendente; `total` exato (volumes pequenos). Reversível.
- ADR a escrever: dinheiro em centavos e convenção de lista (paginação/filtro/ordenação) — a spec §9 exige registro do dinheiro. Atualizar `API.md` §3 e `DATA.md` §5 (arredondamento segue A DEFINIR, Fase 3).

## Abordagem
1. Migrations de `categoria_servico` e `servico` com o recurso de RLS da 0002 e índices parciais.
2. Domínio com TDD: validações de preço, duração, nome e estado; regra de categoria com serviços ativos.
3. Repositórios (interface em `domain`, implementação Drizzle em `infrastructure`) executando via `ExecutorTransacional`.
4. Casos de uso (um por fluxo) e controllers `/v1/servicos` e `/v1/categorias-servico` com guarda de papel (administrador altera; vínculo ativo consulta).
5. Convenção de paginação reutilizável (DTO/utilitário em `compartilhado/`), documentada em `API.md`.
6. Telas web com cliente gerado.
7. Testes de integração (incluindo isolamento) e E2E.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: criar categoria e serviço (domínio, persistência, endpoint, RLS) e listar ativos como cliente | R1, R3 (criar), R6, R7 | Unitário: validações; integração: criar e listar; isolamento A×B; E2E API: admin cria, cliente lista, cliente cria → 403 | pendente |
| 2 | Edição, unicidade de nome entre ativos e valores vigentes + data de alteração | R1, R2, R9 | Unitário/integração: nome duplicado entre ativos recusado e permitido com inativo; `atualizado_em` muda ao editar preço | pendente |
| 3 | Ativar/desativar sem exclusão; categoria com serviços ativos recusa desativação | R3, R4 | Integração: desativado some dos ativos e é legível por id; recusa com mensagem; nenhuma rota `DELETE` | pendente |
| 4 | Listagem com busca, filtros, ordenação e paginação (convenção em `API.md`) | R5 | Integração: 30 serviços, filtro por categoria + busca; limites (tamanho 101 → 400/limitado conforme convenção) | pendente |
| 5 | Telas web de categorias e serviços | R8 | E2E Playwright web: criar, editar, desativar, filtrar; vazio orienta criar categoria; aviso de alterações não salvas | pendente |
| 6 | Documentação e ADR | R5, R7 | Revisão de `API.md`; teste de isolamento do módulo rodado nos gates | pendente |

## Arquivos previstos
- `apps/api/src/modules/servicos/{domain,application,infrastructure,presentation}/` — módulo de referência
- `apps/api/src/compartilhado/paginacao/` — convenção de lista; `apps/api/drizzle/*` — migrations
- `apps/web/app/(admin)/servicos/` e `.../categorias/`; `packages/cliente-api` regenerado
- `apps/api/test/servicos/*`, `e2e/servicos.*`; `.docs/API.md`, `.docs/DATA.md`, `.adrs/*`

## Testes
- Unitário: preço/duração/nome, regra de categoria.
- Integração: persistência, unicidade, RLS/isolamento, paginação.
- E2E (Playwright, API e web): criar, editar, desativar, filtrar; 403 de cliente.
- Manual: tema claro/escuro, teclado, formulário com preço em reais exibido a partir de centavos.

## Riscos e rollback
- Risco: decisão de dinheiro vale para todo o financeiro → ADR. Risco: estrutura vira referência → seguir §5.3 à risca e revisar com o Advisor.
- Risco: conversão reais↔centavos na UI com ponto flutuante → função única de parse/format testada.
- Reverter: migrations com `down`; módulo isolado, sem dependentes ainda (0007 vem depois).

## Critério de pronto
- [ ] Critérios de aceite R1–R9 e os 5 da spec verificados com evidência.
- [ ] Gates 1–3 de `QA.md` passando; teste de isolamento do módulo na suíte.
- [ ] `API.md` (paginação, filtros, ordenação) e `DATA.md` atualizados.
- [ ] ADR de dinheiro/convenção escrito (proposto; aceito pelo responsável).
- [ ] Sem PII em logs; nenhuma exclusão física.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Sim até a 0001 concluir | Bruno Lucildo |
| Granularidade mínima de horário (duração em múltiplos de 5/15 min) | agenda (Fase 2) | Não (minutos inteiros sem granularidade) | Bruno Lucildo |
| Confirmar R9 (valores vigentes + data de alteração) | contrato com a Fase 2 | Não | Bruno Lucildo |
| Unicidade de nome de categoria entre ativas | cadastro | Não (premissa) | Bruno Lucildo |
