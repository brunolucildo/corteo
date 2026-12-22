# 0041 — E2E do app e homologação

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-e2e-homologacao
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0010, 0015, 0031, 0033, 0035, 0037, 0038, 0039 e 0040; `.docs/TESTING.md`, `QA.md`, `RULES.md`

## 1. Escopo

### Dentro do escopo

- **Ferramenta de E2E do app nativo**, escolhida e registrada (ADR), com **exceção formal** à regra de Playwright documentada.
- **Fluxos críticos** automatizados em emulador: login, agendar e contratar plano (e, se couber, cancelar).
- **Testes de integração** entre o app e a API usando o cliente gerado, que também **verificam a coerência entre o OpenAPI e a API** (pendência de `TESTING.md`).
- **Roteiro de homologação** de ponta a ponta nos três papéis, em Android e iOS, com registro de evidências e relatório.
- Execução dos testes em CI quando viável com plano gratuito (a conferir).

### Fora do escopo

- E2E da web e da API → continuam com Playwright em cada spec.
- Testes de carga e de segurança ofensiva → backlog.
- Acessibilidade e desempenho → 0040 e 0039.
- Publicação nas lojas e testes de loja → 0042.
- Cobertura E2E de todas as telas (só os fluxos críticos).

## 2. Contexto

As regras fixas do projeto dizem **E2E sempre com Playwright**. O responsável registrou uma **exceção**: o app nativo só tem testes de componente por ora, e o E2E mobile seria decidido na Fase 4. A decisão tomada: **adotar uma ferramenta de E2E mobile para 2 ou 3 fluxos críticos**, escolhida no plano com ADR. Esta spec **atualiza a exceção** em `RULES.md`, `AGENTS.md` e `TESTING.md` para refletir a ferramenta.

A **homologação** é a validação do conjunto antes de qualquer distribuição: um roteiro executado pelas três perspectivas (cliente, barbeiro, administrador) em Android e iOS. Também aqui se resolve a pendência de **verificar que o cliente gerado e o OpenAPI continuam coerentes com a API**.

Decisões compartilhadas: nenhum dado real de pessoas em testes; evidências sem dados pessoais; banco real nos testes de integração; adaptadores falsos de gateway e push.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Responsável pelo projeto (qualidade) e, indiretamente, todos os usuários |
| Decisão ou ação que muda | A liberação do app passa a depender de evidência, não de impressão |
| Resultado esperado | Fluxos críticos protegidos por teste automático e conjunto validado ponta a ponta |
| Métrica de sucesso | Os fluxos críticos passam no emulador e o relatório de homologação não tem pendência bloqueante |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | A ferramenta de E2E mobile é escolhida no plano com ADR, e a exceção à regra do Playwright é atualizada em `RULES.md`, `AGENTS.md` e `TESTING.md` | Must | Given os documentos, When consulta, Then citam a ferramenta e o escopo da exceção |
| R2 | O fluxo "login" roda em emulador contra a API de teste e passa | Must | Given um usuário de teste, When o teste roda, Then entra e chega à tela inicial |
| R3 | O fluxo "agendar" roda em emulador: escolher serviço, profissional e horário e confirmar, verificando o agendamento na API | Must | Given um cliente de teste, When o teste roda, Then o agendamento existe com status Agendado |
| R4 | O fluxo "contratar plano" roda em emulador com o adaptador falso de pagamento: contratar, simular o pagamento e ver o plano Ativo | Must | Given o adaptador falso, When o teste roda, Then a assinatura fica Ativa |
| R5 | Os testes usam dados de teste isolados, recriados a cada execução, e nenhum dado real | Must | Given duas execuções seguidas, When rodam, Then ambas passam sem depender uma da outra |
| R6 | Testes de integração entre o cliente gerado e a API verificam que as rotas e os tipos do OpenAPI correspondem ao comportamento real | Must | Given uma mudança de contrato sem regenerar o cliente, When a suíte roda, Then falha |
| R7 | O roteiro de homologação cobre os fluxos dos três papéis em Android e iOS (cliente: agendar, cancelar, contratar, perfil, exclusão; barbeiro: agenda, atendimento, comissão; administrador: agenda, pendências, dashboard) e também, no roteiro manual, o recebimento de push e o toque que abre a tela certa (0033), as preferências de notificação (0032), os comunicados (0036), confirmar e cancelar agendamento pelo administrador (0037) e a exportação de dados do titular (0035), sem ampliar o E2E automatizado, que segue nos fluxos críticos dos R2 a R4 | Must | Given o roteiro, When executado, Then cada item tem resultado e evidência; Given o roteiro, When confere a cobertura, Then constam push, preferências, comunicados, confirmar e cancelar do administrador e a exportação de dados; Given a suíte automatizada, When lista os fluxos, Then são só login, agendar e contratar plano |
| R8 | O relatório de homologação lista falhas por severidade, o que foi corrigido e o que ficou pendente, sem dados pessoais | Must | Given o relatório, When consulta, Then não há dado pessoal e há decisão para cada falha |
| R9 | A suíte E2E mobile roda localmente por um comando documentado e, quando viável, em CI | Should | Given o comando, When executa, Then roda os três fluxos |
| R10 | Falhas de teste produzem evidência (captura e registro) sem dados pessoais | Should | Given um teste falho, When consulta o resultado, Then há captura e log sanitizado |

