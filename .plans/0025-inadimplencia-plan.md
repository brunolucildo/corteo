# Plano — Inadimplência

- **Status:** rascunho
- **Slug:** inadimplencia
- **Spec:** `.specs/0025-inadimplencia.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0025-inadimplencia
- **Depende de (planos):** `0020-notificacoes-basicas`, `0022-pagamentos-gateway`, `0023-assinaturas-gestao`, `0024-assinaturas-utilizacao`
- **Bloqueios herdados da spec:** nenhum direto; herda indiretamente a pergunta bloqueante da 0022 (Mercado Pago): os jobs e a regularização são testados com o adaptador falso e pagamento manual, sem depender do gateway real.

## Contexto
A cobrança mensal vence; passada a **tolerância**, a assinatura pode ser suspensa automaticamente (bloqueia só os créditos; agendar avulso continua). Pagar, pelo gateway ou manualmente, regulariza e reativa. Avisos saem pelo módulo da 0020 (lista no app, ao vivo, texto fixo). **Inadimplente** = cobrança Vencida **além da tolerância** (decidido, igual a `BUSINESS.md` §3).

## Objetivo
Jobs idempotentes marcam cobranças Vencidas, suspendem por atraso após a tolerância, regularizam no pagamento e avisam o cliente; o administrador configura tolerância e suspensão automática por barbearia.

## Não-objetivos
Criação/confirmação de cobranças (0022, 0023), telas de inadimplentes (0026), efeito da suspensão nos créditos (0024), push e e-mail, multa, juros e cobrança extrajudicial, cancelamento automático de assinatura suspensa.

## Usuários e permissões
Administrador: lê e altera a configuração (cliente e barbeiro = 403 na alteração). Cliente: recebe avisos. Jobs rodam com o papel administrativo do banco e entram no contexto de cada tenant. RLS por `tenant_id`; auditoria das mudanças de configuração e das ações manuais.

## Fluxos e estados
- Feliz: cobrança vence → Vencida → tolerância passa → assinatura Suspensa (motivo "atraso") → pagamento → Ativa.
- Vazio: sem vencidas, nada acontece. Carregando: botão da configuração bloqueado no envio. Erro: tolerância inválida (422), 403, falha do job (repete, idempotente).
- Parcial: cada assinatura em transação própria; falha em uma não impede as outras. Retry: job idempotente por cobrança e por assinatura.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Um job marca como Vencida a cobrança Pendente de assinatura cujo vencimento passou, isto é, a partir do dia seguinte ao dia de vencimento (fuso da barbearia) | Must | Given vencimento ontem, When o job roda, Then a cobrança fica Vencida |
| R2 | O administrador configura a tolerância em dias inteiros (0 a 30) e se a suspensão automática está ligada | Must | Given tolerância 3, When consulta a configuração, Then o valor aparece; Given 45, Then recebe 422 |
| R3 | Passada a tolerância sem pagamento, e com a suspensão ligada, a assinatura Ativa é suspensa por atraso, uma vez; a tolerância esgota quando os dias em atraso passam do valor configurado (tolerância 0: suspende no primeiro dia de atraso) | Must | Given vencimento há 4 dias e tolerância 3, When o job roda duas vezes, Then há uma só suspensão; Given vencimento há 3 dias e tolerância 3, When o job roda, Then a assinatura segue Ativa |
| R4 | Pagamento de cobrança Vencida (gateway ou manual) reativa a assinatura suspensa por atraso e registra a regularização | Must | Given assinatura suspensa por atraso, When a cobrança é paga, Then a assinatura volta a Ativa |
| R5 | Assinatura suspensa pelo administrador (manual) não é reativada pelo pagamento | Must | Given suspensão manual, When o pagamento chega, Then continua Suspensa |
| R6 | O cliente recebe aviso no app para: vencimento próximo, pagamento pendente, cobrança vencida, suspensão e pagamento confirmado, sem duplicar o mesmo aviso | Must | Given cobrança vencida, When o job roda, Then uma só notificação "vencida" é criada |
| R7 | O vencimento próximo é avisado com antecedência fixa de 3 dias e o aviso de pendente reaparece só uma vez após o vencimento | Should | Given cobrança que vence em 3 dias, When o job roda, Then o cliente é avisado uma vez |
| R8 | A suspensão e a regularização geram evento de domínio, histórico na assinatura e auditoria quando manuais | Must | Given a suspensão automática, When ocorre, Then o histórico mostra o motivo "atraso" |
| R9 | Tolerância e suspensão automática valem por barbearia e podem ser alteradas a qualquer momento, sem efeito retroativo sobre suspensões já feitas | Must | Given tolerância alterada, When o job roda, Then usa o valor novo apenas para as não suspensas |
| R10 | Dados isolados por barbearia com RLS; somente administrador altera a configuração | Must | Given um cliente, When tenta alterar a configuração, Then recebe 403 |
| R11 | A assinatura Cancelada não é suspensa nem reativada por esta spec, mas suas cobranças Vencidas seguem o ciclo de inadimplência: continuam Vencidas, contam como inadimplência ao passar da tolerância e o pagamento delas apenas regulariza a cobrança (sem reativar a assinatura Cancelada); o job não gera avisos de suspensão para ela | Must | Given assinatura Cancelada com cobrança Vencida há 4 dias e tolerância 3, When o job roda, Then a assinatura segue Cancelada, a cobrança segue Vencida e conta como inadimplência; Given o pagamento dessa cobrança, When confirmado, Then a cobrança fica Paga e a assinatura continua Cancelada |

## Contratos de dados
- `configuracao_inadimplencia`: `tenant_id` (único), `tolerancia_dias` (0 a 30, padrão 5), `suspensao_automatica` (padrão ligada), `atualizada_por`, `atualizada_em`. Criada preguiçosamente com os padrões para barbearias existentes e novas.
- `assinatura.motivo_suspensao` (`atraso` | `manual`) e `assinatura_historico` (0023) registram suspensão e regularização.
- Marca de aviso enviado por `(cobranca_id, tipo_aviso)` (chave única) para não duplicar. Novos tipos de notificação (vencimento próximo, pendente, vencida, suspensão, pagamento confirmado) criados sobre o módulo da 0020.
- Estado "Vencida" da cobrança é da 0022 (transição feita aqui). Sem PII além de IDs; textos fixos.

## Integrações
Interna: contrato público de `pagamentos` (marcar Vencida; consulta de cobranças por assinatura) e de `assinaturas` (suspender/reativar); processador de eventos da 0020 consome "cobrança paga"; notificações pelo módulo `notificacoes`. Jobs pg-boss diários (**premissa:** execução a cada hora, calculando no fuso da barbearia), tentativas limitadas, idempotência por cobrança e assinatura.

## Decisões e premissas
- Decisões (spec): suspensão bloqueia só créditos; inadimplente = Vencida além da tolerância; cancelar assinatura mantém Vencidas devidas (R11).
- Premissas (spec): tolerância padrão 5 dias e suspensão automática ligada; aviso de vencimento 3 dias antes; sem cancelamento automático de suspensa.
- Premissas deste plano: pagamento de uma de várias Vencidas só reativa quando não restar Vencida da assinatura; avisos: "pendente" quando a cobrança do ciclo é gerada, "vencimento próximo" 3 dias antes, "vencida" ao virar Vencida; o job desta spec cancela a assinatura Pendente cuja primeira cobrança virou Vencida (premissa da 0023). Impacto: R3, R6, R7.
- Premissa: "vencida" dentro da tolerância não é inadimplente (0026 e 0027 usam o mesmo cálculo; expor função/consulta compartilhada em contrato público).
- Dúvida: relógio injetável é obrigatório (TESTING.md §4).

## Abordagem
1. Domínio `PoliticaInadimplencia` (vencimento, dias em atraso, tolerância esgotada) com TDD e bordas de fuso.
2. Migrations (`configuracao_inadimplencia`, marcas de aviso, motivo de suspensão) com RLS.
3. Casos de uso: configurar, marcar vencidas, suspender por atraso, regularizar por evento, avisar.
4. Jobs idempotentes e consumidor de "cobrança paga".
5. Endpoint `/v1/configuracao-inadimplencia` (GET e PUT) e tela web.
6. Atualizar `API.md` e `OBSERVABILITY.md` (métricas dos jobs: execuções, falhas, duração, sem PII).

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E; Playwright, salvo exceção) | Status |
| - | ----- | ---------- | ------------------------------------------------- | ------ |
| 1 | Caminho mais fino: configuração por barbearia (GET/PUT com validação 0–30) e job que marca Vencida | R1, R2, R10 | Unitário: vencimento no fuso da barbearia; integração (Postgres real, relógio controlado): vencimento ontem vira Vencida, 45 = 422, cliente 403, RLS; E2E API Playwright | pendente |
| 2 | Suspensão automática após a tolerância, uma vez, com histórico e evento | R3, R8, R9, R11 | Unitário: tolerância 3 com 3 e 4 dias, tolerância 0; integração: job 2x = 1 suspensão, mudança de tolerância sem efeito retroativo, assinatura Cancelada não suspende e a cobrança conta como inadimplência | pendente |
| 3 | Regularização por pagamento e distinção de suspensão manual | R4, R5, R8, R11 | Integração com evento "cobrança paga" repetido: reativa só a suspensa por atraso, manual permanece, Cancelada permanece Cancelada, várias Vencidas só reativam quando não resta nenhuma; E2E API (vencer, suspender, pagar manualmente, reativar) | pendente |
| 4 | Avisos ao cliente sem duplicidade | R6, R7 | Integração: uma só notificação "vencida", aviso 3 dias antes uma vez, suspensão e pagamento confirmado, sem aviso de suspensão para Cancelada, texto sem PII | pendente |
| 5 | Cancelamento automático da Pendente que não pagou a primeira cobrança | R1 (premissa da 0023) | Integração: Pendente com primeira cobrança Vencida vira Cancelada e a cobrança permanece no histórico; Ativa não é afetada | pendente |
| 6 | Tela de configuração na web | R2 | E2E Playwright web: ver e alterar tolerância e suspensão, validação 422, cliente/barbeiro sem acesso | pendente |

## Arquivos previstos
- `apps/api/src/modules/assinaturas/domain/politica-inadimplencia.ts` (ou `pagamentos`, se a configuração ficar ali; ver premissa) — regras.
- `apps/api/src/modules/assinaturas/application/{configurar-inadimplencia,marcar-cobrancas-vencidas,suspender-por-atraso,regularizar-assinatura,avisar-vencimentos}.ts`.
- `apps/api/src/modules/assinaturas/infrastructure/` — jobs, consumidor e repositórios; `presentation/configuracao-inadimplencia.controller.ts`.
- `apps/api/src/modules/notificacoes/domain/` — novos tipos de aviso.
- `apps/web` — tela de configuração; migrations; `.docs/API.md`, `.docs/OBSERVABILITY.md`.

## Testes
- Unitário: política (dias em atraso, tolerância, fuso).
- Integração: jobs com relógio controlado, idempotência, RLS, eventos repetidos.
- E2E: Playwright (API e web); sem teste de app (avisos aparecem na lista da 0020).
- Manual: simular vencimento no adaptador falso e observar suspensão e regularização.

## Riscos e rollback
- Risco: suspender por engano (fuso, dia do vencimento). Mitigação: cálculo na data da barbearia e testes de borda.
- Risco: avisos duplicados. Mitigação: marca única por cobrança e tipo.
- Rollback: migrations aditivas; desligar os jobs; suspensões já feitas podem ser revertidas pelo administrador (reativar manual).

## Critério de pronto
- [ ] R1 a R11 verificados (R7 Should).
- [ ] Gates 1 a 3 de `QA.md` (comandos A DEFINIR na 0001); isolamento e idempotência dos jobs provados.
- [ ] ADR: nenhum estrutural previsto; registrar a convenção de jobs diários por tenant se decidida.
- [ ] `API.md` e `OBSERVABILITY.md` atualizados; BUSINESS.md §6.4 conferido.
- [ ] Sem PII em logs; PR sem atribuição de IA.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do Advisor (Opus) pendente; plano em `rascunho` | status | Sim, para iniciar o código | Bruno Lucildo / Advisor |
| Comandos dos gates A DEFINIR até a 0001 | validação | Sim, para validar | Bruno Lucildo |
| Pagamento de uma de várias Vencidas reativa? (sugestão: só quando não restar nenhuma) | R4 | Não | Bruno Lucildo |
| Quando exatamente cada aviso sai; quem cancela a Pendente | R6, R7, 0023 | Não | Bruno Lucildo |
| Tolerância padrão 5 dias e avisos 3 dias antes | configuração | Não | Bruno Lucildo |
| Onde mora a configuração (módulo `assinaturas`, por proximidade com a suspensão) | estrutura | Não | Bruno Lucildo |
