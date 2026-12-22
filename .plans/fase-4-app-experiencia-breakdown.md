# Breakdown — Fase 4: Aplicativo e experiência

- **Épico:** fase-4-app-experiencia
- **Data:** 2026-12-22
- **Status:** specs criadas (11 em rascunho; 1 pergunta bloqueante: condições de push, na 0033)
- **Prompt original:** "Fase 4 — Aplicativo e experiência: finalização dos aplicativos Android e iOS, notificações push, otimizações de experiência, publicação nas lojas, testes de integração e homologação" (`.docs/ROADMAP.md`; publicação nas lojas A DEFINIR), com o contexto inicial §4.1 (Início, Perfil), §4.2, §4.3 (notificações push), §7 e §9, e as pendências `INFRASTRUCTURE.md` (distribuição), `TESTING.md` (E2E mobile) e `DESIGN.md` (acessibilidade).

## 1. Objetivo

Levar o app (Android e iOS) do "básico" do MVP a um produto completo: push, perfil e preferências, comunicados, direitos do titular (LGPD), administrador no app, desempenho, acessibilidade, E2E mobile, homologação e preparo para as lojas. **Fora do MVP.** Depende das Fases 1 a 3.

## 2. Decisões compartilhadas

| Decisão | Valor | Origem |
| --- | --- | --- |
| Decisões das Fases 1 a 3 | `/v1`, `problem+json`, `X-Barbearia`, paginação, dinheiro em centavos, RLS por transação, auditoria, três papéis, eventos por tabela e job, SSE, logs sem dados pessoais | mapas anteriores |
| Distribuição | **preparar tudo para as lojas, sem publicar**; builds de produção e distribuição interna de teste; publicação é decisão futura (contas das lojas fora do orçamento gratuito) | usuário, 2026-12-22 |
| E2E do app nativo | **adotar uma ferramenta de E2E mobile só para 2 ou 3 fluxos críticos** (login, agendar, contratar plano); ferramenta e ADR no plano; exceção atualizada em `RULES.md`, `AGENTS.md` e `TESTING.md` | usuário, 2026-12-22 |
| Push | todos os tipos de aviso que já existem no app viram push, **respeitando as preferências do usuário** (por categoria); texto fixo, sem dado sensível; envio por job | usuário, 2026-12-22 |
| Administrador no app | agenda geral e dashboard em leitura; confirmar e cancelar agendamentos; aprovar ou recusar solicitações (reagendamento e alteração de plano); ver inadimplentes e registrar pagamento manual | usuário, 2026-12-22 |
| Comunicados | texto com título, público (clientes, barbeiros ou todos) e período; apresentação da barbearia com nome, descrição, endereço, horário e contato; **sem imagens** | usuário, 2026-12-22 |
| LGPD | pedido de exclusão com **carência de 7 dias** e anonimização por job; histórico e financeiro mantidos sem identificar; exportação dos dados do titular | usuário, 2026-12-22; ADR 0014 |
| Otimizações de experiência | desempenho medido, cache e uso offline leve (só leitura), acessibilidade (auditoria e correções) e polimento visual | usuário, 2026-12-22 |
| Mobile | testes de componente e checklist manual (`QA.md` §5) em todas as specs de app, mais o E2E dos fluxos críticos na 0041 | `TESTING.md` |
| Granularidade | 11 specs | premissa seguindo as fases anteriores |

## 3. Specs (ordem de implementação)

| Ordem | Spec | Capacidade | Depende de | Paralelo com | Tamanho | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 0032 | `notificacoes-preferencias` | Preferências de push por categoria (cliente e barbeiro) | 0010, 0020 | — | M | rascunho |
| 0033 | `push-envio` | Registro de dispositivo, envio de push por job, links profundos (habilitadora) | 0020, 0025, 0032 | — | G | rascunho |
| 0034 | `app-perfil-cliente` | Perfil do cliente: dados, contato, histórico de atendimentos, atalhos | 0009, 0016, 0032 | 0036, 0037 | M | rascunho |
| 0035 | `lgpd-direitos-titular` | Exclusão com carência e anonimização, e exportação dos dados | 0003, 0009, 0034 | 0036, 0037 | G | rascunho |
| 0036 | `comunicados-barbearia` | Apresentação da barbearia, comunicados e avisos aos barbeiros | 0002, 0020, 0032, 0033 | 0034, 0035, 0037 | M | rascunho |
| 0037 | `app-admin-agenda` | Administrador no app: agenda, dashboard, confirmar e cancelar | 0010, 0014, 0019, 0028, 0033 | 0034, 0035, 0036 | G | rascunho |
| 0038 | `app-admin-pendencias` | Administrador no app: solicitações, inadimplentes e registro manual | 0017, 0023, 0026, 0037 | — | G | rascunho |
| 0039 | `app-desempenho-cache` | Medição de desempenho, otimizações e cache de leitura | 0016, 0018, 0031, 0034, 0037 | 0040 | M | rascunho |
| 0040 | `app-acessibilidade-polimento` | Auditoria e correção de acessibilidade, polimento visual | 0031, 0034, 0036, 0037, 0038 | 0039 | M | rascunho |
| 0041 | `app-e2e-homologacao` | E2E mobile dos fluxos críticos, testes de contrato e homologação | 0010, 0015, 0031, 0033, 0035, 0037, 0038, 0039, 0040 | — | G | rascunho |
| 0042 | `app-preparo-lojas` | Builds de produção, textos legais finais, fichas e checklist (sem publicar) | 0035, 0040, 0041 | — | M | rascunho |

Execução sempre sequencial pela iteração contínua "sequência do mapa"; "Paralelo com" só indica o que não depende entre si.

