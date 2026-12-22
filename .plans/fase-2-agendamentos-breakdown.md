# Breakdown — Fase 2: Agendamentos

- **Épico:** fase-2-agendamentos
- **Data:** 2026-12-22
- **Status:** specs criadas (10 em rascunho; nenhuma pergunta bloqueante em aberto após o quiz de 2026-12-22)
- **Prompt original:** "Fase 2 — Agendamentos: agendamento mobile, agenda do barbeiro, agenda administrativa, gestão de atendimentos, cancelamentos e reagendamentos, notificações básicas" (`.docs/ROADMAP.md`), com o detalhamento do contexto inicial §3.7, §4.1, §4.2, §4.3 e §5.1.

## 1. Objetivo

Permitir que o cliente agende pelo app, que o barbeiro conduza os atendimentos pelo app e que o administrador gira toda a agenda pela web, com cancelamento, reagendamento, atualização em tempo real e avisos básicos dentro do app. Depende da Fase 1 (serviços, profissionais, horários, clientes, vínculos e app com login).

## 2. Decisões compartilhadas

| Decisão | Valor | Origem |
| --- | --- | --- |
| Decisões da Fase 1 | `/v1`, `problem+json`, cabeçalho `X-Barbearia`, paginação por página e tamanho, dinheiro em centavos, RLS por transação, auditoria no padrão da 0005, três papéis fixos, logs sem dados pessoais | mapa da Fase 1 |
| Canal das notificações básicas | **dentro do app**, com lista de notificações e aviso ao vivo por SSE; sem push e sem e-mail na Fase 2 (push é da Fase 4) | usuário, 2026-12-22 |
| Cancelamento pelo cliente | até **2 horas antes** do horário; o administrador cancela a qualquer momento antes do atendimento | usuário, 2026-12-22 |
| Reagendamento | o cliente **solicita**; o **administrador aprova ou recusa**; o administrador também reagenda diretamente | usuário, 2026-12-22 |
| "Qualquer profissional" | escolhe o profissional com **menos atendimentos no dia**; empate pela ordem de cadastro; o cliente vê quem ficou | usuário, 2026-12-22 |
| Status | nasce **Agendado**; barbeiro ou administrador **confirma**; o barbeiro marca Em atendimento, Concluído ou Cliente ausente | usuário, 2026-12-22 |
| Lembrete | **24 horas antes** do atendimento, um por agendamento | usuário, 2026-12-22 |
| Intervalo dos horários de início | **configurado por serviço** pelo administrador (campo novo no serviço, tratado na 0012); a duração de cada serviço já é por serviço (0006) | usuário, 2026-12-22 |
| Preço e duração | o agendamento guarda os valores do momento da criação; alterar o serviço não altera agendamentos existentes | `BUSINESS.md` 6.2 |
| Conflito de agenda | restrição de exclusão por profissional no banco, dentro de transação | ADR 0009 |
| Tempo real | SSE do servidor para o cliente; a validação final é do servidor | ADR 0012 |
| Antecedência do cliente | até 7 dias; o administrador não tem esse limite | `BUSINESS.md` 6.1 |
| Eventos | efeitos colaterais por eventos de domínio no mesmo processo (agendamento criado, alterado, cancelado, status alterado); **garantia híbrida**: eventos gravados em tabela na mesma transação do dado e processados por job (pg-boss) para notificações e comissão; SSE em memória após o commit | `ARCHITECTURE.md` 5; usuário, 2026-12-22 |
| Regras de agenda | intervalo de início com vários serviços: o maior; tempo adicional: o maior, uma vez ao final; só Cancelado libera o horário; cliente pode ter agendamentos sobrepostos em profissionais diferentes; padrão do intervalo de início 15 min; prazo de 2 h constante | usuário, 2026-12-22 |
| Antecedência e tolerâncias | cliente agenda com no mínimo 1 hora de antecedência (administrador sem essa restrição); "Em atendimento" a partir de 15 min antes do início; sem prazo para decidir reagendamento; visão mensal (web e app do barbeiro) com contagem por dia | usuário, 2026-12-22 |
| Edição e criação pelo administrador | edita Agendado ou Confirmado até o início; cria em qualquer data futura, nunca no passado | usuário, 2026-12-22 |
| Status e listas | Em atendimento e Cliente ausente só a partir do horário e após Confirmado; Em atendimento aparece em "Próximos"; histórico mostra Concluído, Cancelado e Cliente ausente; cancelamento sem motivo obrigatório | usuário, 2026-12-22 |
| Privacidade e retenção | barbeiro vê só o nome do cliente; notificações lidas mantidas por 90 dias; texto de notificação fixo por tipo | usuário, 2026-12-22 |

