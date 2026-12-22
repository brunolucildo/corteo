# Plano — E2E mobile, testes de contrato e homologação

- **Status:** rascunho
- **Slug:** 0041-app-e2e-homologacao
- **Spec:** `.specs/0041-app-e2e-homologacao.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência (`.plans/fase-4-app-experiencia-breakdown.md`)
- **Branch sugerida:** feat/0041-app-e2e-homologacao (a partir da branch da 0040)
- **Depende de (planos):** `0010-app-esqueleto-login`, `0015-app-agendar-cliente`, `0031-app-planos-cliente`, `0033-push-envio`, `0035-lgpd-direitos-titular`, `0037-app-admin-agenda`, `0038-app-admin-pendencias`, `0039-app-desempenho-cache`, `0040-app-acessibilidade-polimento`; roteiro cobre também 0032 e 0036
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Adotar a ferramenta de E2E mobile e alterar `RULES.md`, `AGENTS.md` e `TESTING.md` (exceção à regra do Playwright) exige aprovação explícita do responsável (`RULES.md` §2 regra 4, §5 e §8): tratada como pendência bloqueante deste plano para essa fatia

## Contexto
A regra fixa é E2E sempre com Playwright; o responsável registrou a exceção "app nativo só com testes de componente, E2E mobile decidido na Fase 4". A decisão tomada: adotar uma ferramenta de E2E mobile só para 2 ou 3 fluxos críticos (login, agendar, contratar plano). Esta spec também fecha a pendência de teste de contrato (cliente gerado × OpenAPI × API, `TESTING.md` §6) e entrega o roteiro de homologação nos três papéis em Android e iOS. Estado atual: nada implementado.

## Objetivo
Ferramenta de E2E mobile escolhida (ADR) e exceção documentada; três fluxos automatizados em emulador contra a API de teste; testes de contrato que falham quando o cliente gerado diverge da API; roteiro de homologação executado com relatório sem dados pessoais.

## Não-objetivos
- E2E da web e da API (continuam com Playwright em cada spec); cobrir todas as telas no E2E nativo.
- Testes de carga e de segurança ofensiva; acessibilidade e desempenho (0040, 0039).
- Publicação e testes de loja (0042).
- Ampliar o E2E automatizado além de login, agendar e contratar plano (o roteiro manual cobre o resto).

## Usuários e permissões
- Papéis de teste fictícios (cliente, barbeiro, administrador) criados por semente isolada; nenhum dado real de pessoas (`RULES.md` §7).
- A homologação é executada manualmente pelo responsável com o roteiro (premissa); evidências sem dados pessoais.
- Isolamento entre barbearias já provado nas specs anteriores; aqui a API de teste usa uma barbearia de teste por execução.

## Fluxos e estados
- Feliz: subir API de teste (adaptadores falsos de gateway e push) → subir emulador → rodar os três fluxos → registrar resultado.
- Carregando: esperas por estado, não por tempo fixo, com limite por espera (valor definido na fatia da ferramenta); estourado, falha com evidência.
- Erro: teste instável (investigar, não repetir às cegas), emulador indisponível, dados residuais; repetição limitada só para infraestrutura.
- Sucesso parcial: fluxo que passa em um sistema e falha no outro vira achado de homologação.

## Requisitos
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

## Contratos de dados
- Dados de teste recriados a cada execução (R5); nenhuma alteração de modelo de produção.
- Relatório de homologação e roteiro em `.docs/` ou pasta de QA definida na fatia 1 (premissa): falhas por severidade, correção, pendência; sem dados pessoais.
- Evidência de falha: captura e log sanitizado (R10).

## Integrações
- Ferramenta de E2E mobile (a escolher; candidatas a avaliar: ferramentas de fluxo declarativo e de teste em emulador compatíveis com Expo; custo e condições a conferir, nada assumido).
- API de teste com PostgreSQL real e adaptadores falsos de Mercado Pago (ADR 0015) e de Expo Push; cliente gerado (ADR 0011) para os testes de contrato.
- CI (GitHub Actions): rodar o emulador em CI gratuito pode não caber; então rodar localmente com comando documentado e registrar. iOS: hardware e conta podem faltar; registrar a limitação.

## Decisões e premissas
- Decisão (spec, 2026-12-22): 2 ou 3 fluxos críticos com ferramenta própria; roteiro manual inclui push, preferências, comunicados, confirmar/cancelar do administrador e exportação de dados.
- Premissa: fluxos críticos = login, agendar e contratar plano (reversível; impacto: escopo da suíte).
- ADR a escrever: "Ferramenta de E2E do app mobile" — `aceito` só com aprovação explícita; ao ser aceito, atualizar `RULES.md` (§2 regra 4), `AGENTS.md` (§4 item 4) e `TESTING.md` (§3) e remover a dívida de `QA.md` §6/`ARCHITECTURE.md` §11 na mesma mudança.
- Decisão técnica de contrato (a registrar no ADR ou em `TESTING.md`): como verificar OpenAPI × cliente gerado × API (`TESTING.md` §6 é `A DEFINIR`).
- Inconsistência: AGENTS.md/RULES.md dizem que trocar a ferramenta de E2E é pendência bloqueante; a exceção do mobile já prevê a decisão na Fase 4. Tratamos a adoção como aprovação explícita pendente, sem ampliar a exceção à web/API.

## Abordagem
1. Avaliar 2 ou 3 ferramentas (estabilidade, custo, suporte a Expo/React Native, emulador local), propor ao responsável e redigir o ADR (proposto).
2. Com aprovação explícita, atualizar `RULES.md`, `AGENTS.md`, `TESTING.md`, `QA.md` e `ARCHITECTURE.md`; criar o comando documentado e o ambiente de API de teste com semente isolada.
3. Implementar o fluxo "login" (caminho fino) e provar a repetibilidade (R2, R5).
4. Implementar os fluxos "agendar" e "contratar plano" com adaptador falso de pagamento.
5. Implementar os testes de contrato do cliente gerado contra a API (R6).
6. Redigir o roteiro de homologação (R7) incluindo os itens extras do roteiro manual, executar com o responsável e escrever o relatório (R8).
7. Configurar evidência de falhas e, se viável, CI.

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Decisão da ferramenta: avaliação, ADR (proposto) e, após aprovação explícita, atualização de `RULES.md`, `AGENTS.md`, `TESTING.md` | R1 | Verificação: documentos citam a ferramenta e o escopo da exceção; ADR criado; sem código de teste ainda | pendente |
| 2 | Caminho fino: ambiente de API de teste com semente isolada e fluxo E2E de login em emulador | R2, R5, R9, R10 | E2E mobile (nova ferramenta): login chega à tela inicial; duas execuções seguidas passam; falha gera captura e log sanitizado | pendente |
| 3 | Fluxo E2E "agendar" | R3, R5 | E2E mobile: serviço, profissional, horário, confirmar; verificação do agendamento Agendado pela API | pendente |
| 4 | Fluxo E2E "contratar plano" com adaptador falso de pagamento | R4, R5 | E2E mobile: contratar, simular pagamento, plano Ativo (assinatura Ativa pela API); idempotência do evento falso do gateway | pendente |
| 5 | Testes de contrato: cliente gerado × OpenAPI × API | R6 | Integração: mudança de contrato sem regenerar o cliente faz a suíte falhar; rotas e tipos do OpenAPI batem com respostas reais (PostgreSQL real) | pendente |
| 6 | Roteiro de homologação e relatório | R7, R8 | Manual: Android e iOS, três papéis, mais push (0033), preferências (0032), comunicados (0036), confirmar e cancelar do administrador (0037) e exportação de dados (0035); relatório com severidade e decisão por falha, sem dados pessoais | pendente |
| 7 | Comando local documentado e, se viável, CI | R9 | Verificação: o comando roda os três fluxos; CI documentado ou justificativa de não caber no plano gratuito | pendente |

## Arquivos previstos
- `apps/mobile/e2e/` (ou pasta definida no ADR) — fluxos E2E, configuração e utilitários de espera por estado
- `apps/api/test/` — ambiente de API de teste, semente isolada, adaptadores falsos, testes de contrato
- `.adrs/NNNN-ferramenta-e2e-mobile.md`
- `.docs/TESTING.md`, `.docs/QA.md`, `.docs/ARCHITECTURE.md` — exceção, comando e dívidas atualizados
- `RULES.md` e `AGENTS.md` — só após aprovação explícita (RULES §2 regra 4)
- `.docs/` ou pasta de QA — roteiro e relatório de homologação
- `.plans/0041-app-e2e-homologacao-plan.md`

## Testes
- Unitário: utilitários de espera e de semente (se houver).
- Integração: contrato cliente gerado × OpenAPI × API; PostgreSQL real em contêiner; adaptadores falsos de gateway e push.
- E2E: E2E mobile (ferramenta do ADR) para login, agendar e contratar plano; Playwright continua para web e API.
- Manual: homologação completa pelo responsável em Android e iOS (iOS conforme hardware e conta), com roteiro e relatório sem dados pessoais.

## Riscos e rollback
- Risco: ferramenta instável ou lenta no emulador → poucos fluxos, esperas por estado, avaliação prévia.
- Risco: iOS indisponível → registrar a limitação e homologar o possível.
- Risco: CI gratuito não comporta emulador → comando local documentado.
- Risco: ampliar a exceção por conveniência → regra fixa preservada; ferramenta só para mobile e 2 ou 3 fluxos.
- Rollback: ADR não aceito mantém a exceção atual; documentos revertidos junto com o PR; a suíte E2E mobile é isolada e removível sem afetar o app; sem migration.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] ADR da ferramenta aceito pelo responsável e `RULES.md`, `AGENTS.md`, `TESTING.md` atualizados na mesma mudança
- [ ] Três fluxos E2E passando duas vezes seguidas; teste de contrato falha com contrato divergente
- [ ] Relatório de homologação sem dados pessoais, com decisão por falha
- [ ] Nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Aprovação explícita da ferramenta de E2E mobile e da atualização de `RULES.md`, `AGENTS.md` e `TESTING.md` (RULES §2 regra 4) | fatia 1; custo e condições a conferir | Sim, para a fatia 1 em diante | Bruno Lucildo |
| Premissas: fluxos críticos e homologação manual pelo responsável; local do roteiro e do relatório | processo | Não | Bruno Lucildo |
| Cabeçalho "Relacionados" da spec não lista 0032 e 0036 (registro da spec; ordem já cobre) | rastreabilidade | Não | Bruno Lucildo |
