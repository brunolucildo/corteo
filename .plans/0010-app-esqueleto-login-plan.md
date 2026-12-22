# Plano — Esqueleto do app mobile com login

- **Status:** rascunho
- **Slug:** app-esqueleto-login
- **Spec:** `.specs/0010-app-esqueleto-login.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação (última spec da fase; mapa em `.plans/fase-1-fundacao-breakdown.md`)
- **Branch sugerida:** feat/0010-app-esqueleto-login
- **Depende de (planos):** 0001-plataforma-esqueleto-plan, 0003-identidade-login-plan, 0005-identidade-vinculos-papeis-plan (os arquivos desses planos são escritos por outros agentes)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: comandos dos gates de `QA.md` ainda "A DEFINIR" até a 0001; validação do Advisor pendente (ver Perguntas abertas).

## Contexto
O app mobile único (clientes e barbeiros) ainda não existe. Esta spec cria `apps/mobile` com cadastro, login, entrada na barbearia por código e tela inicial por papel, e valida cedo que o cliente OpenAPI gerado (0001) funciona no React Native e que o cabeçalho `X-Barbearia` (0005) chega correto. Todas as telas das Fases 2 a 4 crescem sobre este esqueleto.

## Objetivo
Uma pessoa instala o app (Android e iOS, aparelho ou emulador), cria a conta, entra, informa o código da barbearia, vê o nome da barbearia e o seu papel e sai; a sessão sobrevive ao fechamento do app.

## Não-objetivos
Agendamento, agenda do barbeiro, planos, perfil e push; recuperação de senha no app; deep link; experiência do administrador no app (0037); build de lojas e EAS (Fase 4); identidade visual própria da marca; E2E nativo (só testes de componente).

## Usuários e permissões
Cliente e barbeiro (experiência no app). Administrador: vê orientação para usar a web (R7) até a 0037, que a substitui. A conta é global; o papel vem do vínculo; todas as chamadas de negócio enviam `X-Barbearia` da barbearia ativa (ADR 0005). Tokens só no armazenamento seguro do dispositivo.

## Fluxos e estados
- **Caminho feliz:** cadastrar → logar → informar o código → tela inicial da barbearia → sair.
- **Vazio:** conta sem vínculo vê "Informe o código da sua barbearia".
- **Carregando:** indicadores nas ações; botões bloqueados durante o envio.
- **Erro:** validação por campo, credenciais inválidas, código "não encontrada" (mensagem única), sem rede com "Tentar novamente", sessão expirada → login.
- **Sucesso parcial:** conta criada mas falha antes do login → login normal.
- **Cancelamento/retry:** voltar sem perder o digitado; repetir ações após falha de rede.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O projeto `apps/mobile` roda em Android e iOS e consome o cliente gerado de `packages/` | Must | Given o ambiente de desenvolvimento, When sobe o app, Then abre a tela de login e chama a API por função tipada |
| R2 | Cadastro de conta com nome, e-mail, senha e aceite dos termos | Must | Given dados válidos, When cadastra, Then a conta é criada e a pessoa segue para o login ou entra direto |
| R3 | Login e logout, com tokens guardados em armazenamento seguro do dispositivo | Must | Given login, When fecha e reabre o app, Then a sessão continua; When sai, Then os tokens são removidos |
| R4 | Renovação transparente da sessão; refresh inválido leva ao login | Must | Given token de acesso expirado, When faz uma chamada, Then o app renova e repete; Given refresh recusado, Then vai ao login |
| R5 | Entrada na barbearia por código digitado | Must | Given código válido, When informa, Then passa a ter vínculo de cliente; Given inválido, Then vê mensagem única de "não encontrada" |
| R6 | Escolha da barbearia ativa quando há mais de um vínculo; todas as chamadas enviam a barbearia escolhida | Must | Given dois vínculos, When troca de barbearia, Then as chamadas seguintes usam a nova |
| R7 | Tela inicial mostra nome da barbearia e o papel (cliente ou barbeiro); papéis sem experiência no app mostram mensagem adequada | Must | Given vínculo de administrador, When abre o app, Then vê orientação para usar a web (até a 0037, que passa a entregar a navegação do administrador no app) |
| R8 | Tema claro e escuro, estados vazio, carregando e erro, e acessibilidade nos termos do alvo WCAG AA (rótulos de acessibilidade nos controles, contraste e alvo de toque mínimo de 44 x 44 pt no iOS e 48 x 48 dp no Android) | Should | Given tema escuro no sistema, When abre o app, Then usa o tema escuro; Given um controle interativo, When inspeciona em teste de componente, Then tem rótulo de acessibilidade; Given um botão, When o teste de componente mede a área tocável, Then atende 44 x 44 pt (iOS) e 48 x 48 dp (Android) |
| R9 | Testes de componente cobrem as telas e os estados principais | Must | Given a suíte, When roda, Then passa localmente |
| R10 | Nenhum dado pessoal, senha ou token aparece em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados pessoais |

## Contratos de dados
Sem tabelas novas (o app não tem banco local). Consome: cadastro e login (0003), `POST` de entrada por código e consulta dos próprios vínculos (0005 R5 e R13), tudo pelo cliente gerado. Estado local: par de tokens (armazenamento seguro), barbearia ativa (preferência não sensível), tema. **PII:** nome e e-mail só em memória de tela; senha nunca persistida; retenção local = até o logout.

## Integrações
API própria via cliente gerado (`packages/`), timeout curto com retry só em leitura idempotente; renovação do token com fila única (várias chamadas simultâneas aguardam o mesmo refresh). Falha: sem rede → estado de erro com "Tentar novamente"; refresh recusado → limpa tokens e vai ao login. Sem integração de terceiros nesta spec.

## Decisões e premissas
- Decisão (spec): tokens no armazenamento seguro da plataforma; escolhas de navegação, armazenamento seguro e runner de testes de componente entram em ADR.
- Decisão (mapa): identidade visual neutra (tokens do design system); cliente gerado compartilhado em `packages/`.
- Premissa (reversível): após o cadastro, o app faz login automático com as credenciais digitadas (R2 admite as duas formas); impacto: só a navegação inicial.
- Premissa (reversível): bibliotecas candidatas Expo Router, `expo-secure-store`, Jest com `@testing-library/react-native`; impacto: dependências do mobile; confirmar antes de adicionar (spec §11).
- Dúvida em aberto: como verificar o iOS sem macOS (serviço de build e custos a conferir) — não bloqueante.
- Dúvida em aberto: paleta com contraste conferido (A DEFINIR em `DESIGN.md`) — não bloqueante.

## Abordagem
1. Criar o workspace `apps/mobile` (Expo, TypeScript, NativeWind) e ligá-lo ao pnpm workspace e ao cliente gerado.
2. Implementar o cliente HTTP do app: injeção do `Authorization` e do `X-Barbearia`, renovação com fila única e tratamento de `problem+json`.
3. Implementar o armazenamento seguro de tokens e a máquina de estados de sessão (sem sessão, autenticado sem vínculo, autenticado com barbearia ativa).
4. Montar as telas de cadastro, login, código, escolha de barbearia e início por papel, com tokens neutros de tema claro e escuro.
5. Escrever os testes de componente por tela e estado, o teste de área tocável e o de ausência de dados pessoais em log.
6. Executar o checklist manual de `QA.md` §5 (mobile) e registrar a evidência; atualizar `QA.md` e `DEVELOPMENT.md` com os comandos do mobile; escrever o ADR.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: `apps/mobile` sobe, abre o login e chama uma função tipada do cliente gerado (ex.: saúde da API), com o runner de componente configurado | R1, R9 | Componente: a tela de login renderiza; integração leve: a função tipada é chamada com a base URL configurada; gate de tipos e lint (comandos A DEFINIR na 0001) | pendente |
| 2 | Sessão: login, logout, armazenamento seguro, renovação transparente | R3, R4, R10 | Componente: login válido/ inválido, sair remove tokens, sessão persiste ao remontar; unitário: fila única de refresh, refresh recusado → login; teste de log sem PII | pendente |
| 3 | Cadastro com aceite dos termos e login automático | R2, R10 | Componente: validação por campo, termos obrigatórios, sucesso parcial → login normal | pendente |
| 4 | Entrada por código e vazio "sem vínculo" | R5 | Componente: código válido cria vínculo e segue; inválido mostra mensagem única; estado vazio | pendente |
| 5 | Escolha da barbearia ativa e cabeçalho em todas as chamadas | R6 | Unitário: o cliente HTTP envia `X-Barbearia` da barbearia ativa; componente: trocar muda os dados exibidos | pendente |
| 6 | Início por papel (cliente, barbeiro, administrador→web) | R7 | Componente: nome da barbearia e papel; mensagem do administrador | pendente |
| 7 | Tema, estados, acessibilidade e fechamento (checklist manual, docs, ADR) | R8, R9, R10 | Componente: tema escuro, rótulos, área tocável 44 pt/48 dp; manual: checklist `QA.md` §5 em Android e iOS (quando possível); E2E nativo fora do escopo | pendente |

## Arquivos previstos
- `apps/mobile/` (`app/` rotas, `src/api`, `src/sessao`, `src/telas`, `src/tema`, config Expo e NativeWind) — o app
- `packages/<cliente-api>` — consumido; ajuste só se o cliente gerado falhar no React Native (então ADR e devolução ao `breakdown-specs`)
- `pnpm-workspace.yaml`, `package.json` raiz — incluir o workspace
- `.docs/QA.md`, `.docs/DEVELOPMENT.md`, `.docs/DESIGN.md` (se precisar) — comandos e escolhas do mobile
- `.adrs/NNNN-app-mobile-navegacao-armazenamento-testes.md` — escolhas do mobile

## Testes
- Unitário: cliente HTTP (cabeçalhos, refresh com fila única), máquina de sessão.
- Integração: chamada tipada contra a API local (login real em ambiente de desenvolvimento) — sem E2E.
- E2E: nenhum (exceção registrada: só teste de componente; E2E mobile na Fase 4). O E2E Playwright da web/API não muda nesta spec.
- Manual: checklist mobile de `QA.md` §5 (Android, iOS quando possível, temas, estados) com evidência no modelo de `QA.md` §7.

## Riscos e rollback
- Risco: cliente OpenAPI incompatível com o React Native → validar na fatia 1; se falhar, ADR e devolver ao `breakdown-specs`.
- Risco: iOS indisponível (sem macOS) → registrar a limitação, testar Android e simulador quando possível.
- Risco: token fora do armazenamento seguro → teste de remoção no logout e revisão da fatia 2.
- Rollback: a spec só adiciona `apps/mobile` (e dependências do mobile); reverter o PR remove o app sem tocar a API nem a web.

## Critério de pronto
- [ ] Critérios de aceite R1–R10 e os 6 critérios da §6 da spec verificados.
- [ ] Suíte de componente passando; gates de `QA.md` §3 (lint/formatação, lint+tipos+build, E2E) passando com os comandos da 0001.
- [ ] Checklist manual do mobile executado e evidência registrada (sem dados pessoais).
- [ ] `QA.md` e `DEVELOPMENT.md` com os comandos do mobile; ADR do mobile criado.
- [ ] Nenhum dado pessoal, senha ou token em log.
- [ ] Nenhuma pergunta bloqueante aberta; status do plano promovido pelo responsável/Advisor.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; status só passa a `pronto para implementar` com ela | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` estão "A DEFINIR" até a 0001 criá-los | gates e CI | Sim (para implementar, até a 0001) | Bruno Lucildo |
| Bibliotecas de navegação, armazenamento seguro e testes de componente (dependências do mobile) | ADR e `package.json` | Não (confirmar antes de adicionar) | Bruno Lucildo |
| Como rodar no iOS sem macOS e custos do plano gratuito (a conferir no provedor) | verificação em iOS | Não | Bruno Lucildo |
| Paleta com contraste conferido | acessibilidade | Não | Bruno Lucildo |