## 3. Specs (ordem de implementação)

| Ordem | Spec | Capacidade | Depende de | Paralelo com | Tamanho | Status |
| --- | --- | --- | --- | --- | --- | --- |
| 0011 | `agendamentos-nucleo` | Modelo do agendamento, restrição de exclusão, criação (API), cancelamento, histórico de status, eventos e auditoria (habilitadora) | Fase 1 (0006 a 0009) | — | G | rascunho |
| 0012 | `agendamentos-disponibilidade` | Horários disponíveis, intervalo de início por serviço, "qualquer profissional" e janela de 7 dias | 0011 | 0013 | G | rascunho |
| 0013 | `agendamentos-tempo-real` | Fluxo SSE de mudanças de agenda e disponibilidade (habilitadora) | 0011 | 0012 | M | rascunho |
| 0014 | `agenda-administrativa` | Agenda do administrador na web: criar, editar, cancelar, trocar profissional, filtros, histórico no cliente e no profissional | 0011, 0012, 0013 | 0015 | G | rascunho |
| 0015 | `app-agendar-cliente` | Agendamento pelo cliente no app: serviços, profissional ou qualquer, horário e confirmação | 0010, 0012, 0013 | 0014, 0018 | G | rascunho |
| 0016 | `app-meus-agendamentos` | Meus agendamentos: próximos, histórico, detalhe, cancelamento e próximo agendamento no início | 0011, 0015 | 0018 | M | rascunho |
| 0017 | `reagendamento-solicitacao` | Cliente solicita reagendamento; administrador decide | 0014, 0016 | 0018 | M | rascunho |
| 0018 | `app-agenda-barbeiro` | Agenda do barbeiro no app: dia, semana, mês e detalhes do atendimento | 0010, 0011, 0013 | 0015, 0016, 0017 | M | rascunho |
| 0019 | `atendimento-status` | Status do atendimento (barbeiro e administrador), evento de conclusão e histórico do barbeiro | 0014, 0018 | 0017 | M | rascunho |
| 0020 | `notificacoes-basicas` | Notificações dentro do app (cliente e barbeiro), tempo real e lembrete de 24 horas | 0013, 0016, 0017, 0018, 0019 | — | G | rascunho |

Execução sempre sequencial pela iteração contínua "sequência do mapa"; "Paralelo com" só indica o que não depende entre si.

**Tamanho:** seis specs passam de cerca de 8 requisitos Must (0011 com 12; 0012 com 10; 0014 com 11; 0017 com 10; 0019 com 11; 0020 com 11), em boa parte por requisitos transversais (RLS, permissões, auditoria, logs sem dados pessoais, ao vivo). Foram mantidas por compartilharem tela, contrato e risco; o `refine-spec` pode dividi-las ou reclassificar prioridades.

## 4. Dependências

```mermaid
graph TD
  F1[Fase 1] --> S0011
  S0011 --> S0012
  S0011 --> S0013
  S0011 --> S0014
  S0012 --> S0014
  S0013 --> S0014
  S0012 --> S0015
  S0013 --> S0015
  S0015 --> S0016
  S0014 --> S0017
  S0016 --> S0017
  S0011 --> S0018
  S0013 --> S0018
  S0014 --> S0019
  S0018 --> S0019
  S0013 --> S0020
  S0016 --> S0020
  S0017 --> S0020
  S0018 --> S0020
  S0019 --> S0020
```

## 5. Rastreabilidade do prompt

