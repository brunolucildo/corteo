# Plano — Tempo real da agenda (SSE)

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** agendamentos-tempo-real
- **Spec:** `.specs/0013-agendamentos-tempo-real.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos (spec habilitadora)
- **Branch sugerida:** feat/0013-agendamentos-tempo-real
- **Depende de (planos):** 0011-agendamentos-nucleo-plan (usa também 0003/0005 para sessão e vínculo e 0010 para validar o SSE no app)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec (biblioteca de SSE do React Native e autenticação do fluxo "decididas no plano, com ADR"). Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

### 1. Veredito
**Aprovado com correções; nenhum bloqueante (RULES §8).** Com as correções da §3, o plano vai a `pronto para implementar` e a spec a `pronta`. Este parecer prevalece sobre as seções antigas do plano.

**Dependência nova: nenhuma.** Não há decisão de biblioteca a levar ao responsável:
- **Servidor:** o NestJS 12.7.6 instalado já traz `@Sse()` com cabeçalhos, `X-Accel-Buffering: no`, contrapressão (`maxPendingDataLength`) e detecção de desconexão. `rxjs` já é dependência.
- **Web:** `fetch` com leitura de `response.body`. O `EventSource` nativo não envia `Authorization` nem `X-Barbearia`.
- **App:** o Expo 58.1.4 instala o `expo/fetch` como `fetch` global (`expo/src/winter/runtime.native.ts`), e a resposta dele tem corpo em stream. `react-native-sse` fica descartada.
- **WebSocket:** continua fora (ADR 0012).

**Vira bloqueante se** o spike da fatia 1 mostrar que o stream não chega em partes no emulador Android. Alternativas: `react-native-sse` ou polling curto. As duas exigem resposta do responsável (AGENTS §8).

**Bloqueios antigos vencidos:** os gates existem (`QA.md` §3) e este é o parecer pendente.

Limite: li código, documentos e fontes instaladas; não executei nada. O stream em aparelho **não está provado**. O iOS segue não verificado.

### 2. Premissas (não confirmadas, reversíveis; citar no PR)
1. **Janela de revogação de até 25 s.** Sair, encerrar sessão ou desativar vínculo vale "na hora" nas rotas comuns (`SECURITY.md`). Na conexão aberta, vale na próxima revalidação. O impacto é baixo, porque só passam identificadores. **Destacar ao responsável.**
2. **Sem buffer de retomada.** A R6 é Should e diz "quando possível". Toda conexão aberta manda a tela reconsultar, o que cobre a perda. O `id` do evento fica no contrato, e o buffer pode entrar depois sem quebra. **Destacar ao responsável.**
3. **Limite de 5 conexões por conta**, somando barbearias e aparelhos. A 6ª encerra a mais antiga.
4. **Batimento de 25 s**; o cliente reconecta após 60 s sem receber nenhum byte.
5. **Regras da 0008 geram `disponibilidade.alterada`** (default da spec). Ativar ou desativar profissional e mudar serviços **não** geram; registrar como limite conhecido.
6. **Barbeiro sem profissional associado** e cliente sem cadastro recebem só disponibilidade.
7. **Uma instância da API** (decidido). Com mais de uma, eventos se perdem sem erro visível.

### 3. Correções ao plano
1. **"Ociosa: 2 min sem batimento do cliente" é impossível:** o SSE só vai do servidor ao cliente. Ociosa passa a ser a conexão que não lê (corte por `maxPendingDataLength`, usar 64 KiB) ou cujo cliente sumiu (a escrita do batimento falha). O teto é o fim do token, 15 min.
2. **"Encerrar a mais antiga" com reconexão automática cria um laço:** as abas se derrubam em rodízio. O motivo `limite` **não** reconecta sozinho.
3. **Navegador em HTTP/1.1 abre cerca de 6 conexões por origem.** Várias abas com SSE travariam as chamadas normais. Fechar com a aba oculta (`visibilitychange`) e reabrir ao voltar. No app, o mesmo com `AppState`.
4. **Nomes em camelCase** (`profissionalId`), como no resto da API; o plano usa snake_case.
5. **`clienteId`, `atorContaId` e `atorPapel` não saem no payload.** `VisaoDeAgendamentos` já trata id do cliente e ator como dados só do administrador. São usados apenas no filtro.
6. **`data` única não basta:** férias cobrem um intervalo, a jornada é semanal e um agendamento pode cruzar a meia-noite. Usar `dataInicio` e `dataFim` locais, ambos `null` para "qualquer data".
7. **`agendamento.alterado` e `agendamento.status_alterado` ainda não têm produtor** (0014, 0017 e 0019). Aqui entram o tipo, o mapeamento e o teste com evento publicado à mão. O alterado leva `anterior` (profissional, início e fim), para avisar o profissional antigo e a data antiga.
8. **`400` sem `X-Barbearia` válido:** já é da `GuardaBarbearia`; incluir no contrato.
9. **O desligamento travaria:** `httpServer.close` espera as conexões abertas. Encerrar todas em `beforeApplicationShutdown`.
10. **O log de requisição só ouve `finish`:** conexão abortada pelo cliente não gera log. Registrar o fim do SSE por `close`, sem conta nem barbearia.
11. **A web não tem biblioteca de teste de componente:** não adicionar. Cobrir com Vitest (lógica) e Playwright (tela).
12. **O `request` do Playwright não lê stream:** no E2E de API, usar o cliente de `packages/` em modo `corpo`.
13. **Não criar pacote novo:** o token de acesso é privado de `criarClienteApi`. O cliente SSE entra em `packages/cliente-api`.
14. **ADR 0035 `proposto` é obrigatório.** Ele complementa o 0012, que dizia que o React Native precisaria de biblioteca. Atualizar `API.md` §5, `ARCHITECTURE.md`, `SECURITY.md`, `INFRASTRUCTURE.md` e `AGENTS.md`.
15. **Git:** a branch real é `feat/0013-tempo-real`, encadeada sobre a 0012 (PR #21 aberto). Commits e PR sem atribuição de IA (AGENTS §4.3).

### 4. Decisões técnicas

#### 4.1 Servidor
- **Módulo transversal `modules/tempo-real`** (`application`, `presentation`). A 0020 e a 0026 também publicam nele, então não cabe em `agendamentos`. Consome só `PublicadorEventos` (`shared`), os contratos públicos de `profissionais` e `clientes` e `ConsultarFusoDaBarbearia`. Nenhum módulo o importa.
- **Rota:** `@Sse()` em `GET /v1/eventos`, com `@Papeis('administrador', 'barbeiro', 'cliente')`. Passa pelas guardas globais; `401`, `400`, `403` e `503` saem como `problem+json` antes do stream. **Nunca aceitar token na URL.**
- **Ordem na abertura:** ler escopo e fuso (`comBarbearia`) → registrar a conexão → enviar `conexao.aberta`. A tela reconsulta **depois** desse evento; assim nada se perde entre a leitura e a inscrição.
- **Sem banco na publicação:** o fuso fica na conexão. `publicar` espera os consumidores e atrasaria o `POST`; a entrega é síncrona, em memória, e falha em uma conexão não afeta as outras.
- **Filtro único**, função pura, com três destinos: agendamento (profissionais e cliente), todos da barbearia e conta. Compara a barbearia primeiro e nega por padrão. Destino conta ignora o papel.
- **Payload montado campo a campo**, nunca por cópia do evento de domínio.
- **Expiração:** acrescentar `expiraEm` ao resultado de `VerificadorAcesso` (o `exp` já é validado em `token-acesso-jose.ts`). Nada é entregue depois de `expiraEm`, conferido pelo `Relogio` antes de cada envio.
- **Um só temporizador** para todas as conexões chama um método `pulsar()`, testável sem esperar. A cada 5 s encerra as vencidas. A cada 25 s por conexão envia comentário e revalida sessão, vínculo, papel e escopo. Banco fora na revalidação encerra a conexão (falha fechada).
- **Memória e log:** guardar o token só na conexão. Nunca registrar token, conta nem payload.

#### 4.2 Contrato
| `tipo` | Campos além de `id`, `tipo` e `instante` | Quem recebe |
| --- | --- | --- |
| `agendamento.criado`, `.alterado`, `.cancelado`, `.status_alterado` | `agendamentoId`, `profissionalId`, `dataInicio`, `dataFim` | administrador, barbeiro dono (atual e anterior), cliente dono |
| `disponibilidade.alterada` | `profissionalId`, `dataInicio`, `dataFim` | todos da barbearia; sem `agendamentoId` |
| `conexao.aberta` | nenhum | a própria conexão |
| `conexao.encerrada` | `motivo` | a própria conexão |

- Criar, cancelar e mudar de horário ou profissional geram também `disponibilidade.alterada`. Mudança de status que não libera horário não gera.
- Declarar os DTOs no OpenAPI (`text/event-stream`, `oneOf`), para web e app usarem o tipo gerado.
- Não usar o nome `error`: o Nest o usa em falhas do stream.

#### 4.3 Emissão em `profissionais`
- Novo evento em `shared/eventos.ts`, publicado **após o commit** por `AlterarDiaDaJornada` e `ExcecoesDoProfissional`. Não vai para `evento_dominio`: nenhum job o consome.
- Só publica se algo mudou. Alterar uma exceção de data avisa a data antiga e a nova.

#### 4.4 Cliente
- `cliente.acompanharEventos(barbeariaId, { aoEvento, aoEstado })` devolve a função de fechar. Estados: `conectando`, `ao_vivo`, `indisponivel`.
- Leitor de SSE próprio: linhas partidas entre blocos, UTF-8 partido, CRLF, comentários e `tipo` desconhecido (ignorar).

| Situação | Reação do cliente |
| --- | --- |
| `sessao_expirada` ou `401` na abertura | usa o `renovar()` compartilhado e reabre; segundo `401` seguido perde a sessão |
| `acesso_alterado` | reabre uma vez; `403` para |
| `limite`, `400`, `403` | para; só volta por ação da pessoa ou ao reabrir a tela |
| `servidor`, rede, `503`, 60 s de silêncio | espera de 1 s até 30 s, com variação aleatória |

- **Nunca renovar por caminho próprio:** reuso do refresh encerra a sessão (ADR 0023). Se o token em memória já mudou desde a abertura, reabrir sem renovar.
- `sair` e a perda de sessão fecham todas as conexões. O tempo limite de 10 s vale só até os cabeçalhos.

### 5. Fatias
| # | Fatia | Requisitos | Testes |
| - | ----- | ---------- | ------ |
| 1 | Rota, conexão, `agendamento.criado` e cliente mínimo; **spike no emulador Android** | R1, R2, R9 | App: 401, 400, 403. E2E API: uma sessão cria, a outra recebe; repetição idempotente não gera evento. Manual: `conexao.aberta` e batimento chegam em partes no emulador |
| 2 | Filtro por barbearia, papel e conta | R4, R8 | Unitário: matriz papel × destino. Integração: A×B; outro barbeiro e outro cliente só veem disponibilidade; evento da conta X não chega ao administrador |
| 3 | Catálogo completo, disponibilidade e emissão da 0008 | R2, R3, R5 | Unitário: chaves exatas por tipo; meia-noite e fuso; troca de profissional avisa os dois. Integração: jornada, folga, ausência e bloqueio publicam; sem mudança ou com transação desfeita, não |
| 4 | Batimento, expiração, revogação, limite e desligamento | R6, R7, R10 | Relógio fixo e `pulsar()`: nada após `expiraEm`; motivo correto; sessão encerrada, vínculo desativado e papel trocado encerram; 6ª derruba a 1ª; `app.close()` termina com conexão aberta |
| 5 | Cliente completo | R6, R7, R9 | Unitário: blocos partidos, espera crescente, renovação única com chamadas simultâneas, `limite` sem laço, `sair` fecha |
| 6 | Uso mínimo na web e no app, E2E, ADR e docs | R9 e fechamento | E2E web: indicador ao vivo, queda e retorno. E2E API: isolamento A×B. Componente do app: conectando, ao vivo, indisponível, segundo plano. Manual: rede cortada e devolvida no emulador |

Rodar também `pnpm test`, `pnpm test:integration` e `pnpm deps:verificar`, que ficam fora do gate. Quem usa dublês de `VerificadorAcesso` precisa ganhar `expiraEm`.

### 6. Web e app
**Há web e app, só no uso mínimo; sem tela nova.**
- **Web:** gancho e indicador discreto em `/area`, com a barbearia escolhida.
- **App:** o mesmo em `src/telas/inicio.tsx`.
- **Texto:** "Conectando…" e "Atualização ao vivo indisponível", em região `status` acessível, sem roubar o foco.
- As telas que reagem aos eventos são da 0014, 0015, 0016 e 0018.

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
| 1 | Caminho mais fino: `GET /v1/eventos` autenticado com `X-Barbearia`, envia um evento `agendamento.criado` publicado pela 0011 após o commit, e um cliente mínimo em `packages/` o recebe | R1, R2, R9 | Integração: 401 sem sessão e 403 vínculo inativo; E2E API Playwright: duas sessões, uma cria, a outra recebe; spike registrado do SSE no app (ADR) | feita |
| 2 | Isolamento por barbearia e por papel | R4, R8 | Integração: A×B; barbeiro não recebe agendamento de outro profissional; cliente só os seus; evento endereçado à conta X não chega ao administrador | feita |
| 3 | Payload sem PII e catálogo completo (alterado, cancelado, status, disponibilidade) | R5, R2, R3 | Unitário: schema do payload (só ids, tipo, instante); integração: cada tipo chega após o evento de domínio correspondente; disponibilidade com profissional e data | feita |
| 4 | Batimento, expiração do token e limite de conexões | R6, R7, R10 | Integração com relógio injetável: batimento periódico; token expira → encerra com motivo; 6ª conexão aplica a política escolhida; ociosa encerrada | feita |
| 5 | Cliente reutilizável: leitor de SSE, reconexão e renovação (sem retomada) | R6, R7, R9 | Unitário (`packages/cliente-api`): blocos partidos, espera crescente, renovação única, `401`, `acesso_alterado`, `limite`, `sair`, exceção de quem consome. Não há `Last-Event-ID` | feita |
| 6 | Uso mínimo na web e no app e fechamento (E2E, docs, ADR) | R9, R1–R10 | E2E Playwright: indicador na web (queda, retorno, aba oculta, sair, troca de barbearia) e API (evento após criação, isolamento); componente do app: conectando, ao vivo, indisponível e segundo plano. A web não tem teste de componente | feita |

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

## Execução e evidência (2026-12-23)

Fatias 1 a 6 feitas. Contagens dos gates em `.docs/QA.md` §1.

**Emulador Android** (AVD `Medium_Phone_API_37.0`, Expo Go, API real, dados fictícios; capturas não versionadas):
- O corpo do fluxo chega em partes pelo `fetch` do Expo (pedaços a cada 3 s, UTF-8 correto); nenhuma biblioteca.
- Após o login o indicador sumiu (ao vivo) e a mesma conexão durou cerca de 2 min, além dos 60 s de silêncio.
- Wi-Fi e dados desligados: "Atualização ao vivo indisponível"; religados, voltou sozinho. A conexão reaberta caiu uma vez 33 s depois e reconectou (causa não verificada).
- Segundo plano: o fluxo fechou (log da API). Log sem token, e-mail ou senha.

**Desvios:** `DadosContaAutenticada` e `TokenAcesso.validar` ganharam `expiraEm`; o pulso tem tolerância de meio período (22,5 s); mudar só o motivo ou o tipo de uma exceção não emite; o evento de status tem `liberouHorario`; o log de requisição registra também no `close` (com `abortada: true` sem `finish`); o segundo `acesso_alterado` sem abertura no meio para o cliente; duas asserções de `e2e/web/barbearias.spec.ts` passaram a filtrar a região `status`.

**Pendências:**
- Retorno do segundo plano não provado no emulador (só no teste de componente).
- Queda e reinício da API e vencimento do token com o fluxo aberto não provados no emulador.
- iOS não verificado (sem macOS).
- Revalidação em lotes: a cada volta, `pulsar()` revalida de uma vez todas as conexões vencidas no prazo; com muitas, pode ocupar o pool do banco. Limitar a concorrência antes de ter volume.
- Desligamento com cliente parado (que não lê): não provado que `app.close()` termina sem esperar o socket; falta teste e, se preciso, um prazo para destruir a conexão.
- A confirmar pelo responsável: janela de revogação de ~25 s e ausência de buffer de retomada (ADR 0035).
