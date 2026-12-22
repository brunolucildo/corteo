# Plano — Recuperação de senha por e-mail

- **Status:** rascunho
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

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: solicitar → mensagem capturada com link → redefinir → login com a nova senha (API) | R1, R2, R3, R6 | Unitário do token; integração: fluxo com captura; E2E API (Playwright): redefine e loga | pendente |
| 2 | Uso único, expiração (relógio injetável) e invalidação por novo pedido | R2, R4 | Unitário/integração: usado, expirado, primeiro token após segundo pedido recusados | pendente |
| 3 | Encerramento das sessões e política de senha | R3 | Integração: refresh de sessão antiga recusado após a troca; senha fora da política → erro por campo | pendente |
| 4 | Resposta neutra e tempo equivalente | R1 | Integração: corpo/status idênticos com conta existente e inexistente; teste de tolerância da 0003 | pendente |
| 5 | Limite 3/hora por conta e por origem | R5 | Integração com relógio injetável; E2E API: 4º pedido → `problem+json` | pendente |
| 6 | Logs sem PII e adaptador Resend (sem rede nos testes) | R7, R6 | Varredura de logs (sem e-mail, token, corpo); teste do adaptador Resend com cliente HTTP substituído | pendente |
| 7 | Telas web | R8 | E2E Playwright web: solicitar, abrir link capturado, definir senha, logar; estados de erro | pendente |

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
- [ ] Critérios de aceite R1–R8 e os 5 da spec verificados com evidência.
- [ ] Gates 1–3 de `QA.md` passando (comandos da 0001); nenhum e-mail real enviado em teste automático.
- [ ] `INTEGRATIONS.md`, `SECURITY.md`, `API.md` atualizados.
- [ ] ADR da interface de e-mail escrito (proposto; aceito pelo responsável).
- [ ] Logs sem e-mail, token ou corpo; nenhuma chave no repositório.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Sim até a 0001 concluir | Bruno Lucildo |
| Remetente, domínio de envio e condições do plano gratuito do Resend | envio real | Não (produção fica para a infraestrutura) | Bruno Lucildo |
| Ferramenta de captura local de e-mail | ambiente | Não (adaptador interno) | Bruno Lucildo |
| Texto do e-mail (pt-BR, provisório) | comunicação | Não | Bruno Lucildo |
