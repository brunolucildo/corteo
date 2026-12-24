# Plano — Agendamento pelo cliente no app

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** app-agendar-cliente
- **Spec:** `.specs/0015-app-agendar-cliente.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch:** feat/0015-app-agendar-cliente
- **Depende de (planos):** 0010-app-esqueleto-login-plan, 0012-agendamentos-disponibilidade-plan, 0013-agendamentos-tempo-real-plan (e 0011 por transitividade; 0006/0007 para serviços e profissionais)
- **Bloqueios:** nenhum. O Advisor validou o plano ("Reconciliação com o Advisor").

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

Base: leitura do código em `feat/0015-app-agendar-cliente` (bcf9a6d). Nada foi executado. "A provar" = depende de teste ou emulador.

### 1. Veredito
**Aprovado com correções. Nenhuma pendência bloqueante (RULES §8).** Aplicadas as correções da seção 3, o plano pode ir a `pronto para implementar`.
- As rotas que o cliente precisa já existem e são liberadas ao papel. Nenhuma rota nova.
- Faltam **dois ajustes aditivos** em `GET /v1/agendamentos/horarios-disponiveis` (D1 e D2). A frase "a API não muda aqui" do plano cai.
- **Nenhuma dependência nova** (D3 e D4).

**Vira bloqueante se:** o fluxo só for viável com biblioteca nova, ou uma fatia falhar após 3 ciclos + 1. iOS não verificado é limitação registrada, não bloqueio.

### 2. O que o cliente já pode usar

| Necessidade | Rota | Situação |
| --- | --- | --- |
| Serviços por categoria | `GET /v1/servicos` | Só ativos; traz `categoria {id, nome}`. Dispensa `/categorias-servico` |
| Profissionais | `GET /v1/profissionais` | Só ativos, sem `contaAssociada`, com `servicos[]` ativos. `servicoId` filtra **um** só |
| Horários | `GET /v1/agendamentos/horarios-disponiveis` | `inicio` (UTC), `hora` (local pronta), `fuso`, `proximoDiaDisponivel`. `data` hoje é obrigatória |
| Criar | `POST /v1/agendamentos` | `clienteId` omitido; aceita `"qualquer"` e `Idempotency-Key` |
| Ao vivo | `GET /v1/eventos` | Cliente recebe `disponibilidade.alterada` (profissional e datas, **sem o horário**) |

Sem vazamento: a consulta não traz causa, outro cliente nem quem está livre. A tela mostra do profissional só o `nomeExibicao`.

### 3. Correções ao plano
1. **"Hoje" da barbearia.** O app não sabe o fuso antes da primeira consulta (`/vinculos` não o traz). Calcular pelo aparelho erra o dia e gera 422. Ver D1.
2. **R9 não é atendível hoje.** Na consulta, cliente desativado, serviço inativo e profissional inativo dão o mesmo 422, **sem `campo`**. Ver D2.
3. **São dois casos em R9.** Cadastro de cliente desativado mantém o vínculo: `422`. Vínculo ou barbearia inativos: `403` → padrão da 0010 (`avisar` + `recarregar` + voltar ao início).
4. **Fatia 6, "remover horário ocupado":** o evento não diz qual. O app **reconsulta**, não remove localmente.
5. **R6 vale também para `422` em `inicio`** (o horário venceu a antecedência de 1 h ou a jornada mudou): recarregar mantendo as escolhas (ADR 0034).
6. **Profissionais para vários serviços:** interseção no app por `servicos[].id`. Fecha a pergunta sobre a 0007.
7. **Listas paginam** (máximo 100): buscar todas as páginas, senão itens somem em silêncio.
8. **Limite de 20 serviços** da API: avisar no app.
9. **Sucesso mostra a resposta da API** (status, profissional, itens, preço), não texto fixo: preço pode ter mudado e a repetição devolve o estado atual.
10. **Navegação:** sem abas agora (só há um destino); decidir na 0016.
11. **Vencidos:** gates "A DEFINIR", nome do cabeçalho, filtro da 0007 e Advisor pendente. Testes ficam em `apps/mobile/__tests__/` (o `testMatch` só lê ali), não em `src/**/__tests__`.
12. **E2E Playwright da API é necessário**, pois a API muda. Rollback: app e ajuste aditivo da API, sem migration.

### 4. Decisões técnicas
- **D1. `data` opcional em `horarios-disponiveis`**, com padrão hoje no fuso (mesmo padrão de `agenda` e `disponibilidade-configurada`). O app usa `data` e `fuso` da resposta e monta 8 dias (hoje a hoje+7) somando no calendário. Se a data virar passado (meia-noite), `422` em `data` → consultar de novo sem `data`. *Alternativa sem mexer na API:* `disponibilidade-configurada` de um profissional elegível; uma chamada a mais, só para descobrir o dia.
- **D2. `campo` nos `422` da consulta:** `clienteId`, `servicoIds`, `profissionalId`; e `clienteId` na criação sem cadastro. Mensagens iguais. Não expõe nada novo: a criação já informa o campo. Resolve também a pendência da 0014.
- **D3. Seletor de data próprio:** 8 opções com quebra de linha. *Com dependência:* `@react-native-community/datetimepicker`; não recomendo: módulo nativo para 8 dias, e abre no fuso do aparelho.
- **D4. Chave de idempotência sem `crypto`:** não achei polyfill de `crypto.randomUUID` no Expo instalado. Gerar com `Date.now()` + `Math.random()` em base 36, no formato `^[A-Za-z0-9._-]{8,64}$`. Basta ser única por barbearia e conta; não é segredo. *Com dependência:* `expo-crypto`, sem ganho aqui.
- **D5. Uso da chave:** guardar `{ conteudo, chave }` em `ref`, como em `formulario-agendamento.tsx` da web. Mesmo conteúdo reutiliza; conteúdo diferente gera outra. Usar `useEnvioUnico` e `Botao ocupado`.
- **D6. Resultado incerto** (`indisponivel`: rede, 10 s, 5xx, 503): "Não foi possível confirmar se o agendamento foi feito. Tente novamente: ele não será criado em dobro." Se a pessoa voltar para mudar a escolha, avisar que o anterior pode ter sido criado.
- **D7. Fuso:** exibir `hora` da API; nunca `getHours()` nem `Date` local. Datas `AAAA-MM-DD` formatadas como calendário. Mostrar o fuso na tela.
- **D8. Estado do fluxo** em contexto com reducer, no layout de `agendar`, com `key={barbeariaId}`. Só memória; nada em parâmetro de rota. Mudar serviços limpa o profissional que deixou de servir e o horário; mudar profissional ou data limpa o horário.
- **D9. Rotas:** `app/agendar/` com Stack próprio, dentro do guard `autenticada`. O layout redireciona ao início quem não é `cliente`; passo sem pré-requisito redireciona ao primeiro. Criado o agendamento, `Stack.Protected` troca os passos pela confirmação, e o voltar do Android não retorna ao resumo (a provar).
- **D10. Ao vivo:** extrair `useAoVivo` com `aoEvento` (em `ref`, sem reabrir a conexão). Reconsultar em `conexao.aberta` e em `disponibilidade.alterada` que cubra a data (ou datas `null`) e o profissional (ou "qualquer"), com espera curta e descarte de resposta antiga. A tela inicial fecha a sua conexão sem foco: o limite é 5 por conta.
- **D11. Lista viva:** reconsulta silenciosa. Falha mantém a lista com aviso e "Atualizar". Se o horário escolhido sumir, limpar a escolha e anunciar, sem mover o foco.
- **D12. Duração total** = soma de `duracaoMinutos`, sem o tempo adicional; não exibir `fim`, que o inclui.
- **D13. Observações:** contar `[...texto.normalize('NFC').trim()].length` ≤ 300, como a API. Sem `maxLength`: a spec pede recusa com mensagem. Contador e a orientação "Não informe dados de saúde."
- **D14. Acessibilidade:** serviços `checkbox`; profissional, dia e horário `radio` com `accessibilityState`; alvo de 48 em `style`; dia lido por extenso; escolha por marca e texto, não só cor. "Continuar" fica ativo e mostra `Alerta` se faltar escolha. `Tela` ganha alinhamento ao topo.
- **D15. Erros:** nunca repassar texto bruto da API; mapear por `tipo` e `campo`. `409`: "Esse horário acabou de ser ocupado."
- **D16. ADR 0037 (`proposto`), curto:** D1, D2, D4 e D9.

### 5. Premissas (não confirmadas, reversíveis)
- P1. `data` opcional e `campo` nos 422 (D1, D2).
- P2. Duração exibida sem o tempo adicional (D12).
- P3. Fechar o app durante um envio incerto perde a chave; com "qualquer", refazer pode duplicar. Persistir a chave fica fora.
- P4. Sem foto e sem abas; o início ganha "Agendar horário", só para cliente.
- P5. Ativar/desativar profissional e mudar serviços não geram evento (ADR 0035): a confirmação no servidor resolve.
- P6. Sem detector de rede: "sem internet" e "servidor fora" têm a mesma mensagem.

### 6. Arquivos
**API (editar):** em `apps/api/src/modules/agendamentos/`: `presentation/consulta-horarios.ts`, `presentation/agendamentos.controller.ts`, `application/consultar-horarios.ts`, `application/criar-agendamento.ts`. O cliente é regenerado; conferir a web (`escolha-horario.tsx`).

**App (criar):**
- `app/agendar/`: `_layout.tsx`, `index.tsx` (serviços), `profissional.tsx`, `horario.tsx`, `resumo.tsx`, `confirmado.tsx`
- `src/telas/agendar/`: uma tela por rota
- `src/agendamento/`: `provedor-agendamento.tsx`, `escolhas.ts` (reducer, totais, interseção), `chave.ts`, `datas.ts`, `dinheiro.ts`, `mensagens.ts`, `usar-horarios.ts`, `buscar-todas.ts`
- `src/componentes/opcao.tsx` (checkbox/radio) e `src/tempo-real/usar-ao-vivo.ts`

**App (editar):** `src/navegacao.tsx`, `src/telas/inicio.tsx`, `src/componentes/ao-vivo.tsx`, `src/componentes/tela.tsx`.

**Testes:** `__tests__/apoio.ts` (registrar consulta e `Idempotency-Key`; rota receber a chamada; semear serviços e profissionais); novos `agendar-*.test.tsx`; `acessibilidade.test.tsx` passa a cobrir `radio`; `e2e/api/agendamentos.spec.ts`; `agendamentos.app.spec.ts` (o caso "400: sem data" muda por contrato; quem altera é o Tester).

**Docs:** `API.md`, `DESIGN.md` §9, `DESIGN_SYSTEM.md` §5, `QA.md` §5, `AGENTS.md` §1, ADR 0037.

### 7. Fatias

| # | Fatia | Requisitos | Testes |
| --- | --- | --- | --- |
| 1 | API: `data` opcional e `campo` nos 422 | R3, R9 | App e integração: sem `data` = hoje no fuso (barbearia em outro dia que o UTC); `campo` por causa. E2E API: cliente consulta sem `data`; cadastro desativado recebe `clienteId` e nada é criado |
| 2 | Caminho fino: um serviço → "qualquer" → horário de hoje → confirmar → sucesso | R1, R5, R9 | Componente: fluxo feliz, corpo sem `clienteId`, profissional da resposta; 422 `clienteId`; 403 volta ao início; barbeiro e administrador não entram. **Emulador já aqui** |
| 3 | Vários serviços e profissional | R1, R2 | Nenhum selecionado não avança; interseção; ninguém executa; mais de 20; segunda página; voltar mantém escolhas |
| 4 | Dias, fuso e dia vazio | R3, R10 | Exatamente 8 dias; fuso do aparelho diferente; `proximoDiaDisponivel` e `null`; virada do dia |
| 5 | Resumo e observações | R4, R8 | Somas; 300 aceita e 301 recusa, com emoji; preço da resposta no sucesso |
| 6 | Conflito, idempotência e rede | R5, R6 | 409 e 422 `inicio` recarregam e mantêm escolhas; repetir usa a mesma chave; mudar gera outra; dois toques = um POST; aviso de D6 |
| 7 | Ao vivo | R7 | Evento da data reconsulta, de outra data não; reabertura reconsulta; horário escolhido some; início sem foco fecha a conexão |
| 8 | Fechamento | R10, R11 | Rótulos, alvo de 48, tema e contraste; log sem observações, nomes nem token; ADR e docs; checklist |

E2E API complementar (fatia 6): dois clientes no mesmo horário → um `201` e um `409`; repetição com `"qualquer"` e a mesma chave → mesmo `id`; o administrador vê o agendamento na agenda.

### 8. Checklist manual (emulador Medium_Phone)
Antes: `adb shell pm grant host.exp.exponent android.permission.ACCESS_LOCAL_NETWORK` (achado da 0010).
1. Fluxo completo e conferência em `/area/agenda`.
2. Aparelho em outro fuso: mesmas horas.
3. Web ocupa um horário com a lista aberta: ele some.
4. Modo avião antes e durante a confirmação: repetir não duplica.
5. Voltar do Android em cada passo e após o sucesso.
6. Temas, fonte 2,0, tela pequena, teclado sobre observações, TalkBack.
7. `adb logcat` sem dados pessoais.

iOS: registrar como não verificado; o critério "Android e iOS" da §6 da spec fica parcial.

### 9. Riscos
- `Stack.Protected` aninhado e retorno do segundo plano: provar cedo no emulador (fatias 2 e 7).
- Contraste baixo de `borda` (pendência conhecida): nas opções, usar contorno na cor de texto, como em `Aceite`.
- Commits e PR **sem atribuição de IA** (RULES §2.3), mesmo que a ferramenta sugira.

## Evidência — 0015 (2026-12-23)
- **Ambiente:** local; Windows 11; AVD `Medium_Phone_API_37.0` (Android 17); Expo Go; dados fictícios criados pela CLI e pela API.
- **Fatias 1 a 8:** feitas. A "Fatias de implementação" antiga, abaixo, é substituída pela §7.

| Item do §8 | Resultado |
| --- | --- |
| 1. Fluxo completo e `/area/agenda` | passou: o agendamento aparece na agenda web (Chromium sobre `next dev`) |
| 2. Aparelho em outro fuso | passou: em `Asia/Tokyo`, mesmos dias e horas de `America/Sao_Paulo` |
| 3. Horário ocupado com a lista aberta | passou: o horário saiu, a escolha foi limpa com aviso. A ocupação foi um bloqueio pela API administrativa, não pelo clique na web |
| 4. Modo avião antes da confirmação | passou: aviso de dúvida; repetir criou um só |
| 4. Falha durante a confirmação | passou com proxy de teste que entregou o `POST` à API (`201`) e cortou a resposta: a repetição, com a mesma chave, devolveu o mesmo agendamento. Modo avião no meio do envio não foi feito. Com o banco travado (`503` em 2 s), o aviso também apareceu |
| 5. Voltar do Android | passou em cada passo e após o sucesso (vai ao início) |
| 6. Tema escuro, fonte 2,0, 360×640, teclado | passou depois de uma correção: a marca de opção era cortada com fonte 2,0 |
| 6. TalkBack | **não verificado** (só a árvore de acessibilidade, com rótulos e estado marcado) |
| 7. `adb logcat` | passou: sem e-mail, nome, observação ou token do app (as ocorrências são do `adb shell input` do próprio teste) |

Correções da revisão (mesma data), com o teste vermelho antes (`__tests__/agendar-revisao.test.tsx`): chave por conteúdo, trava de envio no fluxo, recados, virada do dia, respostas atrasadas, recusa que invalida a lista e acessibilidade. No emulador, com nomes longos e fonte 2,0: serviço e profissional quebram linha, sem corte, e a tela de sucesso e a marca `✓` foram vistas. Voltar durante o envio (resposta atrasada em 8,5 s por proxy): o horário continuou escolhido, o resumo reaberto mostrou o botão ocupado, houve um só `POST` e a tela de sucesso apareceu. Com atraso de 25 s o app desistiu aos 10 s e avisou a dúvida.

Extra: retorno do segundo plano manteve passo e escolha. **iOS não verificado** (sem macOS): o critério "Android e iOS" da spec §6 fica parcial.

## Contexto
O app tem login e escolha de barbearia (0010), e a API já oferece horários (0012) e criação com idempotência (0011). Falta o primeiro fluxo de negócio do cliente: escolher serviços, profissional, data e horário, ver o resumo e confirmar. A validação final é do servidor; a tela trata o conflito com clareza.

## Objetivo
Um cliente vinculado agenda no app em poucos passos, só com horários livres vindos da API, e o agendamento aparece na agenda administrativa.

## Não-objetivos
Cálculo de horários, escolha automática de profissional e conflito (0012, 0011); lista, detalhe e cancelamento (0016); reagendamento (0017); pagamento e uso de plano (Fase 3); notificações (0020); início com apresentação da barbearia; E2E nativo.

## Usuários e permissões
Só contas com vínculo de **cliente ativo** na barbearia selecionada agendam; cliente desativado vê mensagem e nada é criado. Sem limite de agendamentos futuros dentro dos 7 dias. Cliente vê dos profissionais apenas o nome de exibição.

## Fluxos e estados
- **Caminho feliz:** serviços → profissional → data e horário → resumo → confirmar → tela de sucesso.
- **Vazio:** sem serviços ativos, sem profissionais para a combinação ou sem horários no dia → mensagem com ação (voltar/mudar de dia).
- **Carregando:** indicadores por passo; confirmar bloqueado durante o envio.
- **Erro:** conflito 409, cliente desativado, barbearia inativa, serviço desativado no meio do fluxo, sem rede com tentar de novo.
- **Sucesso parcial:** não se aplica (criação atômica).
- **Cancelamento/retry:** voltar mantém as escolhas; repetir a confirmação após falha de rede não duplica (chave de idempotência por tentativa).

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O cliente vê os serviços ativos da barbearia (por categoria) e seleciona um ou mais | Must | Given serviços ativos, When abre o fluxo, Then lista por categoria; Given nenhum selecionado, Then não avança |
| R2 | O cliente escolhe um profissional entre os que executam todos os serviços ou "qualquer profissional" | Must | Given dois serviços, When abre as opções, Then vê só profissionais que executam os dois, mais "qualquer" |
| R3 | O cliente escolhe a data dentro de 7 dias e vê os horários disponíveis vindos da API, exibidos no fuso da barbearia (a API só oferece horários com pelo menos 1 hora de antecedência) | Must | Given uma data além de 7 dias, When tenta escolher, Then não é selecionável; Given um dia válido, Then vê os horários da API; Given o aparelho em outro fuso, Then os horários seguem o fuso da barbearia |
| R4 | O resumo mostra serviços, profissional (ou "qualquer"), data, horário, duração total e preço total | Must | Given a escolha completa, When abre o resumo, Then os valores coincidem com a soma dos serviços |
| R5 | Ao confirmar, o app cria o agendamento e mostra o profissional atribuído, o horário e o status Agendado | Must | Given "qualquer", When confirma, Then a tela de sucesso mostra o profissional atribuído |
| R6 | Se o horário ficou indisponível, o app mostra mensagem clara e recarrega os horários mantendo as escolhas | Must | Given conflito 409, When confirma, Then vê "esse horário acabou de ser ocupado" e a lista atualizada |
| R7 | A lista de horários se atualiza ao vivo pelo fluxo da 0013 e reconsulta ao reconectar | Should | Given a tela aberta, When outro cliente ocupa um horário, Then ele some da lista |
| R8 | O cliente pode informar observações opcionais com limite de tamanho | Should | Given observações acima do limite, When confirma, Then é recusado com mensagem |
| R9 | Somente contas com vínculo de cliente ativo agendam; cliente desativado vê mensagem adequada | Must | Given um cliente desativado, When tenta agendar, Then recebe a mensagem e nada é criado |
| R10 | Estados vazio, carregando e erro em cada passo; tema claro e escuro; rótulos de acessibilidade | Should | Given um dia sem horários, When seleciona, Then vê o estado vazio e a sugestão do próximo dia com horários (indicação devolvida pela API, 0012), quando houver |
| R11 | Nenhum dado pessoal nem identificador de pagamento aparece em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados pessoais |

## Contratos de dados
Sem tabela nova nem banco local. Consome pelo cliente gerado: serviços ativos por categoria (0006), profissionais ativos que executam os serviços (0007; filtro por vários serviços a confirmar), `GET /v1/agendamentos/horarios-disponiveis` (0012) e `POST /v1/agendamentos` com `Idempotency-Key` (0011 R13; nome definido no plano da 0011). Estado local do fluxo em memória (escolhas e chave de idempotência da tentativa). Observações ≤ 300 caracteres. **PII:** observações são texto livre pessoal: não logar; nada é persistido no aparelho.

## Integrações
API própria e SSE da 0013 (cliente de `packages/`). Chave de idempotência gerada ao entrar no passo de confirmação e reutilizada nos retries da mesma tentativa; nova chave se as escolhas mudarem. Falha: rede → "Tentar novamente"; 409 → R6; perda do SSE → recarga manual e reconsulta ao reconectar.

## Decisões e premissas
- Decisão (spec): observações do cliente até 300 caracteres; sem limite de agendamentos futuros; o app não processa pagamento de serviço avulso; o fuso exibido é o da barbearia.
- Premissa (spec): a lista de profissionais usa a consulta da 0007 com filtro por vários serviços e mostra só o nome de exibição; se a 0007 não filtrar por vários serviços, interseção feita pelo contrato da 0007 (ajuste pendente do mapa).
- Premissa (reversível): sem foto do profissional (upload no backlog da Fase 1).
- Premissa (reversível): seletor de datas próprio de 8 dias (hoje a hoje+7), sem biblioteca de calendário; impacto: dependência nova se mudar.
- Dúvida em aberto: navegação do cliente (abas) herdada da 0010; definir o grupo de rotas do cliente no ADR do mobile.

## Abordagem
1. Criar o grupo de rotas do cliente e o estado do fluxo (reducer com escolhas, chave de idempotência).
2. Implementar o passo 1 (serviços por categoria) e passo 2 (profissionais ou qualquer) com os hooks do cliente gerado.
3. Implementar o passo 3 (data limitada a 7 dias e lista de horários no fuso da barbearia, estado vazio com próximo dia).
4. Implementar resumo, confirmação com `Idempotency-Key`, tela de sucesso e tratamento de 409 e de cliente desativado.
5. Integrar o SSE da 0013 (remover horário ocupado, reconsultar ao reconectar).
6. Acessibilidade, tema, observações com limite e teste de ausência de PII em log; checklist manual.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: um serviço → "qualquer profissional" → primeiro horário do dia → confirmar → sucesso mostrando o profissional atribuído | R1, R5, R9 | Componente: fluxo feliz com API simulada (cliente gerado mockado); cliente desativado vê a mensagem e nada é criado; validação manual contra a API local (Android) | concluída |
| 2 | Vários serviços e escolha de profissional | R1, R2 | Componente: nenhum selecionado não avança; dois serviços mostram só profissionais que executam os dois + "qualquer"; estados vazios | concluída |
| 3 | Data (≤ 7 dias), horários no fuso da barbearia e estado vazio com próximo dia | R3, R10 | Componente: dia além de 7 não selecionável; fuso do aparelho diferente exibe fuso da barbearia; dia sem horários mostra a sugestão da API | concluída |
| 4 | Resumo e observações | R4, R8 | Componente: soma de duração e preço coincide; observações > 300 recusadas com mensagem | concluída |
| 5 | Conflito, idempotência e retry de rede | R6, R5 | Componente: 409 mostra "esse horário acabou de ser ocupado", recarrega e mantém escolhas; repetir a confirmação reutiliza a chave (uma só criação); botão bloqueado no envio | concluída |
| 6 | Ao vivo | R7 | Componente: evento do SSE remove horário da lista; reconexão reconsulta | concluída |
| 7 | Tema, acessibilidade, logs e fechamento | R10, R11 | Componente: rótulos e tema escuro; log sem PII; checklist manual de `QA.md` §5 em Android e iOS (quando possível); conferência de ponta a ponta: o agendamento aparece na agenda administrativa (0014) | concluída |

## Arquivos previstos
- `apps/mobile/app/(cliente)/agendar/` — telas dos passos (estrutura final conforme o ADR do mobile da 0010)
- `apps/mobile/src/agendamento/` — estado do fluxo, hooks, componentes de horário e resumo
- `apps/mobile/src/**/__tests__/` — testes de componente
- `packages/<cliente-api>` — apenas regenerado, se a API mudar
- `.docs/QA.md` — evidência manual (modelo §7); sem mudança de comandos

## Testes
- Unitário: reducer do fluxo e geração/reuso da chave de idempotência.
- Integração: leve — fluxo contra a API local em ambiente de desenvolvimento (manual/roteiro), sem E2E nativo.
- E2E: nenhum no app (exceção registrada; só componente). A conferência do agendamento na web usa o E2E Playwright da 0014.
- Manual: checklist mobile de `QA.md` §5 (Android e iOS, telas pequenas e grandes, temas, estados).

## Riscos e rollback
- Risco: envio duplicado por rede instável → chave de idempotência e botão bloqueado.
- Risco: lista desatualizada → SSE e validação final do servidor (409 tratado).
- Risco: iOS indisponível → registrar a limitação e testar Android/simulador.
- Rollback: reverter o PR; é só código do app (a API não muda aqui).

## Critério de pronto
- [ ] R1–R11 e os 5 critérios da §6 verificados — parcial: verificados em teste de componente e no Android; **iOS não verificado**.
- [x] Suíte de componente e gates passando.
- [x] Checklist manual do mobile executado e evidência registrada (sem dados pessoais); TalkBack e iOS ficaram de fora.
- [x] Nenhum PII em log do app (conferido no `adb logcat`).
- [x] Docs: `DESIGN.md`, `DESIGN_SYSTEM.md`, `API.md`, `QA.md` e ADR 0037.

## Perguntas abertas
Nenhuma bloqueante. As perguntas anteriores (Advisor, gates, cabeçalho de idempotência e filtro da 0007) foram resolvidas na reconciliação.

## Pendências
| Pendência | Efeito | Quem decide |
| --------- | ------ | ----------- |
| iOS não verificado (sem macOS) | critério "Android e iOS" parcial | Bruno Lucildo |
| TalkBack não verificado | só árvore de acessibilidade e rótulos em teste | Bruno Lucildo |
| Sair do fluxo (ao início) ou fechar o app com envio no ar ou sem resposta perde chaves e trava | com "qualquer profissional", refazer pode duplicar (premissa P3) | Bruno Lucildo |
| Envio sem resposta que criou o agendamento: ao voltar aos horários, o horário sai da lista e a escolha é limpa | a repetição com a mesma chave só é possível sem sair do resumo ou se o horário voltar a ser oferecido; o app manda conferir com a barbearia | Bruno Lucildo |
| `409` recebido com o resumo já fechado não força nova consulta | a lista se atualiza pelo evento ao vivo ou ao voltar ao passo | Bruno Lucildo |
| Marca `✓` do `Aceite` (cadastro) pode cortar com fonte grande, como a das opções cortava | não alterado nesta spec | Bruno Lucildo |
| Foto do profissional na escolha | fora do escopo | Bruno Lucildo |
