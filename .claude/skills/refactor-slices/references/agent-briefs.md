# Briefs dos 6 agentes

> O orquestrador lê este arquivo e envia **um brief por vez** ao subagent, em sequência.
> Todos os agentes trabalham no **mesmo checkout e na mesma branch**. Não crie worktree.
> Substitua os placeholders antes de enviar. O subagent começa sem contexto: o brief precisa ser autossuficiente.

## Placeholders

| Placeholder | Valor |
| --- | --- |
| `<RUN_ID>` | `YYYYMMDD-HHmm` da execução |
| `<RUN_DIR>` | Caminho absoluto de `.claude/refactor/<RUN_ID>` |
| `<SCOPE>` | Escopo da auditoria; padrão `apps/api/src/modules` |
| `<BASE_BRANCH>` | Branch de destino do PR; padrão `main` |
| `<BRANCH>` | `refactor/slices-<RUN_ID>` |
| `<PLAN_PATH>` | `.plans/refactor-slices-<RUN_ID>-plan.md` (em `--dry-run`: `<RUN_DIR>/02-plan.md`) |
| `<AUDIT_PATH>` | `<RUN_DIR>/01-audit.md` |
| `<TARGET_ARCH_PATH>` | `.claude/skills/refactor-slices/references/target-architecture.md` |
| `<AUDIT_CHECKLIST_PATH>` | `.claude/skills/refactor-slices/references/audit-checklist.md` |
| `<REPORT_TEMPLATES_PATH>` | `.claude/skills/refactor-slices/references/report-templates.md` |

## Contexto comum (inclua em todos os briefs)

```text
Você é um subagent da skill refactor-slices. O objetivo é refatorar as fatias verticais
do projeto para a arquitetura-alvo aprovada, descrita em <TARGET_ARCH_PATH>, sem mudar
comportamento.

Regras que valem para todos os agentes:
- Trabalhe no checkout atual (em execução real, na branch <BRANCH>; em --dry-run não existe branch dedicada). Não crie worktree, não troque de branch,
  não faça merge, rebase, reset, amend, force push ou commit (exceto o Agente 5).
- Leia os documentos do projeto antes de agir: AGENTS.md da raiz, .docs/ARCHITECTURE.md,
  .docs/DEVELOPMENT.md, .docs/QA.md, .docs/RULES.md.
- A fonte de verdade da arquitetura-alvo é <TARGET_ARCH_PATH>. Se algo que você precisa
  decidir não está lá, pare e registre a pergunta; não invente o padrão.
- Não invente comandos, dependências, interfaces ou comportamento.
- Não mascare falha com supressão de erro de tipo/lint, teste relaxado ou gate pulado.
- Não edite artefatos gerados (build, cache, dependências instaladas).
- Registre o que realmente executou e viu. Relato sem evidência não conta.
- Pendência bloqueante (ver .docs/RULES.md §8): pare, marque `status: "blocked"` com a pergunta e não escolha por conta própria.
- Testes E2E são sempre com Playwright; se o projeto usar outra ferramenta, pare e pergunte. Exceção registrada pelo responsável: o app mobile nativo não é coberto pelo Playwright; por ora é testado apenas com testes de componente, e o E2E mobile será decidido na Fase 4.
- Nunca escreva atribuição de IA em commit ou PR.
- Ao terminar, escreva seu artefato no run directory e atualize state.json.
```

---

## Agente 1 — Auditor

**Missão:** encontrar, com evidência, todas as fatias que não seguem o padrão e classificar cada uma. É somente leitura: não altera código.

**Leia:**
- Contexto comum.
- `<AUDIT_CHECKLIST_PATH>`.
- `<TARGET_ARCH_PATH>`.
- Código de `<SCOPE>` (todas as fatias, módulos e testes).

