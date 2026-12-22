# DEVELOPMENT — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo (projeto novo: nada implementado)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> Não há comandos, scripts ou arquivos de configuração ainda. Esta seção será preenchida quando o esqueleto do projeto existir. Nenhum comando abaixo foi executado.

## 1. Princípios

- Regras de negócio independentes das interfaces web e mobile (contexto inicial §6).
- Clean Architecture, SOLID e DDD no backend (ARCHITECTURE seção 5).
- O código executável vence a documentação; atualize `.docs/` na mesma mudança.

## 2. Idioma

| Escopo | Idioma | Origem |
| --- | --- | --- |
| Documentos | pt-BR | G1 |
| Descrição de commit | pt-BR (type e scope em inglês) | R7A3 |
| Identificadores de código (módulos, variáveis, rotas) | **português, sem acento** | R7A3 |
| Vocabulário técnico (controller, repository, use case, domain, application...) | inglês | sugestão aprovada, R7B |
| Interface | pt-BR | R4c |

> ⚠ A DEFINIR: idioma de nomes de tabelas e colunas do banco, e de campos dos contratos JSON — impacto: migrations e OpenAPI — dono: Bruno Lucildo

## 3. Arquitetura de código

- Backend: `apps/api/src/modules/<modulo>/{domain,application,infrastructure,presentation}`.
- Regras de dependência e de mapeamento: `ARCHITECTURE.md` seções 5.2 e 5.3.
- Um módulo só acessa outro pelo **contrato público**; efeitos colaterais por **eventos de domínio**.
- Toda tabela de negócio tem `tenant_id`; nenhuma consulta pode ignorar o contexto de tenant (ADR 0004).

## 4. Convenções por tecnologia

Somente o que foi aprovado:

- **TypeScript** em todo o monorepo.
- **Commits:** Conventional Commits; escopos aprovados: `identidade-acesso`, `clientes`, `profissionais`, `servicos`, `agendamentos`, `assinaturas`, `pagamentos`, `financeiro`, `notificacoes`, `web`, `mobile`, `api`, `docs`, `infra`.
- **Hooks:** Husky com lint-staged; gate de commit = lint e formatação.

> ⚠ A DEFINIR: regras de lint e formatação, estilo de nomes de arquivos, estrutura de pastas de `web` e `mobile` — impacto: consistência — dono: Bruno Lucildo

## 5. Erros, logs e observabilidade no código

- Logs estruturados com id de correlação; nunca logar senhas, tokens, dados pessoais ou payload completo de webhooks do gateway (`OBSERVABILITY.md`).
- Formato de erro da API: **A DEFINIR** (`API.md`).

## 6. Dados

- Migrations com **Drizzle**. A restrição de exclusão da agenda e as políticas de RLS exigem SQL escrito à mão na migration (ADR 0009 e ADR 0004).
- Detalhes em `DATA.md`.

> ⚠ A DEFINIR: como e quando as migrations são aplicadas (local, demonstração) — impacto: operação — dono: Bruno Lucildo

## 7. Acessibilidade e responsividade

- **WCAG AA** como alvo; tema escuro na web e no mobile; interface responsiva (R6, `DESIGN.md`).

## 8. Testes (resumo; detalhe em `TESTING.md`)

- TDD nas regras de domínio; integração com PostgreSQL real em contêiner; poucos E2E com Playwright; mobile só com testes de componente por ora.

## 9. Dependências

Não adicione dependência sem justificar o problema, a alternativa e o custo (`RULES.md`, seção 7). Condições e limites de serviços gratuitos devem ser conferidos no provedor, não assumidos.

## 10. Definição de pronto

*Origem: modelo — aprovado no G4.*

- [ ] Critérios de aceite da spec verificados.
- [ ] Gates obrigatórios de `QA.md` passando.
- [ ] Documentos atualizados na mesma mudança.
- [ ] ADR criado, quando a decisão for estrutural.
- [ ] Nenhum A DEFINIR bloqueante aberto.

## 11. Anti-padrões proibidos

Cada item deriva de uma decisão aprovada:

- Regra de negócio em controller (ARCHITECTURE 5.3).
- Importar camada interna de outro módulo (ADR 0003).
- Consulta ou escrita sem contexto de tenant (ADR 0004).
- Resolver conflito de agenda só no código da aplicação, sem a restrição do banco (ADR 0009).
- Processar a mesma notificação do gateway duas vezes (regra de negócio, `BUSINESS.md` 6.4).
- Logar dado pessoal, segredo ou payload completo de webhook.
- Dado real de pessoas em teste, exemplo ou log (`RULES.md`).
- Atribuição de IA em commits e PRs.

## 12. API e idioma

Convenções em `API.md`.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Idiomas (código em português sem acento, commits em pt-BR) | decidido | R7A3, 2026-12-22 | nomes e escopos | — |
| Vocabulário técnico em inglês | sugestão aprovada | R7B, 2026-12-22 | nomes | — |
| Husky + lint-staged; gate de commit = lint e formatação | decidido | R5A e R7A3, 2026-12-22 | fluxo de commit | — |
| WCAG AA e tema escuro | decidido | R6, 2026-12-22 | UI | — |
| Idioma de tabelas, colunas e JSON | A DEFINIR | R7A3 | modelo de dados | Bruno Lucildo |
| Regras de lint e estilo de arquivos | A DEFINIR | R5A | consistência | Bruno Lucildo |
| Aplicação das migrations | A DEFINIR | R3 | operação | Bruno Lucildo |
