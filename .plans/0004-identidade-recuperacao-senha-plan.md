# Plano — Recuperação de senha por e-mail

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** identidade-recuperacao-senha
- **Spec:** `.specs/0004-identidade-recuperacao-senha.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0004-identidade-recuperacao-senha
- **Depende de (planos):** 0003-identidade-login-plan
- **Bloqueios herdados da spec:** nenhum bloqueante. Condições do plano gratuito do Resend e domínio de envio ficam "a conferir" e só afetam produção.

## Contexto
Recuperação por e-mail é exigida (`SECURITY.md` §2). O envio passa por uma interface própria (Resend em produção, adaptador de captura em testes), sem prender o domínio ao provedor (`INTEGRATIONS.md`).

## Objetivo
Solicitar redefinição, receber link de uso único (1 h), definir nova senha com a política da 0003 e encerrar as sessões ativas; telas web correspondentes.

## Não-objetivos
Troca de senha estando logado; recuperação no app; demais e-mails transacionais (Fases 2 e 3); domínio verificado e conta Resend de produção (spec de infraestrutura).

## Usuários e permissões
Qualquer pessoa, sem autenticação e sem barbearia. Rotas públicas sob limite de requisições. Tabela de redefinição é global (sem `tenant_id`, como `conta`).

## Fluxos e estados
- Feliz: informa e-mail → recebe link → define senha → vai ao login.
- Carregando: botões bloqueados. Erro: token inválido/expirado/usado → mensagem com "pedir novo link"; senha fora da política → erro por campo.
- Parcial: falha do provedor → pedido registrado, falha registrada sem PII, resposta ao usuário idêntica; usuário pode pedir de novo (R4, R5).
- Vazio: não se aplica.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | A solicitação responde sempre com a mesma mensagem, exista ou não a conta | Must | Given e-mail existente ou não, When solicita, Then a mensagem e o status são idênticos e a diferença de tempo fica dentro da tolerância definida na 0003 |
| R2 | O token é aleatório, de uso único, com validade de 1 hora e guardado apenas como hash | Must | Given um token usado ou expirado, When apresentado, Then é recusado |
| R3 | Ao definir a nova senha, a política de senha da 0003 é aplicada e todas as sessões ativas são encerradas | Must | Given a troca concluída, When uma sessão antiga renova, Then é recusada |
| R4 | Um novo pedido invalida os tokens anteriores da mesma conta | Must | Given dois pedidos, When usa o primeiro token, Then é recusado |
| R5 | Solicitações repetidas são limitadas por conta e por origem, pelo mecanismo da 0003, com 3 pedidos por hora por conta | Must | Given excesso de pedidos, When pede de novo, Then recebe limite no formato de erro padrão |
| R6 | O envio passa por uma interface; testes usam adaptador de captura que expõe a mensagem sem envio real | Must | Given o ambiente de teste, When solicita, Then a mensagem fica disponível ao teste e nada é enviado |
| R7 | O e-mail não contém dados além do necessário e o conteúdo não é logado | Must | Given os logs, When inspecionados, Then não há e-mail do usuário, token nem corpo da mensagem |
| R8 | Telas web de solicitação e de nova senha com estados de carregamento, erro e sucesso | Should | Given a web, When percorre o fluxo, Then conclui a redefinição e faz login com a nova senha |

## Contratos de dados
- `redefinicao_senha`: `id`, `conta_id`, `token_hash`, `expira_em` (criação + 1 h), `usado_em`, `criada_em`; só o hash do token (SHA-256 de 32+ bytes aleatórios é suficiente por ser alta entropia; confirmar no plano de implementação). Retenção: A DEFINIR (`DATA.md` §4).
- Porta `EnviadorEmail` (`enviar({para, assunto, corpo})`) em `application`; adaptadores `ResendEnviadorEmail` (infrastructure) e `CapturaEnviadorEmail` (teste/dev, guarda em memória e expõe ao teste).
- Mensagem: pt-BR, texto provisório, só o link com token; remetente configurável por variável de ambiente (`.env.example`, sem valor real). Link aponta para a web (`/redefinir-senha?token=...`); o token **não** é logado nem vai a analytics.
- E-mail do usuário é PII: nunca em log; o adaptador não registra destinatário nem corpo.

## Integrações
- Resend (HTTPS, chave por variável de ambiente fora do repositório): timeout curto, uma tentativa; falha → registrar (sem PII) e seguir com a mesma resposta ao usuário. Sem idempotência de envio (pedido repetido gera novo token e invalida o anterior).
- Condições do plano gratuito e exigência de domínio: **a conferir no provedor**, não tratar como fato; produção só após conferir.
- Dev local: adaptador de captura interno (ferramenta externa de captura fica como pergunta não bloqueante).

## Decisões e premissas
- Decisão (2026-12-22): link vale 1 hora; 3 pedidos/hora por conta; limite pelo mecanismo da 0003; sessões encerradas ao trocar a senha; resposta neutra.
- Premissa: o envio é síncrono ao pedido, com resposta de tempo equivalente existindo ou não a conta (para não vazar por latência, o caminho "sem conta" executa trabalho comparável ou o envio é feito de forma assíncrona após responder). Escolha da estratégia na fatia 1, com o teste de tolerância da 0003. Reversível.
- Premissa: porta de e-mail vive em `identidade-acesso/application`; se outras specs a reutilizarem (Fases 2/3), migra para contrato público de `notificacoes`. Reversível.
- ADR a escrever: interface de e-mail e adaptadores (Resend atrás de interface; adaptador de captura), com a decisão de dependência do SDK do Resend vs. HTTP direto.

## Abordagem
1. Modelar `redefinicao_senha` e a migration (tabela global, sem RLS).
2. Domínio com TDD: geração/validade/uso único do token, invalidação de pedidos anteriores.
3. Porta `EnviadorEmail`, adaptador de captura e adaptador Resend (sem chamar a rede nos testes).
4. Casos de uso `solicitar-redefinicao` e `redefinir-senha` (política de senha da 0003, encerramento de sessões via contrato público do módulo de sessões) e controllers `/v1/autenticacao/redefinicao-senha`.
5. Aplicar o limite da 0003 (3/hora por conta, e por origem).
6. Telas web "esqueci minha senha" e "definir nova senha" e consumo do cliente gerado.
7. Testes de integração e E2E; atualizar `INTEGRATIONS.md`, `SECURITY.md`, `API.md`.

## Ajustes do Advisor (Opus, 2026-12-22) — contrato de implementação
**Reconciliação.** (1) Estrutura real: arquivos planos em `apps/api/src/modules/identidade-acesso/{domain,application,infrastructure,presentation}`; porta `EnviadorEmail` em `application/portas.ts`; também tocar `packages/cliente-api/src/index.ts`, `infrastructure/esquema/*`, `drizzle/0007_*` e `REVERSAO.md`, `test/verificar-catalogo.ts` (`TABELAS_SEM_TENANT`), `test/repositorios-memoria.ts`, `shared/configuracao.ts`, `main.ts`, `playwright.config.ts`, `.gitignore`, `next.config.ts`.
**Dados e transações.** (3) Migration `0007`: tabela global `redefinicao_senha` (`id`, `conta_id` FK+índice, `token_hash` único com CHECK SHA-256 hex, `criada_em`, `expira_em`, `usado_em`, `invalidada_em`; índice único parcial em `conta_id` onde `usado_em` e `invalidada_em` são nulos); `REVOKE ALL FROM PUBLIC`; `corteo_app`: `SELECT, INSERT, UPDATE (usado_em, invalidada_em)`; **`GRANT UPDATE (senha_hash) ON conta TO corteo_app`** (reversão no REVERSAO.md); teste: a aplicação altera `senha_hash` mas não `email` nem `nome`. (4) Redefinição atômica em um método de repositório numa única `semBarbearia`: achar conta pelo hash do token → travar `conta` (`FOR NO KEY UPDATE`) → consumir o token por `UPDATE` condicional (não usado, não invalidado, não expirado) → gravar `senha_hash` → encerrar TODAS as sessões ativas; token recusado **retorna** resultado e o erro HTTP sai após o COMMIT. (5) Novo pedido também trava `conta` primeiro, invalida tokens anteriores e insere o novo (sem deadlock, sem dois tokens válidos). (6) Corrida com login: `sessoes.abrir` recebe o `senhaHash` verificado, trava `conta` com `FOR SHARE` e só insere se o hash não mudou; senão 401 neutro; teste de integração determinístico. (7) Argon2 fora da transação: formato do token → leitura barata de validade → política de senha → `hash.gerar` → transação; senha fora da política não consome o token; token inválido não custa Argon2.
**Segurança.** (8) Resposta neutra por construção: o pedido só valida formato, reserva limites e responde `202` fixo; busca da conta, token e envio rodam **depois da resposta**, em processo, com erro sempre capturado; expor espera para testes e drenar tarefas no desligamento (`enableShutdownHooks`); risco aceito: queda do processo perde o envio; não usar pg-boss; teste com adaptador lento e razão entre medianas ≤ 1,5. (9) Limites no `LimiteRequisicoes` existente, sem mudar a porta: por conta `[e-mail normalizado]` sem IP, 3 por 1 h (janela e bloqueio 1 h); por origem `[IP]` 10/h (premissa não confirmada, reversível); reservar origem antes da conta e ambas antes de saber se a conta existe; 429 idêntico. Registrar: terceiro pode esgotar a cota da vítima. (10) Após redefinir, `zerar(REGRA_LIMITE_LOGIN, [email, origem])` e teste. (11) Link com **fragmento** `/redefinir-senha#token=…` (não `?token=`); a página lê o token uma vez, guarda em memória e limpa com `history.replaceState` (cuidado com StrictMode em dev); `Referrer-Policy: no-referrer` na rota; token só no corpo do `POST`; base do link sempre de `WEB_ORIGEM`, nunca de `Host`/`Origin`, validada no boot. (12) Logs: falha de envio registra só evento, tipo do erro e `correlationId`; nunca mensagem ou corpo do Resend; estender o teste de vazamento ao trabalho em segundo plano.
**Contratos.** (13) `POST /v1/autenticacao/redefinicao-senha` → 202/400/429/503 e `POST /v1/autenticacao/redefinicao-senha/confirmar` → 204/400/503, ambas `@Publica()` e `no-store`; token inválido, expirado ou usado: mesmo 400 com `erros: [{campo:"token",...}]` (não 401).
**E-mail e config.** (14) Captura **em arquivo** num diretório configurado e ignorado pelo Git (a API do Playwright roda em outro processo); o E2E lê o arquivo filtrando pelo destinatário único; sem rota HTTP de teste. (15) `EMAIL_ADAPTADOR=captura|resend`: ausente/inválido → não sobe; `captura` com `NODE_ENV=production` → não sobe; `resend` exige chave e remetente; validar em `main.ts` (não no `AppModule`); definir no `env` das duas APIs do `playwright.config.ts` e no `.env.example` (avisar que o `.env` local precisa da variável; o `.env` local é ignorado pelo Git e foi criado por agente: pode atualizá-lo). (16) Resend por `fetch` nativo com `AbortSignal.timeout`, uma tentativa, sem SDK; conferir endpoint e payload na documentação oficial ao implementar; limites/domínio "a conferir"; relatar que o envio real **não foi testado**.
**Fatias.** Ver tabela. **E2E** (18): API — fluxo completo, reuso, primeiro token após o segundo pedido, sessão antiga recusada, e-mail inexistente com resposta igual e sem captura, 4º pedido 429 com `Retry-After`; Web — link em "Entrar", solicitar, abrir o link, redefinir e logar, link inválido com "pedir novo link", senha fraca, URL sem token após abrir; expiração na integração com `RelogioFixo`. **ADR** (19): `0024` `proposto` (porta de e-mail e adaptadores, HTTP direto, captura em arquivo, envio após a resposta, token em fragmento, limites, grant em `conta.senha_hash`; complementa o item 6 do 0021). (20) Atualizar `DATA.md` §7, `COMPLIANCE.md`, `TESTING.md`, `ARCHITECTURE.md`, índice de ADRs, `SECURITY`, `API`, `INTEGRATIONS`. **Premissas não confirmadas:** limite por origem 10/h; sem `DELETE` em `redefinicao_senha` (retenção A DEFINIR); texto do e-mail provisório.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Migration, grants, captura em arquivo, configuração e fluxo completo pela API (uso único, política, sessões encerradas, resposta antes do envio) | R1, R2, R3, R6 | Unitário, app, integração, E2E API | concluída |
| 2 | Expiração, novo pedido e concorrência (dois pedidos, dois usos, login × redefinição) | R2, R3, R4 | Integração | concluída |
| 3 | Neutralidade e tempo | R1 | Integração (mediana), E2E API | concluída |
| 4 | Limites e desbloqueio do login | R5 | Integração, E2E API | concluída |
| 5 | Adaptador Resend e logs | R6, R7 | Unitário (HTTP simulado), teste de vazamento | concluída |
| 6 | Web | R8 | E2E web | concluída |
| 7 | Documentação e ADR 0024 | — | Revisão | concluída |

## Arquivos previstos
- `apps/api/src/modules/identidade-acesso/{domain,application,infrastructure,presentation}/redefinicao-senha/` — caso de uso, porta, adaptadores
- `apps/api/drizzle/*` — migration; `apps/api/src/compartilhado/email/` (se a porta ficar compartilhada)
- `apps/web/app/(autenticacao)/{esqueci-senha,redefinir-senha}/` — telas
- `apps/api/test/` e `e2e/` — testes; `.env.example` (variáveis do Resend, sem valores)
- `.docs/INTEGRATIONS.md`, `.docs/SECURITY.md`, `.docs/API.md`, `.adrs/*`

## Testes
- Unitário: token (hash, validade, uso único), invalidação.
- Integração: fluxo completo com captura; limite; sessões encerradas; logs.
- E2E (Playwright, API e web) com o adaptador de captura exposto por rota/gancho **apenas em ambiente de teste** (não em produção).
- Manual: envio real pelo Resend só depois de conferir condições do provedor e com chave fora do repositório.

## Riscos e rollback
- Risco: abuso para envio em massa → limite por conta e origem. Risco: vazamento do token via log ou referrer → não logar; link em página que não carrega recursos externos.
- Risco: gancho de captura exposto em produção → habilitado só por configuração de teste, com teste que garante a ausência em produção.
- Reverter: migration com `down` removendo `redefinicao_senha`; remover adaptador; nenhuma outra spec depende dela.

## Critério de pronto
- [x] R1–R8 verificados por testes (unitário 247, integração 129, E2E 75 — API e web — todos passando em 2026-12-22). Os 5 critérios da spec: conferidos pelos mesmos testes; revisão final pelo Advisor pendente.
- [x] Gates 1–3 de `QA.md` passando; nenhum e-mail real enviado em teste automático (captura em arquivo e `fetch` simulado).
- [x] `INTEGRATIONS.md`, `SECURITY.md`, `API.md` (e demais docs do plano) atualizados.
- [x] ADR 0024 escrito (`proposto`; aceitação é do responsável).
- [x] Logs sem e-mail, token ou corpo (testes de vazamento, inclusive no caminho Resend); nenhuma chave no repositório.
- [ ] Envio real pelo Resend: **não testado** (sem chave e sem domínio; condições do provedor a conferir).
- [ ] E2E web em modo dev (StrictMode): não executado; o E2E roda sobre o build de produção. A leitura do fragmento usa ref para sobreviver ao efeito duplo.

**Premissas não confirmadas (ADR 0024):** limite por origem 10/h; sem `DELETE` em `redefinicao_senha` (retenção A DEFINIR); texto do e-mail provisório; `WEB_ORIGEM` obrigatória no boot; envio após a resposta em processo (queda perde o envio).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Resolvida pelo parecer do Advisor | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Resolvida (gates existem desde a 0001) | Bruno Lucildo |
| Remetente, domínio de envio e condições do plano gratuito do Resend | envio real | Não (produção fica para a infraestrutura) | Bruno Lucildo |
| Ferramenta de captura local de e-mail | ambiente | Não (adaptador interno) | Bruno Lucildo |
| Texto do e-mail (pt-BR, provisório) | comunicação | Não | Bruno Lucildo |
