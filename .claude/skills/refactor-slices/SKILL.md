---
name: refactor-slices
description: Audits and refactors the project's vertical slices (modules/features) to the target architecture approved in the project docs, without changing behavior. Runs a six-subagent pipeline in sequence — audit, plan, implementation, quality gates, commit-and-push and pull request. Use this skill whenever the user says "refatorar slices", "refatorar vertical slices", "slices fora do padrão", "aplicar a arquitetura-alvo", "auditar slices", "auditar módulos", "corrigir arquitetura dos módulos", "refactor slices", "refactor vertical slices", "layered architecture", or asks to find and fix modules that do not follow the project's architecture—even if they do not mention the skill by name.
argument-hint: "[--scope <path>] [--slice <nome>] [--base <branch>] [--dry-run]"
---

# Refactor Slices

Refatorar as fatias verticais do projeto para a **arquitetura-alvo aprovada**, sem mudar comportamento: **auditoria → plano → implementação → gates → commit/push → PR**, cada etapa em um **subagent separado**.

A skill existe para transformar uma arquitetura inconsistente em um padrão repetível. O padrão não está embutido aqui: ele vive em [`references/target-architecture.md`](references/target-architecture.md), gerado a partir de `.docs/ARCHITECTURE.md` e aprovado pelo responsável do projeto. **A primeira linha do arquivo é o interruptor:** `ESTADO: PRONTO` libera a skill; `ESTADO: BLOQUEADO`, a falta da linha ou qualquer marca `⚠ A DEFINIR` no arquivo a bloqueia até o responsável decidir.

## Contrato da skill

- **Entrada:** nenhuma obrigatória. Opções:
  - `--scope <path>` — diretório das fatias; padrão `apps/api/src/modules`.
  - `--slice <nome>` — limita o plano/implementação a uma fatia (a auditoria continua lendo o escopo inteiro para contexto).
  - `--base <branch>` — branch de destino do PR; padrão `main`.
  - `--dry-run` — para depois do plano (Agentes 1 e 2). Não altera código-fonte, não cria branch, não roda o baseline, não commita e não abre PR. Cria apenas o run directory (ignorado pelo git); o plano fica em `.claude/refactor/<run-id>/02-plan.md` e só é copiado para `.plans/` numa execução real. Também dispensa a conferência de remoto e da ferramenta de PR no pré-voo.
- **Saída:** código refatorado, plano em `.plans/refactor-slices-<run-id>-plan.md`, docs/ADR atualizados, commit, push, PR (ou instruções para abri-lo) e relatório consolidado. Artefatos de execução em `.claude/refactor/<run-id>/`.
- **Pipeline:** seis subagents, **em sequência**, no mesmo checkout e na mesma branch. O orquestrador não codifica: ele lança, verifica artefatos e decide se avança.
- **Não faz:** mudar comportamento, inventar requisitos, adicionar dependência, relaxar gate, commitar na branch padrão, fazer force push/amend/rebase, mesclar PR, criar worktree ou editar artefatos gerados.
- **Quando parar:** árvore suja, baseline quebrado, dúvida bloqueante, gate falhando por comportamento, infraestrutura de integração/E2E indisponível ou ferramenta de PR sem autenticação. Pare e explique; não contorne.

## Princípios

1. **Refatoração é estrutural.** Os contratos listados em "Comportamento preservado" de `target-architecture.md` continuam idênticos. Se um teste precisar mudar de asserção (e não só de import/caminho), o comportamento mudou: pare.
2. **Siga o padrão do projeto, não um padrão genérico.** Camadas, nomes, regras de dependência e regras de mapeamento vêm de `target-architecture.md`.
3. **Agentes sequenciais, mesma árvore.** Cada agente depende do artefato e das mudanças do anterior. Não use worktree: o valor está no encadeamento.
4. **Evidência vence relato.** O orquestrador lê o artefato, o `git status`, o `git log` e a saída real dos gates. "O subagent disse que passou" não é prova.
5. **Gate não se negocia.** Falha de qualquer gate de `.docs/QA.md` bloqueia commit e PR. Exceção pré-existente só vale com evidência e registro.
6. **Documentação acompanha o código.** Ao aplicar o padrão pela primeira vez, atualize `.docs/DEVELOPMENT.md`, `.docs/ARCHITECTURE.md` e crie o ADR do padrão.

