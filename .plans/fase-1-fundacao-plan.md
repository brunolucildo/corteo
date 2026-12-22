# Plano de fase — Fase 1: Fundação

- **Status:** rascunho
- **Fase:** 1 de 5 (MVP = Fases 1 a 3, com app básico)
- **Mapa:** `.plans/fase-1-fundacao-breakdown.md`
- **Data:** 2026-12-22

## 1. Objetivo e resultado observável

Deixar pronta a base das Fases 2 e 3: monorepo com gates de QA funcionando, multi-tenancy com RLS, autenticação própria, vínculos e papéis, e os cadastros de serviços, profissionais (com jornada e bloqueios) e clientes, mais um esqueleto de app mobile com login.

**Resultado observável ao fechar a fase:**
- `pnpm` (comandos reais, nascidos na 0001) sobe API, web e banco com Docker Compose; o CI roda lint, tipos, build e E2E.
- Uma barbearia criada por CLI tem administrador, que entra na web, cadastra serviços, profissionais (com horários) e clientes.
- Uma barbearia não enxerga dados de outra (teste de isolamento verde).
- O app mobile faz cadastro, login e entrada na barbearia por código.

## 2. Pré-requisitos

- Documentação (`.docs/`, `.adrs/` 0001–0015) e specs 0001–0054 mescladas na `main`.
- Plano da 0001 validado pelo Advisor e com status `pronto para implementar` (ver `INICIAR-NOVA-SESSAO.md`).
- Specs 0001–0010 refinadas e promovidas de `rascunho` para `pronta` (`refine-spec`).
- Nenhuma fase anterior. Nenhuma conta externa necessária (e-mail da 0004 usa adaptador de desenvolvimento; Resend só se a spec exigir, condições a conferir).

## 3. Ordem de execução

Iteração contínua "sequência do mapa": um PR por spec, em branches encadeadas, nunca merge automático.

| Ordem | Spec | Plano individual | Depende de | Tamanho | Status do plano |
| --- | --- | --- | --- | --- | --- |
| 1 | 0001 `plataforma-esqueleto` | `0001-plataforma-esqueleto-plan.md` | — | G | a gerar |
| 2 | 0002 `barbearias-isolamento` | `0002-barbearias-isolamento-plan.md` | 0001 | M | a gerar |
| 3 | 0003 `identidade-login` | `0003-identidade-login-plan.md` | 0002 | G | a gerar |
| 4 | 0004 `identidade-recuperacao-senha` | `0004-identidade-recuperacao-senha-plan.md` | 0003 | M | a gerar |
| 5 | 0005 `identidade-vinculos-papeis` | `0005-identidade-vinculos-papeis-plan.md` | 0002, 0003 | G | a gerar |
| 6 | 0006 `servicos-cadastro` | `0006-servicos-cadastro-plan.md` | 0005 | M | a gerar |
| 7 | 0007 `profissionais-cadastro` | `0007-profissionais-cadastro-plan.md` | 0005, 0006 | M | a gerar |
| 8 | 0008 `profissionais-horarios` | `0008-profissionais-horarios-plan.md` | 0007 | M | a gerar |
| 9 | 0009 `clientes-cadastro` | `0009-clientes-cadastro-plan.md` | 0005 | M | a gerar |
| 10 | 0010 `app-esqueleto-login` | `0010-app-esqueleto-login-plan.md` | 0001, 0003, 0005 | M | a gerar |

"Status do plano" é atualizado pelo responsável conforme cada plano individual é escrito e validado (`rascunho` → `pronto para implementar` → `em implementação` → `concluído`).

### Marcos (pontos de verificação)

| Marco | Após | Verificação |
| --- | --- | --- |
| M1.1 — esqueleto ambulante | 0001 | CI verde com lint, tipos, build e E2E; comandos registrados em `QA.md` e `DEVELOPMENT.md` |
| M1.2 — isolamento provado | 0002 | teste mostra que a barbearia A não lê dados da B (RLS) |
| M1.3 — login ponta a ponta | 0003 (e 0004) | cadastro, login, refresh e logout na API e na web; recuperação de senha |
| M1.4 — acesso por papel | 0005 | administrador, barbeiro e cliente com permissões distintas; auditoria de acesso |
| M1.5 — cadastros completos | 0009 | serviços, profissionais com horários e clientes cadastrados por papel |
| M1.6 — app com login | 0010 | app entra na barbearia por código (Android/iOS ou emulador) |

## 4. Gates da fase

