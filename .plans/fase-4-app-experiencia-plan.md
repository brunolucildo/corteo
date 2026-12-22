# Plano de fase — Fase 4: Aplicativo e experiência

- **Status:** rascunho
- **Fase:** 4 de 5 (fora do MVP)
- **Mapa:** `.plans/fase-4-app-experiencia-breakdown.md`
- **Data:** 2026-12-22

## 1. Objetivo e resultado observável

Levar o app (Android e iOS) do básico do MVP a um produto completo: push, perfil e preferências, comunicados, direitos do titular (LGPD), administrador no app, desempenho, acessibilidade, E2E mobile, homologação e preparo para as lojas (**sem publicar**).

**Resultado observável:**
- Push chega no aparelho respeitando preferências por categoria; links profundos abrem a tela certa.
- Cliente edita perfil, pede exclusão (carência de 7 dias, anonimização por job) e exporta seus dados.
- Administrador usa agenda, dashboard, pendências e registro manual no app.
- E2E mobile de 2 ou 3 fluxos críticos (login, agendar, contratar plano) e roteiro de homologação executado.
- Builds de produção e checklist das lojas prontos.

## 2. Pré-requisitos

- MVP concluído (Fases 1 a 3, critério de saída verificado).
- Specs 0032–0042 refinadas e promovidas a `pronta`.
- **Condições de Expo Notifications, FCM e APNs conferidas** antes do plano da 0033 (§6).
- Condições do serviço de build/distribuição e requisitos atuais das lojas conferidos antes do plano da 0042 (não bloqueante).
- Atualizar a 0037 para o administrador no app (a 0010 R7 é atualizada: decidido) e o texto de push na 0010.

## 3. Ordem de execução

Sequência do mapa, um PR por spec, branches encadeadas, nunca merge automático.

| Ordem | Spec | Plano individual | Depende de | Tamanho | Status do plano |
| --- | --- | --- | --- | --- | --- |
| 1 | 0032 `notificacoes-preferencias` | `0032-notificacoes-preferencias-plan.md` | 0010, 0020 | M | a gerar |
| 2 | 0033 `push-envio` | `0033-push-envio-plan.md` | 0020, 0025, 0032 | G | a gerar — **bloqueada por pergunta** |
| 3 | 0034 `app-perfil-cliente` | `0034-app-perfil-cliente-plan.md` | 0009, 0016, 0032 | M | a gerar |
| 4 | 0035 `lgpd-direitos-titular` | `0035-lgpd-direitos-titular-plan.md` | 0003, 0009, 0034 | G | a gerar |
| 5 | 0036 `comunicados-barbearia` | `0036-comunicados-barbearia-plan.md` | 0002, 0020, 0032, 0033 | M | a gerar |
| 6 | 0037 `app-admin-agenda` | `0037-app-admin-agenda-plan.md` | 0010, 0014, 0019, 0028, 0033 | G | a gerar |
| 7 | 0038 `app-admin-pendencias` | `0038-app-admin-pendencias-plan.md` | 0017, 0023, 0026, 0037 | G | a gerar |
| 8 | 0039 `app-desempenho-cache` | `0039-app-desempenho-cache-plan.md` | 0016, 0018, 0031, 0034, 0037 | M | a gerar |
| 9 | 0040 `app-acessibilidade-polimento` | `0040-app-acessibilidade-polimento-plan.md` | 0031, 0034, 0036, 0037, 0038 | M | a gerar |
| 10 | 0041 `app-e2e-homologacao` | `0041-app-e2e-homologacao-plan.md` | 0010, 0015, 0031, 0033, 0035, 0037–0040 | G | a gerar |
| 11 | 0042 `app-preparo-lojas` | `0042-app-preparo-lojas-plan.md` | 0035, 0040, 0041 | M | a gerar |

### Marcos

| Marco | Após | Verificação |
| --- | --- | --- |
| M4.1 — push funcionando | 0032 + 0033 | notificação no aparelho (Android; iOS conforme condições), respeitando preferências |
| M4.2 — perfil e LGPD | 0034 + 0035 | exclusão com carência, anonimização e exportação verificadas |
| M4.3 — administrador no app | 0036 a 0038 | agenda, dashboard, solicitações e registro manual no app |
| M4.4 — experiência | 0039 + 0040 | desempenho medido; auditoria de acessibilidade corrigida |
| M4.5 — homologação | 0041 | E2E mobile verde; roteiro de homologação (push, preferências, comunicados, admin, exportação) executado |
| M4.6 — pronto para lojas | 0042 | builds de produção, textos legais finais e checklist; **nada publicado** |

