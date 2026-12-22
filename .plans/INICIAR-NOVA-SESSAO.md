# Iniciar o desenvolvimento em uma nova sessão

> Guia do responsável (Bruno Lucildo). Regras completas em `.docs/RULES.md`; índice em `AGENTS.md`.

## Estado atual

- Documentação (`.docs/`, ADRs 0001–0015) aprovada. **Nada implementado**: sem código, sem `package.json`, sem comandos de build/teste.
- 54 specs (0001–0054) em `.specs/`, todas **rascunho**, refinadas pelo `refine-spec` em 2026-12-22.
- 5 mapas (`fase-N-*-breakdown.md`), 5 planos de fase (`fase-N-*-plan.md`, **rascunho**) e planos individuais `NNNN-<slug>-plan.md` (**rascunho**).
- Nenhum plano está `pronto para implementar`. Sem isso, não há código.

## Ordem das fases

| Fase | Plano | Specs | Observação |
| --- | --- | --- | --- |
| 1 Fundação | `fase-1-fundacao-plan.md` | 0001–0010 | nasce o esqueleto, os gates e os comandos |
| 2 Agendamentos | `fase-2-agendamentos-plan.md` | 0011–0020 | |
| 3 Planos e financeiro | `fase-3-planos-financeiro-plan.md` | 0021–0031 | **fecha o MVP**; 0022 depende de pergunta bloqueante |
| 4 App e experiência | `fase-4-app-experiencia-plan.md` | 0032–0042 | fora do MVP; 0033 depende de pergunta bloqueante |
| 5 Evolução | `fase-5-evolucao-plan.md` | 0043–0054 | fora do MVP |

MVP = Fases 1 a 3 com app básico.

## Passo a passo

1. **Conferir a `main`.** Os PRs de documentação e specs estão mesclados e a `main` local está atualizada (`git checkout main` e `git pull`). Nada pendente fora de PR.
2. **Validar o plano da 0001.** Abra `.plans/0001-plataforma-esqueleto-plan.md`, peça ao Advisor (Opus) que o valide contra a spec e `RULES.md` §4, resolva as perguntas e mude o status para `pronto para implementar`. Promova antes a spec 0001 a `pronta`, se ainda estiver em rascunho.
   - Comando: `refine-spec 0001-plataforma-esqueleto` (se houver dúvida na spec), depois a validação do plano com o Advisor.
3. **Executar a 0001.** Comando: `implement-me 0001-plataforma-esqueleto`. A 0001 cria monorepo, Docker Compose, CI, Husky e os comandos de QA, registrando-os em `QA.md` e `DEVELOPMENT.md`. Revise e mescle o PR.
4. **Iteração "sequência do mapa".** Para as próximas specs da fase, em ordem: `implement-me <NNNN-slug>` (ex.: `implement-me 0002-barbearias-isolamento`). A política aprovada é uma spec por vez, **1 PR por spec**, em branches encadeadas, cada PR citando a dependência. **Nunca merge automático:** você revisa e mescla. Cada spec só roda com o plano `pronto para implementar`.
5. **Antes de cada fase:** refine e promova.
   - Comando: `refine-spec <NNNN-slug>` para cada spec da fase; promova a `pronta`.
   - Escreva/valide os planos individuais e mude para `pronto para implementar`.
   - Confira o plano da fase (pré-requisitos, perguntas bloqueantes) e, ao fechar a fase, o critério de saída e as atualizações de `.docs/`.

Papéis: Advisor Opus (valida e revisa, sem editar código), Dev Sonnet, Tester Haiku. Limite de 3 ciclos de correção por fatia; depois, 1 consulta ao Advisor e no máximo 1 ciclo extra; se falhar, é pendência bloqueante.

## Comandos de build e teste

**Não existem ainda.** Nascem na 0001. Não invente: gate sem comando é pendência bloqueante (`AGENTS.md` §3).

## O que não fazer

- Sem atribuição de IA em commits e PRs (nada de "Generated with", `Co-Authored-By` de IA).
- Sem merge automático; sem commit direto na `main` (exceto o commit raiz); sem `--no-verify`; push só para `https://github.com/brunolucildo/corteo.git`.
- Sem commit de segredos (`.env`, chaves, tokens, credenciais).
- Sem dados reais de pessoas em testes, exemplos ou logs.
- Sem código sem plano `pronto para implementar`; sem implementar fora das fatias do plano.
- Sem tratar condições de provedores (Mercado Pago, Expo/FCM/APNs, GitHub Actions) como fato: conferir.
- Sem trocar ferramenta de E2E (Playwright), salvo a exceção registrada do app mobile.

## Paradas obrigatórias (`RULES.md` §8)

O desenvolvimento para, inclusive na iteração contínua, quando houver:
- pergunta, premissa ou A DEFINIR marcado como bloqueante;
- requisito com duas interpretações de impacto diferente;
- decisão de produto (preço, permissão, retenção, multi-tenancy) ou ação irreversível/destrutiva;
- dependência pesada ou troca de tecnologia;
- conflito entre documentos, ou entre documento e código;
- baseline quebrado que impede validar;
- spec ou plano ausente ou ambíguo em ponto bloqueante;
- validação que exige credencial, serviço externo ou dado indisponível;
- fatia que falha após o limite de tentativas.

Não há paradas extras definidas pelo responsável. A skill para, registra no plano, apresenta opções com recomendação e espera sua resposta explícita.

## Perguntas bloqueantes pendentes

| Pergunta | Spec | Resolver antes de |
| --- | --- | --- |
| Condições do Mercado Pago (conta de pessoa física, Pix ou link, webhook, ambiente de teste, limites gratuitos) | 0022 (Fase 3) | planejar a 0022 |
| Condições de Expo Notifications, FCM e APNs (contas, credenciais, limites, exigências do iOS) | 0033 (Fase 4) | planejar a 0033 |

Nenhuma outra spec tem pergunta bloqueante. Itens **A DEFINIR** gerais de `.docs/` (versões de pré-requisitos, hospedagem, backup, variáveis de ambiente, distribuição do app e publicação nas lojas) viram decisão nos planos das specs 0001 e 0042, ou em spec de infraestrutura do backlog. Pendências não bloqueantes estão no fim de cada plano de fase.