## 0. Pré-voo (orquestrador)

**Passo zero — a arquitetura-alvo está liberada?** Abra [`references/target-architecture.md`](references/target-architecture.md). Se a primeira linha for `ESTADO: BLOQUEADO...`, se não houver linha `ESTADO`, ou se existir qualquer marca `⚠ A DEFINIR` no arquivo, **pare agora**, inclusive em `--dry-run`: liste os itens, peça a decisão ao responsável e atualize o arquivo (e a linha `ESTADO`) antes de rodar a skill. Não decida por ele.

Depois leia, nesta ordem: `AGENTS.md` da raiz, `.docs/ARCHITECTURE.md`, `.docs/DEVELOPMENT.md`, `.docs/QA.md`, `.docs/RULES.md`, `target-architecture.md` e [`references/agent-briefs.md`](references/agent-briefs.md).

1. **Resolva as opções.** `--scope` existe e é diretório? `--slice` corresponde a uma pasta? `--base` existe no remoto? Em dúvida, pare e pergunte.
2. **Estado do repositório:**
   ```bash
   git rev-parse --is-inside-work-tree
   git status --porcelain=v1 -b
   git branch --show-current
   git remote get-url --push origin
   ```
   Ferramenta de PR do projeto: `gh`. Se for uma ferramenta de linha de comando, confira também a autenticação dela (pulado em `--dry-run`, assim como a conferência do remoto).
   - Árvore suja, conflito ou operação git em andamento: **pare**. O pipeline parte de um HEAD limpo.
   - Remoto fora da política de `commit-and-push`: pare.
   - Ferramenta de PR ausente ou sem autenticação: o pipeline pode seguir até o commit, mas o PR fica pendente; avise no pré-voo.
3. **Baseline antes de tocar em nada** (pulado em `--dry-run`). Rode e registre os **gates de `.docs/QA.md`** (os comandos vêm de lá). Se o baseline já falhar, pare: não atribua a falha à refatoração. Se a refatoração exigir infraestrutura para os gates de integração/E2E (banco, contêineres, serviços), suba-a conforme `QA.md`; sem infraestrutura, o pipeline para no Agente 4 e não commita. Avise isso no pré-voo.
4. **Crie a branch e o run directory** (em `--dry-run`, só o run directory):
   ```bash
   git switch -c refactor/slices-<run-id>
   mkdir -p .claude/refactor/<run-id>
   ```
   `<run-id>` = `YYYYMMDD-HHmm`. A branch parte do `HEAD` atual. Se já existir, pare e pergunte.
5. **Crie `state.json`** no formato de [`references/report-templates.md`](references/report-templates.md). O run directory é ignorado pelo git (`.claude/refactor/`); se não estiver no `.gitignore`, pare e peça para acrescentar.
6. **Confirme o escopo.** Mostre em 5–10 linhas: branch, escopo, gates de baseline, infraestrutura disponível, se o PR será aberto. Só peça confirmação se houver decisão irreversível, dependência nova, exceção de fatia ou infraestrutura ausente.

## 1. Pipeline de 6 agentes

| # | Agente | Missão | Artefato | Escreve código? |
| --- | --- | --- | --- | --- |
| 1 | Auditor | Encontrar fatias fora do padrão, com evidência | `01-audit.md` | Não |
| 2 | Planner | Transformar achados em plano executável e ordenado | `02-plan.md` + `.plans/refactor-slices-<run-id>-plan.md` | Não |
| 3 | Implementer | Executar o plano batch a batch, preservando comportamento | `03-execution.md` | Sim |
| 4 | QA | Rodar gate de arquitetura, contrato e gates de QA | `04-gates.md` | Só correção mecânica |
| 5 | Commit & Push | Commitar e publicar pela skill `commit-and-push` | `05-commit.md` | Não |
| 6 | PR | Abrir o Pull Request com resumo e evidências | `06-pr.md` + `06-pr-body.md` | Não |

Os briefs completos, com placeholders e critérios de saída, estão em [`references/agent-briefs.md`](references/agent-briefs.md). **Use-os literalmente**, preenchendo os placeholders; não improvise um brief mais curto.

