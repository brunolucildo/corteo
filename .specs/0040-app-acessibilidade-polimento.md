# 0040 — Acessibilidade e polimento do app

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-acessibilidade-polimento
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0031, 0034, 0036, 0037 e 0038; `.docs/DESIGN.md`, `DESIGN_SYSTEM.md`, `QA.md`

## 1. Escopo

### Dentro do escopo

- **Auditoria de acessibilidade** (alvo WCAG AA) de todas as telas do app, com ferramenta automatizada e checklist manual.
- **Correções** dos problemas encontrados (rótulos, contraste, foco, tamanho de toque, leitor de tela, texto ampliado).
- **Polimento visual**: animações discretas, feedback tátil nas ações principais e estados vazios consistentes.
- Respeito às preferências do sistema: **reduzir movimento**, tema claro e escuro e tamanho de fonte.
- Decisão e adoção da **ferramenta automatizada de acessibilidade** (pendência do `DESIGN.md`).

### Fora do escopo

- Novas funcionalidades e novos fluxos.
- Redesenho da identidade visual e dos tokens → decisão de `DESIGN.md` e `BRAND.md`.
- Acessibilidade da web administrativa → correções contínuas nas specs da web; auditoria própria é backlog.
- Desempenho e cache → 0039.
- Testes E2E nativos → 0041.

## 2. Contexto

Desde a Fase 1 as telas do app têm requisito de acessibilidade (rótulos, contraste, tema). Esta spec **fecha a dívida**: audita o conjunto completo, corrige o que falhou e adiciona o polimento escolhido pelo responsável (animações, feedback tátil e estados vazios).

A **ferramenta automatizada de acessibilidade** é uma pendência do `DESIGN.md`: a escolha entra no plano, com ADR. Nenhuma ferramenta substitui o **checklist manual** com leitor de tela (TalkBack e VoiceOver), que continua obrigatório.

Decisões compartilhadas: alvo WCAG AA; tema claro e escuro; alvo de toque conforme o design system; estados vazio, carregando e erro em todas as telas; nenhum dado pessoal em evidências.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Todos os usuários do app, em especial quem usa tecnologia assistiva |
| Decisão ou ação que muda | O app passa a ser utilizável por mais pessoas e a parecer acabado |
| Resultado esperado | Nenhuma violação AA conhecida nas telas principais e polimento consistente |
| Métrica de sucesso | Relatório de auditoria sem violações abertas de severidade alta e checklist manual aprovado |

## 4. Requisitos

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

## 5. Fluxos e estados

- **Caminho feliz:** medir → corrigir → remedir → registrar a evidência.
- **Vazio:** não se aplica.
- **Carregando:** indicadores anunciados ao leitor de tela.
- **Erro:** mensagens de erro anunciadas e associadas ao campo.
- **Sucesso parcial:** achados de severidade baixa podem ficar justificados e registrados.
- **Cancelamento/retry:** a auditoria se repete a cada mudança grande de tela (gate recomendado em `QA.md`).

## 6. Acceptance Criteria

- [ ] Given a ferramenta automatizada, When roda nas telas principais, Then não há violações de severidade alta abertas.
- [ ] Given os dois temas, When mede o contraste, Then atende AA.
- [ ] Given a fonte do sistema ampliada a 200%, When abre as telas principais, Then nada fica inacessível.
- [ ] Given "reduzir movimento", When navega, Then não há animações decorativas.
- [ ] Given o checklist manual com leitor de tela, When executado nos fluxos críticos, Then todos passam.
- [ ] Given a suíte de componente, When roda, Then passa com a verificação de acessibilidade integrada.

## 7. O que fazer

1. Escolher e integrar a ferramenta automatizada (ADR) e atualizar `DESIGN.md`, `QA.md` e `TESTING.md`.
2. Auditar todas as telas, produzir o relatório e corrigir os achados.
3. Aplicar o polimento (animações, feedback tátil, estados vazios) pelo design system.
4. Implementar o respeito às preferências do sistema.
5. Executar o checklist manual e registrar a evidência.

## 8. O que não fazer

- Não alterar regras de negócio nem fluxos.
- Não usar animação ou tato como única indicação.
- Não ignorar a preferência de "reduzir movimento".
- Não registrar dados pessoais nas evidências.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | Todas as telas de app das Fases 1 a 4 (0031, 0034, 0036, 0037 e 0038) | Executar depois delas |
| Risco | Ferramenta automatizada cobre pouco no React Native | Manter o checklist manual como obrigatório |
| Risco | Muitos achados | Priorizar por severidade; baixos justificados |
| Risco | Aparelho com leitor de tela indisponível | Registrar a limitação e usar emulador quando possível |

## 10. Resultado

- **Comando/verificação:** suíte de componente com verificação automatizada de acessibilidade e checklist manual do mobile (`QA.md` §5) com evidência.
- **Evidência esperada:** relatório de auditoria e testes verdes, sem dados pessoais.
- **Comportamento observável:** o app é navegável por leitor de tela, legível nos dois temas e com animações respeitosas.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): entram acessibilidade (auditoria e correções) e polimento visual | escopo | — | Bruno Lucildo |
| Ferramenta automatizada de acessibilidade | QA | Não (escolhida no plano, com ADR) | Bruno Lucildo |
| Direção visual e tokens (A DEFINIR em `DESIGN.md`) | aparência | Não | Bruno Lucildo |
| Premissa: limite de ampliação de fonte do sistema suportado de 200% | critério de pronto | Não | Bruno Lucildo |
| Decidido (2026-12-22): tamanho mínimo do alvo de toque de 44 x 44 pt no iOS e 48 x 48 dp no Android (R5); registrado em `DESIGN.md` (acessibilidade) e, ao implementar, em `DESIGN_SYSTEM.md` | critério do R5 | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R6 e critério alinhados à premissa de 200% (antes "limite definido no plano"); pergunta sobre o tamanho mínimo do alvo de toque, que o design system não define | Requisito não verificável; referência a valor inexistente |
| 2026-12-22 | R5: tamanho mínimo do alvo de toque definido (44 x 44 pt no iOS, 48 x 48 dp no Android) com critérios por plataforma; pergunta de §11 decidida | Decisão do responsável no quiz das perguntas abertas |
