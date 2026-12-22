# Plano — Conta, login e sessões

- **Status:** rascunho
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
- Premissa a confirmar (bloqueia a fatia 2, não o plano): custo do Argon2id pela recomendação atual da OWASP, **conferida na fonte** na hora da implementação e confirmada pelo responsável antes de gravar; não fixar números neste plano.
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

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: cadastrar conta (hash, aceite) e logar devolvendo acesso + refresh, sessão registrada | R1, R2, R3, R4 | Unitário: política de senha, hash; integração: cadastro e login com PostgreSQL real; E2E API (Playwright): cadastrar → logar | pendente |
| 2 | Credencial inválida neutra e tempo equivalente | R5 | Integração: mesma resposta/status; teste de tempo com margem definida | pendente |
| 3 | Refresh rotativo com detecção de reuso | R6 | Unitário (TDD) do agregado de sessão; integração: reuso encerra a sessão; E2E API: renovação e reuso | pendente |
| 4 | Logout e gestão de sessões próprias | R7 | Integração: encerrar uma sessão não afeta a outra; E2E API; acesso a sessão alheia → 404/403 | pendente |
| 5 | Limite 5/15 min com bloqueio de 15 min (mecanismo reutilizável) | R8 | Unitário da janela com relógio injetável; integração; E2E API: bloqueio em `problem+json` | pendente |
| 6 | Logs e auditoria técnica sem dado pessoal | R10 | Integração: captura de log dos fluxos sem e-mail/senha/token (varredura) | pendente |
| 7 | Telas web (cadastro, login, área autenticada, sair, sessões) | R9 | E2E Playwright web: cadastro, login, logout, renovação; estados de erro e carregamento | pendente |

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
- [ ] Gates 1–3 de `QA.md` (comandos definidos na 0001) passando.
- [ ] `SECURITY.md`, `API.md`, `COMPLIANCE.md` atualizados; limites das demais rotas continuam A DEFINIR.
- [ ] ADRs escritos (propostos; aceitos pelo responsável), com parâmetros de custo confirmados.
- [ ] Logs inspecionados sem dado pessoal; nenhum segredo no repositório.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | execução dos gates | Sim até a 0001 concluir | Bruno Lucildo |
| Custo do Argon2id (valores) a confirmar | segurança e desempenho | Sim para a fatia 1 (parar e perguntar antes de gravar) | Bruno Lucildo |
| Biblioteca de Argon2 e de JWT | dependências | Não (justificar no ADR) | Bruno Lucildo |
| Retenção de sessões, tentativas e consentimento | LGPD | Não | Bruno Lucildo |
| Texto e versão inicial dos termos | consentimento | Não (provisório) | Bruno Lucildo |