### 1.1 Como lançar

Use a ferramenta de subagent do ambiente (`Agent`/`Task` no Claude Code) com:

- tipo de agente com leitura, edição e shell (`general-purpose`);
- **modelo por papel**, se a política de `.docs/RULES.md` §10 habilitar os papéis (Advisor/Dev/Tester): Agentes 1 e 2 (auditoria e plano) → Advisor; Agente 3 (implementação) → Dev; Agente 4 (gates e testes) → Tester; Agentes 5 e 6 → Dev. O Tester roda e analisa os gates e **não altera código de produção**: as correções mecânicas do Agente 4 (import, injeção, caminho de teste) são feitas por um subagent Dev que o orquestrador lança a partir do relatório do Tester. Escolha o modelo pelo parâmetro de modelo da ferramenta de subagent; se ela não permitir, avise e pergunte como seguir. Com os papéis desabilitados, use o modelo padrão;
- `description`: `refactor-slices — Agente N (<fase>)`;
- `prompt`: o brief do agente, preenchido com `<RUN_ID>`, `<RUN_DIR>`, `<SCOPE>`, `<BASE_BRANCH>`, `<BRANCH>`, `<PLAN_PATH>`, `<AUDIT_PATH>` e caminhos absolutos das referências;
- execução em primeiro plano (o próximo agente depende do anterior; não há paralelismo);
- **sem** isolamento por worktree: todos trabalham no mesmo checkout e na mesma branch.

Depois de cada agente:

1. Leia o artefato e confirme que as seções obrigatórias existem e não estão vazias.
2. Leia `state.json`; a fase deve estar `done` (ou `blocked`/`failed`, que interrompem o pipeline).
3. Verifique o efeito real: `git status` para o Agente 3, `git log -1` para o Agente 5, a consulta do PR para o Agente 6.
4. Atualize `state.json` e emita uma linha de progresso:
   ```text
   [refactor-slices] audit done · plan done · implement running · qa pending · commit pending · pr pending
   ```
5. Só então lance o próximo agente. Se o artefato estiver incompleto, retome o **mesmo** subagent com a correção; não pule etapa.

### 1.2 Sequência

1. **Auditor** → `01-audit.md`. Se todas as fatias forem `conforming`/`exception`, pare e reporte: não há o que refatorar.
2. **Planner** → `02-plan.md` + plano versionado. Se o plano tiver dúvida bloqueante, pare e pergunte antes de implementar.
3. **Implementer** → `03-execution.md`. Se um batch ficar `blocked`, pare; não rode QA em cima de implementação incompleta.
4. **QA** → `04-gates.md`. Se `blocked`/`failed`, pare; não commite. Correção mecânica é permitida; mudança de comportamento não.
5. **Commit & Push** → `05-commit.md`. Só com QA `done`. Se o push falhar, pare e reporte.
6. **PR** → `06-pr.md`. Sem ferramenta de PR autenticada, deixe o corpo em `06-pr-body.md` e reporte a pendência com o comando exato.

`--dry-run`: rode apenas 1 e 2, entregue o relatório e pare.

**Iteração contínua** (política de `.docs/RULES.md` §10; valor aprovado: `sequência do mapa`): com `não`, pare e peça confirmação **depois do Agente 3** (implementação) e **depois do Agente 5** (push), antes de seguir; com `até o PR da spec` ou `sequência do mapa`, o pipeline segue sozinho até o Agente 6 (PR). (Aqui os dois valores se comportam igual: esta skill não consome mapa de specs nem encadeia a próxima execução; cada execução gera um PR.) Em qualquer valor, pendência bloqueante, gate falhando ou decisão irreversível param o pipeline. Com os papéis por modelo desabilitados (agente único), cada agente continua sendo um subagent separado, mas com o modelo padrão.

## 2. Run directory e estado

```text
.claude/refactor/<run-id>/
  state.json
  01-audit.md
  02-plan.md
  03-execution.md
  04-gates.md
  05-commit.md
  06-pr.md
  06-pr-body.md
  final-report.md
```