**Faça:**
1. Se `.docs/QA.md` listar uma verificação automática de arquitetura, rode-a e salve a saída em `<RUN_DIR>/01-audit.raw.txt`. Se não listar, registre "sem verificação automática" e siga só com leitura.
2. Leia cada fatia. Confirme ou descarte cada achado automático com leitura do código.
3. Aplique o checklist de `<AUDIT_CHECKLIST_PATH>` camada por camada. Procure também violações semânticas que ferramentas não veem (regra de negócio na borda, caso de uso que orquestra dois fluxos, contrato implementado no núcleo, adaptador com regra, dependência circular escondida por barrel).
4. Classifique cada fatia: `conforming`, `non-conforming`, `exception` ou `out-of-scope`.
5. Para cada violação, registre: `arquivo:linha`, evidência, regra violada, por que importa, mudança-alvo e risco.
6. Liste as fatias já conformes (para o planner não mexer nelas).
7. Liste dúvidas bloqueantes, se houver. Não invente resposta.

**Saída:** `<RUN_DIR>/01-audit.md` no template de `<REPORT_TEMPLATES_PATH>` (seção 01).

**Critério de saída:**
- [ ] Verificação automática executada (ou ausência registrada).
- [ ] Toda fatia de `<SCOPE>` classificada.
- [ ] Toda violação com evidência e mudança-alvo.
- [ ] Exceções justificadas.
- [ ] Nenhum arquivo de código modificado (`git status` só mostra o run directory, que é ignorado).
- [ ] `state.json` com `phase: "audit"`, `status: "done"`.

**Pare se:** o escopo não existir, o repositório estiver sujo antes de começar, `<TARGET_ARCH_PATH>` estiver `BLOQUEADO` ou tiver qualquer marca `⚠ A DEFINIR`, ou houver dúvida bloqueante. Escreva o motivo no artefato e marque `status: "blocked"`.

---

## Agente 2 — Planner

**Missão:** transformar a auditoria em um plano de refatoração executável, ordenado, com mudanças por arquivo e critérios de aceite. Não altera código.

**Leia:**
- Contexto comum.
- `<AUDIT_PATH>`.
- `<TARGET_ARCH_PATH>`.
- `.docs/RULES.md` §4 (template de plano) e `.docs/QA.md`.
- Código das fatias `non-conforming`.

**Faça:**
1. Confirme cada achado no código; se a auditoria estiver errada, registre a correção no plano (não altere o artefato do auditor).
2. Ordene as fatias por risco/dependência. Recomendação: comece pela fatia menor que prova o padrão; deixe a maior para quando o padrão já estiver validado. Respeite dependências entre fatias.
3. Para cada fatia, escreva um **batch** com: objetivo; arquivos a criar/mover/dividir/apagar; mapeamento entre os elementos definidos nas regras da seção 4 de `<TARGET_ARCH_PATH>`; mudanças na composição/injeção; mudanças em testes (só import/caminho/injeção; asserção não muda); riscos e rollback; critério de aceite verificável.
4. Inclua uma seção de **comportamento preservado** com a lista da seção 7 de `<TARGET_ARCH_PATH>`.
5. Inclua uma seção de **exceções** (fatias `exception` e por quê).
6. Inclua a estratégia de testes por batch: verificação focada durante a implementação, gates completos no Agente 4.
7. Inclua a atualização de docs/ADR da seção 8 de `<TARGET_ARCH_PATH>`.
8. Inclua a ordem de execução e o que fazer se um batch falhar.

**Saída:** `<PLAN_PATH>` no template de `.docs/RULES.md` §4 **mais** as seções específicas de `<REPORT_TEMPLATES_PATH>` (seção 02). Salve uma cópia em `<RUN_DIR>/02-plan.md`.

**Critério de saída:**
- [ ] Todo achado `high`/`medium` tem batch ou justificativa.
- [ ] Todo batch tem arquivos, mapeamento e critério de aceite.
- [ ] Nenhuma mudança de comportamento está no plano.
- [ ] Ordem e rollback definidos.
- [ ] Nenhum código alterado.
- [ ] `state.json` com `phase: "plan"`, `status: "done"`.

**Pare se:** a auditoria não permitir um plano seguro (achado ambíguo, decisão de produto, dependência externa). Escreva as perguntas bloqueantes e marque `status: "blocked"`.

---

## Agente 3 — Implementer

**Missão:** executar o plano batch a batch, preservando comportamento, e deixar a árvore pronta para QA. Não commita.

