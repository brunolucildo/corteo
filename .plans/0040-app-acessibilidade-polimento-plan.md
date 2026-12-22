# Plano — Acessibilidade e polimento do app

- **Status:** rascunho
- **Slug:** 0040-app-acessibilidade-polimento
- **Spec:** `.specs/0040-app-acessibilidade-polimento.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência (`.plans/fase-4-app-experiencia-breakdown.md`)
- **Branch sugerida:** feat/0040-app-acessibilidade-polimento (a partir da branch da 0039)
- **Depende de (planos):** `0031-app-planos-cliente`, `0034-app-perfil-cliente`, `0036-comunicados-barbearia`, `0037-app-admin-agenda`, `0038-app-admin-pendencias`, `0039-app-desempenho-cache` (ordem do mapa)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec; a ferramenta automatizada de acessibilidade é escolhida aqui, com ADR (não bloqueia)

## Contexto
Desde a Fase 1 cada tela tem requisito de acessibilidade. Esta spec fecha a dívida: audita todas as telas (alvo WCAG AA), corrige, adiciona polimento (animações discretas, feedback tátil, estados vazios) e respeita preferências do sistema (reduzir movimento, tema, fonte). O alvo de toque mínimo (44 pt iOS, 48 dp Android) já está decidido em `DESIGN.md`; `DESIGN_SYSTEM.md` ainda não o registra. Estado atual: nada implementado.

## Objetivo
Todas as telas do app auditadas com ferramenta automatizada integrada aos testes de componente e checklist manual com leitor de tela; achados corrigidos ou justificados; app respeita fonte do sistema até 200%, reduzir movimento e temas claro/escuro.

## Não-objetivos
- Novas funcionalidades ou fluxos; redesenho da identidade visual e dos tokens (`DESIGN.md`, `BRAND.md`).
- Acessibilidade da web administrativa (backlog); desempenho e cache (0039); E2E nativo (0041).

## Usuários e permissões
- Todos os papéis do app (cliente, barbeiro, administrador) são afetados; nenhuma permissão muda.
- Evidências (capturas, relatórios) sem dados pessoais; dados de teste fictícios.

## Fluxos e estados
- Feliz: medir → corrigir → remedir → registrar evidência; a auditoria se repete a cada mudança grande de tela (gate recomendado).
- Carregando: indicadores anunciados ao leitor de tela. Erro: mensagens anunciadas e associadas ao campo.
- Sucesso parcial: achados de severidade baixa podem ficar justificados e registrados.
- Reduzir movimento ligado: animações viram transições simples ou somem; feedback tátil e animação nunca são a única indicação de resultado.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Uma ferramenta automatizada de acessibilidade é escolhida no plano (com ADR) e integrada aos testes de componente | Must | Given a suíte, When roda, Then a verificação automatizada executa nas telas principais |
| R2 | Todas as telas do app passam por auditoria, com relatório listando achados por severidade e a correção de cada um | Must | Given o relatório, When consulta, Then cada achado tem o estado corrigido ou justificado |
| R3 | Todos os controles interativos têm nome acessível, papel e estado; imagens e ícones informativos têm descrição e os decorativos são ignorados | Must | Given o leitor de tela, When navega, Then cada controle é anunciado com nome e estado |
| R4 | O contraste de texto e de controles atende AA nos temas claro e escuro | Must | Given os dois temas, When mede, Then os pares de cor atendem AA |
| R5 | Todo controle interativo tem alvo de toque de no mínimo 44 x 44 pt no iOS e 48 x 48 dp no Android (área tocável, que pode exceder o desenho visível), e a ordem de foco segue a leitura visual | Must | Given um botão no iOS, When mede a área tocável, Then tem ao menos 44 x 44 pt; Given um botão no Android, Then tem ao menos 48 x 48 dp; Given um ícone pequeno, When mede, Then a área tocável ainda atinge o mínimo; Given a navegação por foco, When percorre a tela, Then a ordem segue a leitura visual |
| R6 | O app respeita o tamanho de fonte do sistema e não corta conteúdo até o limite de 200% (premissa da seção 11) | Must | Given a fonte ampliada a 200%, When abre as telas principais, Then o conteúdo permanece legível e acionável |
| R7 | O app respeita "reduzir movimento": animações viram transições simples ou somem | Must | Given a preferência ligada, When navega, Then não há animações decorativas |
| R8 | Animações discretas e feedback tátil nas ações principais (confirmar, cancelar, concluir), sem atrasar a ação nem ser a única indicação de resultado | Should | Given a confirmação do agendamento, When conclui, Then há feedback visual e tátil e também texto |
| R9 | Estados vazios consistentes em todas as listas, com texto curto e ação sugerida | Should | Given uma lista vazia, When abre, Then mostra o padrão de estado vazio do design system |
| R10 | O checklist manual de acessibilidade é executado com TalkBack no Android e, se possível, VoiceOver no iOS, e registrado com evidência sem dados pessoais | Must | Given o checklist, When executado, Then os fluxos críticos passam por leitor de tela |

## Contratos de dados
- Sem dados persistentes nem API. Artefatos: relatório de auditoria (achado, severidade, estado: corrigido ou justificado), checklist manual com evidência, registro do tamanho de toque em `DESIGN_SYSTEM.md` e da ferramenta em `DESIGN.md`/`QA.md`.
- Contraste medido sobre os tokens vigentes (paleta ainda `A DEFINIR` em `DESIGN.md`): se a paleta mudar depois, a medição se repete.

## Integrações
- Ferramenta automatizada de acessibilidade integrada à suíte de componente; candidatas a avaliar no plano (regras de lint de acessibilidade para React Native, consultas por papel e nome acessível do React Native Testing Library, verificador de contraste); versões e condições a conferir, nada assumido.
- Falha: se a ferramenta cobrir pouco no React Native, o checklist manual com TalkBack e VoiceOver continua obrigatório; sem aparelho de leitor de tela, registrar a limitação e usar emulador.

## Decisões e premissas
- Decisão (spec, 2026-12-22): entram auditoria, correções e polimento visual.
- Decisão (spec, 2026-12-22): alvo de toque 44 x 44 pt (iOS) e 48 x 48 dp (Android), registrado em `DESIGN.md`; esta spec o registra em `DESIGN_SYSTEM.md`.
- Premissa: ampliação de fonte suportada até 200% (reversível; impacto: critério R6).
- ADR a escrever: "Ferramenta automatizada de acessibilidade do app" (fecha a pendência de `DESIGN.md`); aceito só com aprovação explícita do responsável. Dependência de desenvolvimento nova: justificar problema, alternativa e custo.
- Inconsistência a tratar: `DESIGN_SYSTEM.md` ainda sem o alvo de toque e `DESIGN.md` com paleta A DEFINIR (afeta R4).

## Abordagem
1. Escolher a ferramenta (avaliação curta de 2 ou 3 candidatas, ADR) e integrá-la à suíte de componente numa tela (fatia 1).
2. Rodar a auditoria nas telas das Fases 1 a 4 e gerar o relatório por severidade.
3. Corrigir nomes acessíveis, papéis e estados (R3) e foco/ordem de leitura.
4. Corrigir contraste nos dois temas (R4) e área tocável mínima por plataforma (R5).
5. Garantir fonte ampliada até 200% sem cortes (R6) e reduzir movimento (R7).
6. Aplicar animações discretas, feedback tátil e estado vazio padrão (R8, R9).
7. Executar o checklist manual com TalkBack e, se possível, VoiceOver e registrar a evidência (R10); atualizar `DESIGN.md`, `DESIGN_SYSTEM.md`, `QA.md`.

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: ADR e ferramenta automatizada integrada à suíte de componente, rodando em uma tela e falhando em uma violação proposital | R1 | Componente: verificação automatizada executa na tela piloto; teste que prova a falha com violação intencional (depois removida); ADR escrito | pendente |
| 2 | Auditoria completa e relatório por severidade | R2 | Verificação: relatório lista achados de todas as telas com severidade; componente: verificação roda nas telas principais | pendente |
| 3 | Nome acessível, papel, estado e ordem de foco; carregando e erro anunciados | R3, R5 (ordem de foco) | Componente: consultas por papel e nome em todas as telas; erro associado ao campo | pendente |
| 4 | Contraste AA e alvos de toque 44 pt/48 dp | R4, R5 | Componente: área tocável por plataforma, inclusive ícones pequenos; medição de contraste nos dois temas; registro em `DESIGN_SYSTEM.md` | pendente |
| 5 | Fonte ampliada (200%) e reduzir movimento | R6, R7 | Componente: renderização com escala de fonte 2.0 sem corte; preferência de reduzir movimento remove animações decorativas | pendente |
| 6 | Polimento: animações discretas, feedback tátil, estados vazios padronizados | R8, R9 | Componente: feedback visual e textual além do tátil; estado vazio no padrão do design system em todas as listas | pendente |
| 7 | Checklist manual com leitor de tela e fechamento do relatório | R10, R2 | Manual: TalkBack e (se possível) VoiceOver nos fluxos críticos, evidência sem dados pessoais; todos os achados corrigidos ou justificados | pendente |

## Arquivos previstos
- `apps/mobile/src/` — componentes e telas corrigidos, componentes de estado vazio, configuração da ferramenta (pastas `A DEFINIR`)
- `.docs/DESIGN.md` — fecha a pendência da ferramenta
- `.docs/DESIGN_SYSTEM.md` — alvo de toque e padrão de estado vazio
- `.docs/QA.md` — gate recomendado de auditoria e checklist de acessibilidade
- `.adrs/NNNN-ferramenta-de-acessibilidade-do-app.md`
- `.plans/0040-app-acessibilidade-polimento-plan.md` e relatório de auditoria no local de QA

## Testes
- Unitário: utilitários de tema e escala (se houver).
- Integração: não se aplica (sem API nem banco).
- E2E: Playwright não se aplica; E2E nativo é da 0041.
- Manual: testes de componente com a ferramenta de acessibilidade + checklist manual com TalkBack/VoiceOver, fonte a 200%, reduzir movimento, temas claro e escuro.

## Riscos e rollback
- Risco: a ferramenta cobre pouco no React Native → checklist manual obrigatório.
- Risco: muitos achados → priorizar por severidade; baixos justificados.
- Risco: aparelho com leitor de tela indisponível → registrar e usar emulador.
- Risco: correções de contraste esbarram na paleta `A DEFINIR` → medir os tokens vigentes e repetir se mudarem.
- Rollback: mudanças visuais e de acessibilidade isoladas por componente; reverter o PR (ou o commit da fatia) restaura o comportamento anterior; sem migration.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] ADR da ferramenta escrito; `DESIGN.md`, `DESIGN_SYSTEM.md` e `QA.md` atualizados
- [ ] Relatório de auditoria: cada achado corrigido ou justificado; checklist manual com evidência sem dados pessoais
- [ ] Nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Ferramenta automatizada de acessibilidade (escolha e ADR; versões e condições a conferir) | QA | Não (decidida na fatia 1; ADR só aceito com aprovação) | Bruno Lucildo |
| Paleta e tokens `A DEFINIR` em `DESIGN.md`: medir os vigentes? | contraste R4 | Não | Bruno Lucildo |
| Premissa: ampliação de fonte até 200% | R6 | Não | Bruno Lucildo |