## 5. Fluxos e estados

- **Caminho feliz:** subir a API de teste → subir o emulador → rodar os fluxos → registrar o resultado.
- **Vazio:** não se aplica.
- **Carregando:** esperas explícitas por estado, não por tempo fixo, com tempo máximo por espera (valor no plano); estourado o limite, o teste falha com evidência.
- **Erro:** teste instável (investigado, não repetido às cegas), emulador indisponível, dados residuais.
- **Sucesso parcial:** fluxo que passa em um sistema e falha no outro vira achado de homologação.
- **Cancelamento/retry:** repetição limitada só para infraestrutura, nunca para mascarar falha de comportamento.

## 6. Acceptance Criteria

- [ ] Given o emulador, When roda a suíte E2E mobile, Then login, agendar e contratar plano passam.
- [ ] Given duas execuções seguidas, When rodam, Then não há dependência entre elas.
- [ ] Given uma mudança no contrato da API, When o cliente não é regenerado, Then os testes de integração falham.
- [ ] Given o roteiro de homologação, When executado em Android e iOS (quando possível), Then todos os itens têm evidência.
- [ ] Given `RULES.md`, `AGENTS.md` e `TESTING.md`, When consulta, Then a exceção registra a ferramenta escolhida.

## 7. O que fazer

1. Avaliar as opções de ferramenta de E2E mobile e registrar a escolha em ADR (condições a conferir antes).
2. Atualizar `RULES.md`, `AGENTS.md`, `TESTING.md` e `QA.md` com a exceção e o comando.
3. Implementar os três fluxos, a preparação e a limpeza de dados de teste, e o comando de execução.
4. Criar os testes de integração do cliente gerado contra a API.
5. Montar o roteiro de homologação, executá-lo e produzir o relatório com evidências.

## 8. O que não fazer

- Não automatizar todas as telas.
- Não usar dados reais de pessoas.
- Não esconder instabilidade com repetições.
- Não substituir o Playwright da web e da API.
- Não registrar dados pessoais em evidências.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | Todas as telas críticas das Fases 1 a 4 | Executar depois delas |
| Risco | Ferramenta E2E mobile instável ou lenta no emulador | Poucos fluxos e esperas por estado; avaliar antes de adotar |
| Risco | iOS indisponível para homologação (hardware e conta) | Registrar a limitação e homologar iOS no que for possível |
| Risco | Rodar emulador em CI gratuito pode não caber | Rodar localmente e documentar; CI quando viável |
| Risco | Spec grande | Mantida por ser o fechamento de qualidade; o `refine-spec` pode separar E2E de homologação |

## 10. Resultado

- **Comando/verificação:** comando documentado da suíte E2E mobile, testes de integração do contrato e relatório de homologação.
- **Evidência esperada:** suíte verde nos três fluxos e relatório sem pendência bloqueante, sem dados pessoais.
- **Comportamento observável:** os fluxos críticos do app são verificados automaticamente e o conjunto é homologado ponta a ponta.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): adotar ferramenta de E2E mobile só para 2 ou 3 fluxos críticos | regras de teste | — | Bruno Lucildo |
| Ferramenta de E2E mobile e custo ou condições (a conferir) | viabilidade | Não (decidida no plano, com ADR; o ADR só passa a aceito com a aprovação explícita do responsável, `RULES.md` §5) | Bruno Lucildo |
| Decidido (2026-12-22): o roteiro manual de homologação (R7) inclui push, preferências de notificação, comunicados, confirmar e cancelar do administrador e exportação de dados; o E2E automatizado segue só nos 2 ou 3 fluxos críticos | cobertura da homologação | — | Bruno Lucildo |
| Registro: o cabeçalho "Relacionados" desta spec não lista a 0032 nem a 0036, que o roteiro agora cobre; a ordem do mapa já as coloca antes (0036 depende de 0032 e 0033), então a ordem de execução não muda e não foram alteradas dependências | mapa de dependências | Não | Bruno Lucildo |
| Premissa: o roteiro de homologação e o relatório ficam em `.docs/` ou na pasta de QA definida no plano, sem dados pessoais | processo | Não | Bruno Lucildo |
| Premissa: os fluxos críticos são login, agendar e contratar plano | escopo | Não | Bruno Lucildo |
| Premissa: a homologação é executada manualmente pelo responsável, com o roteiro | processo | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | Tempo máximo nas esperas dos testes; ADR da ferramenta condicionado à aprovação do responsável; perguntas sobre a cobertura do roteiro (R7) e o local do relatório. Divisão da spec (E2E e homologação) não feita, por mudar o mapa | Falha de espera sem limite; regra do ADR; lacuna do roteiro |
| 2026-12-22 | R7: roteiro manual passa a incluir push, preferências, comunicados, confirmar e cancelar do administrador e exportação de dados (decidido), com critério de cobertura; E2E automatizado inalterado; pergunta de §11 decidida e registro sobre as dependências 0032 e 0036 | Decisão do responsável no quiz das perguntas abertas |