| Item do prompt (ROADMAP e contexto §3.7, §4.1, §4.2, §4.3, §5.1) | Spec |
| --- | --- |
| Agendamento mobile: selecionar serviços, profissional ou qualquer, data, horários, confirmar, resumo | 0015 (horários e escolha automática em 0012) |
| Horários disponíveis; jornada, folgas, férias, intervalos e bloqueios; duração total; sem horário ocupado | 0012 (modelo e conflito em 0011) |
| Proteção contra agendamentos simultâneos | 0011 |
| Alterações atualizam a disponibilidade em tempo real | 0013 |
| Agenda administrativa: visões dia, semana e mês; por profissional; geral; filtros | 0014 |
| Criar, editar, cancelar, trocar profissional, identificar conflitos e horários disponíveis (administrador) | 0014 (regras em 0011 e 0012) |
| Bloquear períodos | 0014 (atalho para o bloqueio da 0008) |
| Histórico de agendamentos e atendimentos do cliente (web) e agenda individual do profissional | 0014 |
| Meus agendamentos: próximos, histórico, detalhes, cancelamento; próximo agendamento no início | 0016 |
| Solicitação de reagendamento | 0017 |
| Minha agenda do barbeiro: diária, semanal, mensal; ocupados, disponíveis, intervalos e bloqueios | 0018 |
| Atendimentos: próximos clientes, serviços, duração, horário e observações | 0018 |
| Controle de atendimento (status) e histórico do barbeiro | 0019 |
| Notificações básicas de cliente (confirmação, lembrete, alteração, cancelamento) e de barbeiro (novo agendamento, cancelamento, reagendamento, alteração na agenda) | 0020 |

## 6. Backlog (candidatas não criadas)

| Candidata | Por que ficou de fora | Quem decide |
| --- | --- | --- |
| Push (Expo) e registro de dispositivo | Decidido: push é da Fase 4 | Bruno Lucildo |
| E-mail de confirmação e de lembrete (Resend) | Decidido: canal da Fase 2 é só dentro do app | Bruno Lucildo |
| Avisos administrativos para barbeiros e comunicados para clientes | Sem fluxo de criação definido; fora do que o roteiro pede | Bruno Lucildo |
| Início do app com apresentação da barbearia e destaques; plano atual | Apresentação e comunicados não estão na Fase 2; plano é da Fase 3 | Bruno Lucildo |
| Perfil, preferências e gerenciamento de notificações do cliente | Preferências ficam para a Fase 4 | Bruno Lucildo |
| Dashboard administrativo (agendamentos do dia, próximos, cancelamentos) | Depende dos demais indicadores (Fase 3); a agenda da 0014 cobre a operação | Bruno Lucildo |
| Barbeiro cria agendamento (encaixe) | Não foi pedido | Bruno Lucildo |
| Lista de espera | Não foi pedida | Bruno Lucildo |
| Limite de agendamentos futuros por cliente | Não pedido; decidido sem limite dentro dos 7 dias (a antecedência mínima de 1 hora foi decidida e está na 0012) | Bruno Lucildo |
| Utilização de planos nos atendimentos e cálculo de comissão ao concluir | Fase 3 (a 0019 só publica o evento de conclusão) | — |

## 7. Perguntas abertas

| Pergunta | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| SSE com mais de uma instância da API e biblioteca de SSE no React Native | escala e mobile (0013, 0015, 0018) | Não (decidir no plano, com ADR) | Bruno Lucildo |

## 8. Ajustes pendentes em specs da Fase 1 (PR em revisão)

- 0010 diz "Notificações push → Fase 2 (básicas) e Fase 4"; passa a valer: notificações básicas da Fase 2 são dentro do app (0020) e o push é da Fase 4.
- 0006 não tem o campo de intervalo de início do serviço; ele nasce na 0012 como extensão do serviço.

## 9. Resultado do refine-spec (2026-12-22)

Specs 0011 a 0020 refinadas em modo patch (continuam em rascunho). Requisitos novos, a confirmar pelo responsável: **0011 R13** (idempotência na criação), **0012 R11** (consulta de horários que ignora o próprio agendamento) e **0014 R14** (evento e auditoria na edição e na troca de profissional); **0012 R5** passou a responder 422. Contagem de Must atual: 0011 = 13, 0012 = 11, 0013 = 8, 0014 = 12, 0015 = 8, 0016 = 7, 0017 = 10, 0018 = 8, 0019 = 11, 0020 = 11; a divisão de 0011, 0014 e 0020 fica para o plano. Divergências com a Fase 1 (0006 intervalo de início, 0007 filtro por vários serviços, 0008 evento de disponibilidade) seguem como ajustes pendentes.