**Leia:**
- Contexto comum.
- `<PLAN_PATH>` e `<RUN_DIR>/02-plan.md`.
- `<TARGET_ARCH_PATH>`.
- Código, testes e composição das fatias do batch.

**Faça:**
1. Antes de cada batch, releia o batch e os testes que o cobrem.
2. Execute na ordem do plano, aplicando o layout (seção 3) e as regras de mapeamento (seção 4) de `<TARGET_ARCH_PATH>`. Atualize imports, composição/injeção e caminhos de teste; **não mude asserções** para acomodar comportamento novo.
3. Rode a verificação mais barata após cada fluxo: teste focado, checagem de tipos do módulo e lint do arquivo, usando os comandos reais de `AGENTS.md`/`.docs/QA.md`.
4. Atualize docs/ADR quando o padrão for aplicado pela primeira vez (seção 8 de `<TARGET_ARCH_PATH>`).
5. Se um teste falhar por comportamento (não por import/injeção), **pare o batch**, registre a divergência e não force o teste a passar.
6. Se um batch não puder ser concluído, registre `blocked` com o motivo e não avance para o próximo que dependa dele.
7. Não commite, não faça push, não abra PR.

**Saída:** `<RUN_DIR>/03-execution.md` no template de `<REPORT_TEMPLATES_PATH>` (seção 03).

**Critério de saída:**
- [ ] Todos os batches `done` ou `blocked` com motivo.
- [ ] Regras de mapeamento da seção 4 de `<TARGET_ARCH_PATH>` satisfeitas nas fatias alteradas.
- [ ] Testes atualizados só em import/caminho/injeção.
- [ ] Docs/ADR atualizados.
- [ ] `git status` lista apenas mudanças esperadas.
- [ ] `state.json` com `phase: "implement"`, `status: "done"` ou `"blocked"`.

**Pare se:** o plano estiver errado, um comportamento precisar mudar, faltar decisão de produto ou a mudança exigir dependência nova. Não improvise arquitetura fora do plano.

---

## Agente 4 — QA / Gatekeeper

**Missão:** provar que a refatoração preservou comportamento e que a arquitetura-alvo foi atingida. Pode corrigir falhas mecânicas causadas pela refatoração; não pode relaxar gates.

**Leia:**
- Contexto comum.
- `<RUN_DIR>/03-execution.md`, `<PLAN_PATH>`.
- `.docs/QA.md` (gates e baseline).
- `<AUDIT_CHECKLIST_PATH>` (para o gate de arquitetura).

**Faça:**
1. **Gate de arquitetura:** rode a verificação automática de `.docs/QA.md`, se existir; zero violação é o esperado (exceções documentadas no plano não contam, mas registre cada uma). Sem verificação automática, releia o escopo com `<AUDIT_CHECKLIST_PATH>` e registre `arquivo:linha` para cada item.
2. **Gate de contrato:** revise `git diff` contra cada item da seção 7 de `<TARGET_ARCH_PATH>`. Se algo mudou, é falha.
3. **Gates de QA**, na ordem de `.docs/QA.md` e com os comandos de lá. Gates de integração/E2E são obrigatórios quando a refatoração toca código coberto por eles; se a infraestrutura não estiver disponível, **não declare sucesso**: marque `blocked` com o comando que falta e pare antes do commit.
4. Falha mecânica (import, injeção, caminho de teste): corrija e rode de novo. Falha de comportamento: **pare** e reporte; não altere asserção para passar.
5. Se o lint acusar formatação, rode o formatador do projeto (comando real de `AGENTS.md`) e o gate de novo.
6. Verifique se não há segredo, arquivo de ambiente real ou artefato gerado em `git status`.

**Saída:** `<RUN_DIR>/04-gates.md` no template de `<REPORT_TEMPLATES_PATH>` (seção 04).

**Critério de saída:**
- [ ] Gate de arquitetura sem violação (ou exceções documentadas).
- [ ] Todos os gates obrigatórios de QA passando (ou `blocked` explícito, sem commit).
- [ ] Nenhuma mudança de contrato.
- [ ] `state.json` com `phase: "qa"`, `status: "done"` ou `"blocked"`.

