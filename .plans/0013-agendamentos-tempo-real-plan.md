# Plano — Tempo real da agenda (SSE)

- **Status:** rascunho
- **Slug:** agendamentos-tempo-real
- **Spec:** `.specs/0013-agendamentos-tempo-real.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos (spec habilitadora)
- **Branch sugerida:** feat/0013-agendamentos-tempo-real
- **Depende de (planos):** 0011-agendamentos-nucleo-plan (usa também 0003/0005 para sessão e vínculo e 0010 para validar o SSE no app)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec (biblioteca de SSE do React Native e autenticação do fluxo "decididas no plano, com ADR"). Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

## Contexto
O ADR 0012 escolheu SSE; cada tela de agenda (0014, 0015, 0016, 0018) e as notificações (0020) consomem o mesmo fluxo. Sem esta spec cada tela inventaria o seu mecanismo. `API.md` §5 lista como pendência a biblioteca de SSE no React Native, a autenticação do fluxo e o comportamento com várias instâncias (decidido: uma instância).

## Objetivo
`GET /v1/eventos` entrega, por barbearia e filtrado por papel, eventos só com identificadores; web e app usam o mesmo cliente de `packages/`, com reconexão e renovação do token.

## Não-objetivos
Telas consumidoras (0014, 0015, 0018); notificações persistidas (0020); criação e cancelamento (0011); barramento para mais de uma instância (backlog: LISTEN/NOTIFY, ADR 0012); WebSocket.

## Usuários e permissões
Qualquer vínculo ativo abre a conexão (401 sem sessão, 403 vínculo inativo). Administrador: tudo da barbearia; barbeiro: seus agendamentos e a disponibilidade; cliente: disponibilidade e seus agendamentos; eventos endereçados a uma conta só chegam ao destinatário (nunca ao administrador por isso). Isolamento por barbearia.

## Fluxos e estados
- **Caminho feliz:** a tela abre a conexão → recebe evento → atualiza a lista ou reconsulta a disponibilidade.
- **Vazio:** sem eventos, só batimentos.
- **Carregando:** "conectando" na abertura.
- **Erro:** 401/403 na abertura, queda de rede, expiração do token → "atualização ao vivo indisponível", tela funciona com recarga manual.
- **Sucesso parcial:** eventos perdidos na queda são compensados por reconsulta ao reconectar.
- **Cancelamento/retry:** fecha ao sair da tela; reconexão com espera crescente.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Existe um endpoint de fluxo SSE (`GET /v1/eventos`) que exige sessão válida e a barbearia no cabeçalho `X-Barbearia` | Must | Given sem sessão, When conecta, Then recebe 401; Given vínculo inativo, Then 403 |
| R2 | Criação, alteração, cancelamento e mudança de status de agendamento geram evento no fluxo da barbearia | Must | Given uma conexão aberta, When outro usuário cria um agendamento, Then a conexão recebe o evento em poucos segundos |
| R3 | Mudança que afeta a disponibilidade de um profissional em uma data gera evento de disponibilidade com profissional e data | Must | Given a lista de horários aberta, When um horário é ocupado, Then o evento chega com o profissional e a data |
| R4 | Cada conexão recebe só o que o papel permite: administrador, tudo da barbearia; barbeiro, os seus agendamentos e a disponibilidade; cliente, apenas a disponibilidade e os seus agendamentos; eventos endereçados a uma conta (como "notificação criada", acrescentado pela 0020) chegam só ao destinatário, nunca ao administrador por isso | Must | Given um barbeiro, When ocorre um agendamento de outro profissional, Then não recebe os dados dele; recebe, no máximo, o aviso de disponibilidade; Given um evento endereçado à conta X, When o administrador está conectado, Then não o recebe |
| R5 | Os eventos não carregam dados pessoais: apenas identificadores, tipo e instante | Must | Given um evento, When inspeciona o conteúdo, Then não há nome, e-mail, telefone ou CPF |
| R6 | O servidor envia batimentos periódicos e o cliente reconecta automaticamente com retomada pelo último evento recebido (quando possível) | Should | Given uma queda de rede, When volta, Then o cliente reconecta e a tela reconsulta o estado |
| R7 | Quando o token de acesso expira, a conexão é encerrada de forma identificável e o cliente renova a sessão e reconecta | Must | Given token expirado, When passa o prazo, Then a conexão encerra com motivo e o cliente reabre com token novo |
| R8 | Dados isolados por barbearia: uma conexão nunca recebe evento de outra barbearia | Must | Given conexões em A e B, When ocorre evento em A, Then B não recebe |
| R9 | Um cliente reutilizável de SSE existe em `packages/` e é usado na web e no app (biblioteca de SSE do React Native decidida no plano) | Must | Given web e app, When consomem, Then usam o mesmo cliente com a mesma tipagem dos eventos |
| R10 | O número de conexões por conta é limitado e conexões ociosas são encerradas | Should | Given conexões acima do limite, When abre outra, Then ocorre a política definida no plano (encerrar a mais antiga ou recusar a nova com 429) e o teste verifica essa política |

## Contratos de dados
Sem tabela própria. Catálogo de eventos (união discriminada, extensível por `tipo`): `agendamento.criado`, `agendamento.alterado`, `agendamento.cancelado`, `agendamento.status_alterado`, `disponibilidade.alterada {profissional_id, data}`; a 0020 acrescenta `notificacao.criada {conta_id, notificacao_id}`. Campos: `id` (para retomada), `tipo`, `agendamento_id?`, `profissional_id?`, `data?`, `instante`, `destinatario_conta_id?` (usado só no filtro; não vai ao cliente de outros). **PII:** nenhuma no payload; texto e dados vêm da reconsulta à API. Sem retenção (efêmero, em memória).

## Integrações
Fonte: eventos de domínio da 0011 (e 0014, 0017, 0019, 0008) por barramento em memória disparado **após o commit** (o SSE não tem garantia de entrega; a tabela transacional serve notificações e comissão). Autenticação: `Authorization: Bearer` e `X-Barbearia` em SSE sobre `fetch` (o `EventSource` nativo não envia cabeçalhos). Timeout: batimento a cada 25 s (premissa); falha: reconexão com espera crescente e reconsulta; sem token → 401.

## Decisões e premissas
- Decisão (spec): uma instância da API (com mais, LISTEN/NOTIFY, backlog); eventos só com identificadores; SSE sai da memória após o commit.
- Premissa (reversível): cliente SSE sobre `fetch` com leitura de stream (web) e biblioteca para React Native escolhida na fatia 1 (candidata `react-native-sse` ou polyfill de `fetch` streaming do Expo); registrar em ADR. Impacto: dependência do mobile (confirmar antes de adicionar).
- Premissa (reversível): limite de 5 conexões por conta, política "encerrar a mais antiga", ociosa encerrada em 2 min sem batimento do cliente, batimento de 25 s. Impacto: teste de política e `API.md`.
- Premissa (reversível, default da spec): mudanças de jornada/folga/férias/ausência/bloqueio da 0008 também geram `disponibilidade.alterada`, de forma aditiva no módulo `profissionais` (hoje a 0008 não publica evento).
- Premissa: retomada por `Last-Event-ID` de melhor esforço (buffer curto em memória); sem buffer, a tela reconsulta.
- Dúvida em aberto: a 0014 R15 estende os endpoints de 0008 (aviso de afetados); manter a emissão do evento fora dessa extensão — sem bloqueio.

## Abordagem
1. Definir os tipos dos eventos em `packages/` e o schema no OpenAPI/`API.md`.
2. Criar o barramento em memória com assinatura por barbearia e o publicador após o commit.
3. Criar o `GET /v1/eventos` (controller fino) e o filtro por papel/destinatário.
4. Implementar batimento, expiração do token (evento de encerramento com motivo) e limite de conexões.
5. Emitir `disponibilidade.alterada` nas mudanças de agendamento e nas regras da 0008.
6. Criar o cliente SSE reutilizável (reconexão, renovação do token, `Last-Event-ID`) e o uso mínimo na web e no app (teste de componente).

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: `GET /v1/eventos` autenticado com `X-Barbearia`, envia um evento `agendamento.criado` publicado pela 0011 após o commit, e um cliente mínimo em `packages/` o recebe | R1, R2, R9 | Integração: 401 sem sessão e 403 vínculo inativo; E2E API Playwright: duas sessões, uma cria, a outra recebe; spike registrado do SSE no app (ADR) | pendente |
| 2 | Isolamento por barbearia e por papel | R4, R8 | Integração: A×B; barbeiro não recebe agendamento de outro profissional; cliente só os seus; evento endereçado à conta X não chega ao administrador | pendente |
| 3 | Payload sem PII e catálogo completo (alterado, cancelado, status, disponibilidade) | R5, R2, R3 | Unitário: schema do payload (só ids, tipo, instante); integração: cada tipo chega após o evento de domínio correspondente; disponibilidade com profissional e data | pendente |
| 4 | Batimento, expiração do token e limite de conexões | R6, R7, R10 | Integração com relógio injetável: batimento periódico; token expira → encerra com motivo; 6ª conexão aplica a política escolhida; ociosa encerrada | pendente |
| 5 | Cliente reutilizável: reconexão, renovação, retomada | R6, R7, R9 | Unitário: backoff crescente, reabertura com token novo, `Last-Event-ID`; componente no app e na web: estado "conectando" e "indisponível" | pendente |
| 6 | Uso mínimo na web e no app e fechamento (E2E, docs, ADR) | R9, R1–R10 | E2E Playwright: abertura, evento após criação, isolamento entre barbearias; teste de componente do app com o cliente | pendente |

## Arquivos previstos
- `apps/api/src/modules/agendamentos/presentation/eventos.controller.ts` e `application/` do barramento — endpoint e assinatura (ou módulo transversal `eventos` em `apps/api/src/shared/` se não couber em um módulo; decidir no ADR)
- `apps/api/src/modules/profissionais/` — emissão de `disponibilidade.alterada` nas regras da 0008
- `packages/<eventos>/` — tipos e cliente SSE
- `apps/web`, `apps/mobile` — ponto de uso mínimo
- `.docs/API.md` §5 — contrato, política de conexões; `.docs/ARCHITECTURE.md` se criar módulo transversal
- `.adrs/NNNN-sse-cliente-autenticacao-e-instancia-unica.md`

## Testes
- Unitário: filtro por papel, schema do payload, backoff do cliente.
- Integração: PostgreSQL real quando o evento nasce de caso de uso; relógio injetável para batimento e expiração.
- E2E: Playwright (API e web) — abertura, evento, isolamento. App: só componente.
- Manual: perda de rede no emulador e retorno; verificar logs sem PII.

## Riscos e rollback
- Risco: SSE autenticado no React Native → spike na fatia 1; se inviável, ADR com alternativa (polling curto) e devolução ao responsável.
- Risco: mais de uma instância perde eventos → premissa de uma instância; revisar ao definir hospedagem.
- Risco: vazamento entre papéis/barbearias → filtro único e testes por papel.
- Rollback: reverter o PR; as telas funcionam com recarga manual (estado de erro previsto).

## Critério de pronto
- [ ] R1–R10 e os 6 critérios da §6 verificados.
- [ ] Gates de `QA.md` §3 passando (comandos A DEFINIR na 0001).
- [ ] `API.md` §5 atualizado (endpoint, catálogo, limites); decisões de `API.md` marcadas.
- [ ] ADR (cliente SSE no React Native, autenticação, instância única) criado.
- [ ] Nenhum PII nos eventos e nos logs.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Biblioteca de SSE no React Native (dependência nova) | mobile, ADR | Não (spike na fatia 1; confirmar antes de adicionar) | Bruno Lucildo |
| Limite de conexões, batimento e política ao exceder | operação | Não (premissas acima) | Bruno Lucildo |
| "Disponibilidade alterada" também nas regras da 0008 | R3 | Não (default: sim) | Bruno Lucildo |