## 4. Gates da fase

`QA.md` §3 (lint, tipos, build, E2E Playwright para web e API). **E2E mobile:** a ferramenta é escolhida na 0041, com ADR e atualização da exceção em `RULES.md`, `AGENTS.md` e `TESTING.md`; até lá, apenas testes de componente e checklist manual `QA.md` §5 (Android e iOS, tema claro e escuro, estados, push). Alvo de toque 44 pt (iOS) e 48 dp (Android). Ferramenta de acessibilidade decidida na 0040. Comandos: os registrados pela 0001.

## 5. Decisões e ADRs a registrar

| Decisão | Onde |
| --- | --- |
| Condições e escolha de Expo/FCM/APNs; registro do dispositivo e job de envio | 0033 (+ `INTEGRATIONS.md`) |
| Ferramenta de E2E mobile e atualização da exceção de Playwright | 0041 (ADR; confirmação explícita) |
| Ferramenta de acessibilidade automatizada | 0040 (ADR; fecha pendência de `DESIGN.md`) |
| Anonimização, carência de 7 dias e exportação (ADR 0014 já existe) | 0035 |
| Estratégia de cache e uso offline de leitura | 0039 |
| Distribuição do app, build e distribuição interna | 0042 (`INFRASTRUCTURE.md` §8) |
| Textos legais finais (termos e privacidade) | 0042; validação jurídica fica como pendência de documentação |

## 6. Perguntas bloqueantes abertas

| Pergunta | Spec | Quando resolver |
| --- | --- | --- |
| **Condições do Expo Notifications, FCM e APNs:** contas e credenciais, limites gratuitos e exigências do iOS (fato a conferir, não presumir) | 0033 | **antes de planejar a 0033**; 0032 pode andar antes; 0036 e 0037 dependem da 0033 |

Não bloqueantes: condições de build/lojas (antes do plano da 0042); validação jurídica (0035, 0042); ponto de entrada das preferências do barbeiro (0032). Decididas: exclusão de barbeiro bloqueada com 409; cobranças em aberto bloqueiam a exclusão do cliente. **Publicar nas lojas continua A DEFINIR** (contas pagas; fora do orçamento) e não faz parte da fase. Nova bloqueante: parar tudo.

## 7. Riscos e mitigação

| Risco | Mitigação |
| --- | --- |
| Push no iOS exige conta paga de desenvolvedor (a conferir) | conferir antes; se inviável, decisão do responsável (pendência bloqueante), entregar Android |
| Falta de aparelho/emulador iOS | checklist com o que existir; registrar o que não foi testado |
| E2E mobile frágil e custoso | só 2 ou 3 fluxos críticos; ferramenta escolhida com ADR |
| LGPD: anonimização incorreta | testes de integração; histórico e financeiro mantidos sem identificar |
| Dado sensível em push | texto fixo, sem dado pessoal |
| Specs grandes (0033, 0035, 0037, 0038, 0041) | fatias pequenas; dividir no plano |
| Escopo de acessibilidade | auditoria só do app; web fora |

## 8. Critério de saída

- [ ] Specs 0032–0042 com PR mesclado; planos individuais em `concluído`.
- [ ] CI verde; E2E mobile dos fluxos críticos verde.
- [ ] Push validado (plataformas permitidas pelas condições conferidas), com preferências respeitadas.
- [ ] Exclusão com carência, anonimização e exportação testadas.
- [ ] Roteiro de homologação executado com evidência (`QA.md` §7).
- [ ] Builds de produção e checklist das lojas prontos; nada publicado sem decisão do responsável.

**Atualizar em `.docs/` ao fechar:** `TESTING.md`, `RULES.md` e `AGENTS.md` (exceção de E2E mobile), `DESIGN.md` (acessibilidade), `INFRASTRUCTURE.md` §8, `INTEGRATIONS.md` (push), `COMPLIANCE.md` (LGPD, termos), `QA.md`, `ROADMAP.md` (publicação A DEFINIR) e a 0010 (administrador no app).