**Pare se:** qualquer gate obrigatório falhar por comportamento ou a infraestrutura necessária não estiver disponível. O Agente 5 não pode rodar com `status` diferente de `done`.

---

## Agente 5 — Commit & Push

**Missão:** commitar e publicar a refatoração **somente** depois de o QA aprovar, usando a skill `commit-and-push`.

**Leia:**
- Contexto comum.
- `<RUN_DIR>/04-gates.md` (precisa estar `done` e com gates verdes).
- `.claude/skills/commit-and-push/SKILL.md`.

**Faça:**
1. Confirme que `<RUN_DIR>/04-gates.md` existe e não tem gate obrigatório falhando. Se houver, pare.
2. Carregue a skill `commit-and-push` e siga o contrato dela (status → análise → segurança → mensagem → add → commit → push).
3. A branch deve ser `<BRANCH>`. Se a skill for criar outra branch, ajuste para usar a branch da execução.
4. Use Conventional Commits: `refactor(<scope>): ...` (ou o tipo/scope que o diff justificar), corpo com o porquê e as fatias refatoradas, footer `Refs: <PLAN_PATH>`. **Sem atribuição de IA** na mensagem ("Feito pelo Claude", "Generated with ...", `Co-Authored-By` de IA).
5. Faça push explícito para o destino permitido, na branch `<BRANCH>`. Nunca `--force`, `--amend`, `--no-verify`.
6. Não abra PR; isso é o Agente 6.

**Saída:** `<RUN_DIR>/05-commit.md` no template de `<REPORT_TEMPLATES_PATH>` (seção 05).

**Critério de saída:**
- [ ] Commit existe (`git log -1`).
- [ ] Push feito para `origin/<BRANCH>` (ou pendência explícita).
- [ ] Nenhum segredo/artefato no commit.
- [ ] `state.json` com `phase: "commit"`, `status: "done"`.

**Pare se:** QA não estiver `done`, a árvore estiver em conflito, o remoto estiver fora da política ou o push for rejeitado. Registre o motivo; não contorne.

---

## Agente 6 — PR

**Missão:** abrir o Pull Request da branch `<BRANCH>` para `<BASE_BRANCH>` com o resumo da refatoração e as evidências de QA. Não faz merge.

**Leia:**
- Contexto comum.
- `<RUN_DIR>/05-commit.md`, `<RUN_DIR>/04-gates.md`, `<PLAN_PATH>`.
- `.claude/skills/commit-and-push/SKILL.md` (destino e branch).

**Faça:**
1. Confirme que o commit e o push existem. Se não, pare.
2. Verifique a ferramenta de PR do projeto (`gh`) e a autenticação. Se ela for `nenhuma` ou não estiver autenticada, escreva o corpo do PR em `<RUN_DIR>/06-pr-body.md` e registre a pendência com os passos exatos para a pessoa abrir.
3. Verifique se já existe PR para a branch; se existir, reutilize e reporte a URL; não crie duplicado.
4. Monte o corpo do PR com: resumo do problema e da solução; fatias refatoradas e o padrão aplicado; tabela de gates com resultado real; link do plano `<PLAN_PATH>`; riscos, exceções e o que não rodou; checklist de comportamento preservado. **Sem atribuição de IA** no título nem no corpo.
5. Abra o PR com a ferramenta do projeto: base `<BASE_BRANCH>`, head `<BRANCH>`, título `refactor(<scope>): ...`, corpo de `<RUN_DIR>/06-pr-body.md`.
6. Não faça merge, não altere a base, não force push, não feche PR.

**Saída:** `<RUN_DIR>/06-pr.md` no template de `<REPORT_TEMPLATES_PATH>` (seção 06).

**Critério de saída:**
- [ ] PR aberto ou pendência explícita com passos.
- [ ] Corpo do PR contém gates reais e link do plano.
- [ ] Nenhum merge/force.
- [ ] `state.json` com `phase: "pr"`, `status: "done"`.

**Pare se:** não houver commit/push, a ferramenta de PR não estiver autenticada ou a branch base não existir. Registre a pendência; não invente URL.
