# Plano — Conta, login e sessões

- **Status:** em implementação
- **Slug:** identidade-login
- **Spec:** `.specs/0003-identidade-login.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0003-identidade-login
- **Depende de (planos):** 0002-barbearias-isolamento-plan (e, por ela, 0001)
- **Bloqueios herdados da spec:** nenhum bloqueante. O custo do Argon2id é proposto aqui e **confirmado pelo responsável antes de gravar** (spec §11); texto dos termos é provisório.

## Contexto
Identidade global (ADR 0005) com autenticação própria (ADR 0006): token de acesso curto, refresh rotativo, sessões em tabela, hash forte. Decisão cara de reverter; é o módulo `identidade-acesso`.

## Objetivo
Cadastro com aceite versionado, login, logout, refresh rotativo com detecção de reuso, lista/encerramento das próprias sessões, limite de tentativas reutilizável, telas web de cadastro, login e área autenticada mínima.

## Não-objetivos
Recuperação de senha (0004); vínculo, papéis e `X-Barbearia` (0005); CPF/telefone/nascimento (0009); login no app (0010); MFA e login social; confirmação de e-mail; exclusão de conta (backlog).

## Usuários e permissões
Qualquer pessoa pode cadastrar e logar. Rotas de sessão exigem autenticação e só enxergam as sessões da própria conta. As rotas `/v1/autenticacao/*` não exigem barbearia. Tabelas de conta, sessão e consentimento são **globais** (sem `tenant_id`, fora da RLS), pois a identidade é global (ADR 0005).

## Fluxos e estados
- Feliz: cadastrar → logar → área autenticada → sair. Vazio: lista de sessões só com a atual.
- Carregando: botões em envio, sem duplo envio. Erro: validação por campo, credencial inválida (mensagem única), bloqueio temporário, falha de rede; sem detalhe interno.
- Parcial: conta criada e falha de rede antes do login → login normal. Retry: acesso expirado renova com refresh de forma transparente; refresh inválido leva ao login.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | Cadastro de conta com nome, e-mail único e senha com no mínimo 8 caracteres, incluindo maiúscula, número e símbolo | Must | Given dados válidos, When cadastra, Then a conta é criada; Given e-mail já usado, Then recusa informando que o e-mail já está cadastrado |
| R2 | O aceite dos termos e da política é obrigatório e registrado com data e versão | Must | Given o cadastro sem aceite, Then é recusado; Given com aceite, Then o registro guarda data e versão |
| R3 | Senha armazenada somente como hash forte; nunca em log nem em resposta | Must | Given qualquer persistência ou log, When inspecionados, Then não há senha em claro |
| R4 | Login com e-mail e senha devolve token de acesso de 15 minutos e refresh de 30 dias | Must | Given credenciais corretas, When faz login, Then recebe os tokens e uma sessão é registrada |
| R5 | Credenciais inválidas devolvem mensagem única, sem indicar se o e-mail existe | Must | Given e-mail inexistente ou senha errada, When faz login, Then a mensagem e o status são idênticos e a diferença de tempo de resposta fica dentro da tolerância definida no plano |
| R6 | O refresh gira a cada uso; reutilizar um refresh antigo invalida a sessão | Must | Given um refresh já usado, When é reapresentado, Then a sessão é encerrada e novos acessos exigem login |
| R7 | Logout encerra a sessão atual; o usuário lista e encerra as próprias sessões | Must | Given duas sessões, When encerra uma, Then só ela deixa de renovar |
| R8 | Tentativas de login repetidas são limitadas: 5 falhas em 15 minutos por conta e origem, com bloqueio de 15 minutos | Must | Given falhas acima do limite, When tenta de novo, Then recebe bloqueio temporário no formato de erro padrão |
| R9 | Telas web de cadastro, login e área autenticada com "sair", com estados vazio, carregando e erro | Should | Given a web, When percorre o fluxo, Then conclui cadastro, login e logout |
| R10 | Logs e auditoria técnica não contêm e-mail, senha, token ou dados pessoais | Must | Given os fluxos acima, When inspeciona os logs, Then nenhum dado pessoal aparece |

## Contratos de dados
- `conta`: `id`, `nome`, `email` (normalizado, único, PII), `senha_hash` (Argon2id, parâmetros no hash), `criada_em`. Só nome, e-mail e senha (decidido).
- `sessao`: `id`, `conta_id`, `refresh_hash` (hash do token atual), `familia`/geração para detectar reuso, `criada_em`, `expira_em`, `encerrada_em`, `agente`/`origem` mínimos (origem como hash ou truncada; é PII potencial, ver premissa).
- `consentimento`: `conta_id`, `documento` (termos | privacidade), `versao`, `aceito_em`.
- `tentativa_limite` (contador por conta e origem, janela de 15 min, bloqueio de 15 min): mecanismo genérico reutilizável pelas 0004, 0005 e 0007 (chave de escopo + janela + limite).
- Token de acesso: JWT curto (15 min) com `sub` = conta; sem barbearia. Refresh opaco aleatório, só o hash é guardado. Web: refresh em cookie `httpOnly`, `Secure`, `SameSite` e proteção CSRF no endpoint de refresh; acesso em memória. Para clientes não-web (0010) o refresh vai no corpo (premissa a registrar no ADR).
- Retenção: sessões encerradas e tentativas expiradas — prazo A DEFINIR (`DATA.md` §4); sem job de limpeza nesta spec.

## Integrações
Sem sistemas externos. Biblioteca Argon2 (dependência relevante; justificar e registrar no ADR). Falha de banco → 503 padrão; nenhum retry no servidor. Cliente web renova o acesso de forma transparente uma vez; falha leva ao login.

## Decisões e premissas
- Decisão (2026-12-22): Argon2id; senha 8+ com maiúscula, número e símbolo; acesso 15 min e refresh 30 dias com rotação; cookie `httpOnly` + acesso em memória; 5 falhas/15 min por conta e origem, bloqueio 15 min; conta só com nome, e-mail, senha; "e-mail já cadastrado" no cadastro; sem confirmação de e-mail; texto de termos provisório e versionado.
- Custo do Argon2id: **confirmado pelo responsável em 2026-12-22** (m=19456 KiB, t=2, p=1; perfil da OWASP); registrado no ADR 0021 e em `SECURITY.md` §2.
- Premissa: tolerância de tempo de R5 = comparação por hash fictício constante (executar verificação Argon2 mesmo sem conta) e teste estatístico com margem generosa (ex.: razão de medianas dentro de limite definido na fatia) para evitar flakiness.
- Premissa: origem do limite = IP da requisição; armazenado de forma não reversível (hash com sal da aplicação), pois IP é dado pessoal; limite em tabela do PostgreSQL (sem Redis, A DEFINIR em ARCHITECTURE).
- Premissa: ao detectar reuso de refresh, a sessão inteira (todas as gerações) é encerrada.
- ADRs a escrever: (a) parâmetros de autenticação e custo do Argon2id (complementa ADR 0006); (b) mecanismo de limite de requisições; (c) armazenamento de token na web/CSRF. Atualizar `SECURITY.md` e `API.md` §3.

## Abordagem
1. Confirmar com o responsável o custo do Argon2id (proposta baseada na OWASP) e a biblioteca; gravar no ADR.
2. Modelar `conta`, `sessao`, `consentimento` e limite, com migrations (tabelas globais, privilégios ao papel de aplicação, sem RLS por decisão registrada).
3. Domínio com TDD: política de senha, e-mail normalizado, rotação/reuso de refresh, janela de limite.
4. Casos de uso `cadastrar`, `entrar`, `renovar`, `sair`, `listar-sessoes`, `encerrar-sessao` e controllers em `/v1/autenticacao/...`.
5. Guarda de autenticação (token de acesso) e decorator/guard de limite, reutilizáveis.
6. Telas web e consumo pelo cliente gerado; cadastro com versão do texto provisório de termos.
7. Registrar ADRs; atualizar `SECURITY.md`, `API.md`, `COMPLIANCE.md` (consentimento).

## Ajustes do Advisor (Opus, 2026-12-22) — contrato de implementação
**A. Reconciliação.** (1) Use `src/shared/` (portas, lógica pura), `src/infrastructure/` (implementações) e `src/modules/identidade-acesso/{domain,application,infrastructure,presentation}`; esquema Drizzle em `src/infrastructure/esquema/*.ts` exportado no `index.ts`; testes ao lado do código (`*.spec.ts`, `*.app.spec.ts`, `*.integration.spec.ts`); migrations a partir de `0003_`, reversão manual em `drizzle/REVERSAO.md`. (2) Tabelas globais sem RLS (ADR 0005): incluir cada uma em `TABELAS_SEM_TENANT` (`test/verificar-catalogo.ts`), `REVOKE ALL ... FROM PUBLIC` e GRANT mínimo a `corteo_app` (`conta` SELECT/INSERT; `consentimento` SELECT/INSERT; `sessao` e `sessao_refresh` SELECT/INSERT/UPDATE; limite SELECT/INSERT/UPDATE/DELETE); acesso sempre por `ExecutorTransacional.semBarbearia`; toda consulta de sessão filtra por `conta_id` (teste com duas contas); sessão alheia → **404**. (3) `Relogio` em `src/shared/relogio.ts`, `RelogioSistema` em `src/infrastructure/`, `RelogioFixo` em `apps/api/test/`; domain recebe `agora: Date`; usar o relógio em `iat`/`exp` e expirações, nunca `now()` do banco para regra. (4) Guarda global negando por padrão, `@Publica()` em saúde, cadastro, login, renovação e sair; guarda, decorator `@ContaAutenticada()` e porta `VerificadorAcesso` em `src/shared/autenticacao/`; interfaces de repositório em `domain`. (5) CORS com `credentials: true`, `POST`/`DELETE` e cabeçalhos permitidos (origem fixa; atualizar `API.md`); `FiltroProblema` com `erros: [{campo, mensagem}]`; falha de conexão/timeout do banco → 503 num ponto único; JSON malformado → detalhe neutro (teste com senha sentinela).
**B. Segurança.** (6) Nunca lançar dentro da transação quando o efeito precisa persistir: reuso de refresh e contagem de falha **retornam** resultado e o 401 sai após o COMMIT (teste prova que a sessão segue encerrada); e-mail duplicado capturado **fora** do executor; Argon2 **fora** da transação. (7) Refresh: tabela `sessao_refresh` (hash único, `sessao_id`, `emitido_em`, `usado_em`), sem `familia` (a sessão é a família); token de 32 bytes aleatórios guardado como SHA-256; rotação sob `SELECT ... FOR UPDATE` da sessão com teste de duas renovações simultâneas; token desconhecido → 401 sem efeito. (8) JWT com `jose`, HS256 fixo, claims `sub`, `sid`, `iss`, `aud`, `iat`, `exp`; a guarda consulta se a sessão segue ativa (leitura por PK). (9) Web: promessa única no cliente + `navigator.locks` entre abas, E2E de duas abas; sem janela de tolerância no servidor (risco aceito: resposta perdida → novo login). (10) Cookie `HttpOnly; Secure; SameSite=Strict; Path=/v1/autenticacao`, sem `Domain`; exigir `Origin` = `WEB_ORIGEM` e cabeçalho próprio em entrar/renovar/sair no modo cookie; `Cache-Control: no-store` nas respostas com token; refresh ausente do corpo no modo cookie (corpo só em modo explícito para a 0010); `sair` idempotente pelo refresh, limpa o cookie; não desligar `Secure` no E2E (ler `Set-Cookie` e reenviar à mão se preciso). (11) Argon2id com `node:crypto` (assíncrono, porta `HashSenha`, sal 16 B, saída 32 B, PHC, `timingSafeEqual`), m=19456 KiB, t=2, p=1 (confirmado pelo responsável); `engines` `>=24.7`; limites: senha 128, e-mail 254, nome 120; registrar no ADR a maturidade da API e `@node-rs/argon2` como alternativa. (12) `JWT_SEGREDO` e `LIMITE_SEGREDO` (mín. 32 bytes): placeholders em `.env.example`, fictícios em `ci.yml` e no `env` do `playwright.config.ts`; validar em `main.ts`, não no `AppModule`. (13) R5: teste determinístico — `HashSenha.verificar` chamado exatamente uma vez nos dois caminhos (conta inexistente com hash fictício de mesmos parâmetros); e razão entre medianas ≤ 1,5 com 20 amostras na integração. (14) Limite R8: chave = HMAC(escopo + e-mail normalizado + IP); reserva atômica antes do Argon2 (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING`), zera no sucesso, teste de concorrência; 429 `problem+json` com `Retry-After` igual para conta existente ou não; limite também no cadastro (5 respostas 409 por origem em 15 min); `trust proxy` desligado por padrão e configurável; no E2E ligar e enviar `X-Forwarded-For` por teste. (15) Minimização: em `sessao` guardar só rótulo grosso do agente, não a origem; atualizar `DATA.md` §3 e `COMPLIANCE.md`.
**C. Testes/docs.** (17) Casos também no E2E de API: reuso encerra a sessão, sessão alheia 404, bloqueio 429, renovação sem `Origin` válido recusada, login com banco fora 503; e-mails fictícios únicos por teste; expiração do bloqueio na integração com `RelogioFixo`. (18) Web sem Tailwind/shadcn; preservar a página de saúde; termos e privacidade em páginas provisórias, caixas desmarcadas, cliente envia a versão exibida e a API recusa versão desatualizada. (19) ADRs 0021 a 0023 `proposto`: autenticação; limite de requisições; token na web e CSRF. (20) Limpar textos obsoletos ("custo a confirmar") no plano, `SECURITY.md` §2 e nota do ADR 0006. **Premissas não confirmadas (destacar no PR):** refresh de 30 dias é prazo absoluto desde o login; "por conta e origem" = par e-mail+IP; limite do cadastro 5 em 15 min por origem. Teste de vazamento de log (R10) desde a fatia 1.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Cadastro, `Relogio`, erros por campo, 503, CORS, segredos, teste de vazamento de log | R1, R2, R3 | Unitário (domínio), integração, app | concluída (gates com saída 0; 145 unitários, 83 integração, 28 E2E) |
| 2 | Login, JWT, guarda global e resposta neutra | R4, R5 | Unitário, integração, E2E API | concluída (gates com saída 0; 145 unitários, 83 integração, 28 E2E) |
| 3 | Refresh, reuso, cookie e CSRF | R6 | Integração (concorrência), E2E API | concluída (gates com saída 0; 145 unitários, 83 integração, 28 E2E) |
| 4 | Sair, listar e encerrar sessões | R7 | Integração, E2E API | concluída (gates com saída 0; 179 unitários, 103 integração, 42 E2E) |
| 5 | Limite no login e no cadastro | R8 | Integração (concorrência), E2E API | concluída (gates com saída 0; 179 unitários, 103 integração, 42 E2E) |
| 6 | Web: cadastro, login, área e sair | R9 | E2E web | concluída (gates com saída 0; 183 unitários, 104 integração, 56 E2E) |
| 7 | Web: renovação transparente, sessões e estados de erro | R9 | E2E web (duas abas) | concluída (gates com saída 0; 183 unitários, 104 integração, 56 E2E) |
| 8 | Varredura final de logs, ADRs 0021 a 0023 e documentos | R10 | Revisão, teste de vazamento | concluída (gates com saída 0; 183 unitários, 104 integração, 56 E2E) |

## Arquivos previstos
- `apps/api/src/modules/identidade-acesso/{domain,application,infrastructure,presentation}/` — conta, sessão, consentimento, limite
- `apps/api/drizzle/*` — migrations; `apps/api/src/compartilhado/limite-requisicoes/` — mecanismo reutilizável (ou dentro do módulo, exposto por contrato público)
- `apps/web/app/(autenticacao)/...` e `apps/web/app/(area)/...` — telas; `packages/cliente-api` regenerado
- `apps/api/test/identidade/*` e `e2e/*` — testes
- `.docs/SECURITY.md`, `.docs/API.md`, `.docs/COMPLIANCE.md`, `.adrs/*`

## Testes
- Unitário: senha, e-mail, rotação/reuso, janela de limite.
- Integração (PostgreSQL real): fluxos de conta e sessão, limite, varredura de logs.
- E2E (Playwright, API e web): cadastro, login, logout, renovação, reuso, bloqueio.
- Manual: cookie `httpOnly`/`Secure` no navegador; acesso em memória (recarregar a página renova via refresh); tema e foco nas telas.

## Riscos e rollback
- Risco: falha de segurança em autenticação própria → TDD, testes de rotação/reuso, revisão do Advisor. Risco: enumeração → mensagens e tempos equivalentes e limite.
- Risco: CSRF no refresh por cookie → `SameSite` + token/cabeçalho anti-CSRF, com teste.
- Risco: texto de termos provisório → marcado e versionado.
- Reverter: migrations com `down` (nenhuma outra tabela depende ainda); revogar sessões descartando `sessao`.

## Critério de pronto
- [ ] Critérios de aceite R1–R10 e os 6 da spec verificados com evidência.
- [x] Gates 1–3 de `QA.md` (comandos definidos na 0001) passando (lint, format:check, typecheck, build, test, test:integration, test:e2e, deps:verificar com saída 0).
- [x] `SECURITY.md`, `API.md`, `COMPLIANCE.md` atualizados; limites das demais rotas continuam A DEFINIR.
- [ ] ADRs escritos (propostos; aceitos pelo responsável), com parâmetros de custo confirmados.
- [x] Logs inspecionados sem dado pessoal (testes de vazamento R10 passando); nenhum segredo no repositório (placeholders do `.env.example` recusados no boot).

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Resolvida pelo parecer do Advisor | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | execução dos gates | Resolvida (gates existem desde a 0001) | Bruno Lucildo |
| Custo do Argon2id (valores) a confirmar | segurança e desempenho | Resolvida: confirmado pelo responsável em 2026-12-22 (m=19456 KiB, t=2, p=1) | Bruno Lucildo |
| Biblioteca de Argon2 e de JWT | dependências | Não (justificar no ADR) | Bruno Lucildo |
| Retenção de sessões, tentativas e consentimento | LGPD | Não | Bruno Lucildo |
| Texto e versão inicial dos termos | consentimento | Não (provisório) | Bruno Lucildo |