**Tamanho:** o mapa tem 11 specs, um pouco acima do teto de 10 do skill, como na Fase 3 (aceito pelo responsável). Passam de cerca de 8 requisitos Must: 0033 (10), 0035 (9), 0039 (9) e 0042 (9); as demais ficam em 8. Em boa parte são requisitos transversais; mantidas por compartilharem contrato e risco. A 0041 mistura E2E e homologação e a 0036 mistura web e app; o `refine-spec` pode dividi-las.

## 4. Dependências

```mermaid
graph TD
  F123[Fases 1 a 3] --> S0032
  S0032 --> S0033
  S0033 --> S0036
  S0032 --> S0034
  S0034 --> S0035
  S0033 --> S0037
  S0037 --> S0038
  S0034 --> S0039
  S0037 --> S0039
  S0036 --> S0040
  S0038 --> S0040
  S0039 --> S0041
  S0040 --> S0041
  S0035 --> S0041
  S0035 --> S0042
  S0040 --> S0042
  S0041 --> S0042
```

## 5. Rastreabilidade do prompt

| Item do prompt (ROADMAP e contexto §4.1, §4.3, §7) | Spec |
| --- | --- |
| Notificações push (clientes e barbeiros), com registro do dispositivo | 0033 |
| Gerenciamento de notificações (preferências) | 0032 |
| Perfil do cliente: dados pessoais, contato, histórico de atendimentos | 0034 |
| Início: apresentação da barbearia, destaques e comunicados; avisos administrativos ao barbeiro | 0036 |
| Proteção de dados pessoais e adequação à LGPD (exclusão e cópia dos dados) | 0035 |
| Administrador com acesso mobile | 0037 e 0038 |
| Finalização dos apps Android e iOS (perfil, push, comunicados, administrador, polimento) | 0034, 0036, 0037, 0038 e 0040 |
| Otimizações de experiência (desempenho, cache, acessibilidade, polimento) | 0039 e 0040 |
| Testes de integração e homologação; E2E mobile | 0041 |
| Publicação nas lojas (A DEFINIR) | 0042 (preparo); publicação em backlog |

## 6. Backlog (candidatas não criadas)

| Candidata | Por que ficou de fora | Quem decide |
| --- | --- | --- |
| Publicar nas lojas | Decidido: só preparar; depende de contas das lojas | Bruno Lucildo |
| Atualização do app pelo ar e estratégia de versões | Depois da publicação | Bruno Lucildo |
| Troca de e-mail e de senha dentro da conta | Não pedidos | Bruno Lucildo |
| Foto de perfil, foto de profissional e imagens de comunicado | Dependem de arquivos (Supabase Storage) e de LGPD | Bruno Lucildo |
| Confirmação de e-mail no cadastro | Já no backlog da Fase 1 | Bruno Lucildo |
| E-mail de notificação (Resend) | Não pedido | Bruno Lucildo |
| Notificações dirigidas ao administrador (push e lista) | Sem tipos definidos | Bruno Lucildo |
| Exclusão de cliente feita pelo administrador | Não pedida | Bruno Lucildo |
| Monitoramento de desempenho em produção | Depende da hospedagem | Bruno Lucildo |
| Testes de carga e de segurança ofensiva | Não pedidos | Bruno Lucildo |
| Auditoria de acessibilidade da web administrativa | Não pedida | Bruno Lucildo |

## 7. Perguntas abertas

| Pergunta | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Condições do Expo Notifications, FCM e APNs: contas, credenciais, limites gratuitos e exigências do iOS | viabilidade do push (0033) | **Sim, para a 0033** | Bruno Lucildo |
| Condições do serviço de build e distribuição e requisitos atuais das lojas | 0042 | Não (conferir antes do plano) | Bruno Lucildo |
| Validação jurídica de prazos, bases legais, política de privacidade e termos | 0035 e 0042 | Não (pendência de documentação) | Bruno Lucildo |
| Ferramenta de E2E mobile e ferramenta de acessibilidade | 0041 e 0040 | Não (decididas no plano, com ADR) | Bruno Lucildo |
| Quatro categorias de preferência, padrão ligado e lista no app sem controle (premissas da 0032) | notificações | Não | Bruno Lucildo |
| Exclusão: agendamentos futuros e assinatura cancelados ao executar; administrador único bloqueia a exclusão (0035) | LGPD | Não | Bruno Lucildo |

## 8. Ajustes pendentes em specs anteriores

- **0003 e 0010 (Fase 1):** o texto dos termos é provisório; a versão final entra na 0042. O item "push → Fase 2 (básicas) e Fase 4" da 0010 continua sem correção (já listado no mapa da Fase 2).
- **0020 e 0025:** a 0033 consome as notificações existentes; nenhum tipo novo, além do de comunicado criado pela 0036.
- **`TESTING.md`, `RULES.md` e `AGENTS.md`:** a exceção de E2E do mobile é atualizada pela 0041.
- **`DESIGN.md`:** a pendência da ferramenta automatizada de acessibilidade é fechada pela 0040.
- **`INFRASTRUCTURE.md`:** a pendência de distribuição do app é tratada pela 0042.

## Resultado do refine-spec (2026-12-22)

Specs 0032 a 0042 refinadas (continuam em rascunho); a única pergunta bloqueante segue sendo a da 0033. Decisões pendentes não bloqueantes principais: ponto de entrada das preferências de notificação para o barbeiro, exclusão de conta de barbeiro (0035, padrão conservador: bloqueada com 409), cobranças em aberto na exclusão, roteiro da 0041 (incluir push, comunicados, ações do administrador e exportação) e a navegação do administrador no app, que contradiz a 0010 R7 e exige ajuste na 0037.