- `.claude/refactor/` é ignorado pelo git; não commite esses arquivos.
- Em execução real, o plano **também** vive em `.plans/refactor-slices-<run-id>-plan.md` e é commitado. Em `--dry-run`, só existe a cópia do run directory.
- O ADR e as atualizações de `.docs/` são commitados pelo Agente 5.
- O orquestrador é o único que escreve `state.json`; cada agente pode atualizar a própria fase, mas o orquestrador reconcilia.

## 3. Gates

O Agente 4 roda, nesta ordem:

1. **Arquitetura:** a verificação automática de arquitetura listada em `.docs/QA.md`, se existir (ex.: regras de dependência entre camadas). Zero violação, ou só exceções documentadas no plano. Se **não** existir verificação automática, o gate é uma releitura completa do escopo com o checklist de [`references/audit-checklist.md`](references/audit-checklist.md), citando `arquivo:linha` para cada achado ou ausência de achado.
2. **Contrato:** revisão de `git diff` para cada item de "Comportamento preservado" de `target-architecture.md`. Nada pode mudar.
3. **QA:** todos os gates de `.docs/QA.md`, na ordem do documento. Integração e E2E são obrigatórios quando a refatoração toca código com esses testes. **Os E2E são sempre com Playwright**: se o projeto usar outra ferramenta de E2E, é pendência bloqueante (pare e pergunte, não troque). Exceção registrada pelo responsável: o app mobile nativo não é coberto pelo Playwright; por ora é testado apenas com testes de componente, e o E2E mobile será decidido na Fase 4. Sem infraestrutura, `blocked`; sem commit.
4. **Higiene:** nenhum segredo, arquivo de ambiente real ou artefato gerado em `git status`.

Regras:
- Falha mecânica (import, injeção de dependência, caminho de teste) pode ser corrigida pelo Agente 4 e o gate rodado de novo.
- Falha de comportamento, asserção ou contrato: **pare** e reporte. Não relaxe teste, não suprima erro de tipo/lint.
- Falha pré-existente fora do escopo: registre com evidência; não mascare.

## 4. Commit, push e PR

- **Agente 5** carrega a skill `commit-and-push` e segue o contrato dela (política de Git do projeto). Branch `<branch>`, Conventional Commits (`refactor(<scope>): ...`), corpo com o porquê e as fatias, `Refs: <plan-path>`. Push explícito para o destino permitido. Nunca `--force`, `--amend`, `--no-verify`.
- **Agente 6** abre o PR com a ferramenta de PR do projeto (`gh`): base `<base>`, head `<branch>`, título e corpo de `06-pr-body.md` (resumo, fatias, padrão aplicado, tabela de gates real, link do plano, riscos/exceções e checklist de comportamento preservado). Se o PR já existir, reutilize. Não faça merge.
- Se a ferramenta de PR do projeto for `nenhuma` ou não estiver autenticada, o PR fica pendente com o corpo pronto e os passos manuais; o commit/push continua válido.

## 5. Relatório final

Preencha o template de [`references/report-templates.md`](references/report-templates.md) (seção "Relatório final do orquestrador") com evidência real:

- branch, commit, push e PR;
- fatias antes/depois;
- tabela de gates com resultado e evidência;
- exceções, desvios e o que não rodou;
- riscos residuais e próximo passo.

Se o pipeline parou, diga exatamente em qual agente, com qual artefato e qual decisão é necessária. Não declare sucesso sem ter lido o artefato, o `git log` e a saída dos gates.

## Guardrails

- Não refatore comportamento: os contratos de "Comportamento preservado" são intocáveis.
- Não invente o padrão: se `target-architecture.md` não responde algo, pare e pergunte ao responsável.
- Não adicione dependência, supressão de erro de tipo/lint ou teste relaxado.
- Não commite na branch padrão, não faça force push/amend/rebase/reset, não mescle PR.
- Não crie worktree: os agentes são sequenciais e compartilham a árvore.
- Não edite artefatos gerados nem blocos de `AGENTS.md` mantidos por ferramentas (`BEGIN:`/`END:`).
- Não declare gate, commit, push ou PR sem ter visto a saída real.
- Não escreva atribuição de IA em commits nem em PRs.
- Pendência bloqueante em qualquer agente: pare o pipeline e pergunte ao responsável (`.docs/RULES.md` §8).
- Sem repositório git, árvore suja, baseline quebrado, infraestrutura ausente ou gate falhando: **pare e explique**.