De `.docs/QA.md` §3 (comandos **A DEFINIR até a 0001**; não invente):

1. Lint e formatação (Husky com lint-staged) — antes de cada commit.
2. Lint, tipos e build (CI) — antes de mesclar.
3. E2E com Playwright (web e API) — antes de mesclar.

Fora do gate de merge, mas executados nesta fase: unitários, integração (PostgreSQL real em contêiner) e verificação de dependências entre camadas. Checklist manual de `QA.md` §5 (web, app, API) a cada spec com interface. Mobile: só teste de componente (exceção em `RULES.md` §2).

## 5. Decisões e ADRs a registrar

| Decisão | Onde nasce | Observação |
| --- | --- | --- |
| Ferramentas: gerador do cliente OpenAPI, verificação de dependências, executor de testes, lint, CI | 0001 (R11) | ADR por ferramenta, após confirmação do responsável |
| Versões de Node, pnpm, Docker e pré-requisitos | 0001 | registrar em `QA.md` §2 |
| Desenho do pipeline de CI e variáveis de ambiente (`INFRASTRUCTURE.md` §4 e §5) | 0001 | |
| Argon2id (custo), política de senha, prazos, armazenamento na web, limite de tentativas | 0003 | ADR com parâmetros confirmados |
| Cabeçalho `X-Barbearia`, papéis de banco e RLS por transação | 0002 e 0005 | conforme ADR 0004 e 0005 |
| Auditoria de acesso (padrão da fase) | 0005 | reutilizada nas Fases 2 a 5 |

Mudança de decisão de ADR existente exige confirmação explícita do responsável.

## 6. Perguntas bloqueantes abertas

Nenhuma bloqueante na Fase 1 (mapa §7, após o quiz). Pendências **não bloqueantes**, para decidir no plano da spec indicada:

| Pergunta | Spec | Quando resolver |
| --- | --- | --- |
| Arredondamento do dinheiro | Fase 3 | antes da 0030 |
| Finalidade, base legal e retenção de telefone, CPF e nascimento | 0009 | campos ficam opcionais; resolver antes de dado real |
| Texto e versão dos termos (provisório, versionado) | 0003 | versão final na 0042 |
| Condições do plano gratuito do GitHub Actions | 0001 | conferir antes de depender do CI |
| Verificação de dependências e executor de testes | 0001 | no plano, com ADR |

Se uma nova pergunta bloqueante surgir: parar tudo e perguntar (`RULES.md` §8).

## 7. Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| 0001 grande demais (monorepo, API, web, CI) | fatias verticais pequenas; "esqueleto ambulante" antes de qualquer regra |
| RLS mal configurada vaza dados entre barbearias | teste de isolamento na 0002 e em toda spec com tabela nova; papel de banco sem `BYPASSRLS` |
| Gates sem comando (A DEFINIR) travam o fluxo | 0001 cria e registra todos os comandos antes de qualquer outra spec |
| Gate de merge não inclui unitários/integração (risco aceito) | rodar a suíte manualmente na fase; reavaliar com CI existente |
| Segurança de autenticação | seguir `SECURITY.md`; ADR com parâmetros; Advisor revisa 0003 e 0005 |
| CI gratuito limitado | conferir condições; E2E enxutos |
| PRs encadeados difíceis de revisar | PR pequeno, citando a dependência |

## 8. Critério de saída

- [ ] Specs 0001–0010 com PR aberto e mesclado pelo responsável; planos individuais em `concluído`.
- [ ] CI verde na `main` com os 3 gates de merge.
- [ ] Teste de isolamento entre barbearias verde.
- [ ] Login, recuperação de senha, vínculos e papéis funcionando na web e na API; app faz login e entra por código.
- [ ] Cadastros de serviço, profissional (com horários) e cliente funcionando por papel.
- [ ] Checklist manual de `QA.md` §5 executado para web, app e API, com evidência.
- [ ] Nenhum segredo, dado pessoal real ou atribuição de IA no repositório.

**Atualizar em `.docs/` ao fechar:** `QA.md` (comandos, pré-requisitos, baseline; criar `QUALITY.md` se houver medição), `DEVELOPMENT.md` (comandos e subida do ambiente), `INFRASTRUCTURE.md` (pipeline de CI, variáveis), `AGENTS.md` §3 (comandos) e §1 (estado), `DATA.md`, `API.md`, `SECURITY.md` (o que mudou), `ROADMAP.md` (Fase 1 concluída) e `.plans/README.md`.
