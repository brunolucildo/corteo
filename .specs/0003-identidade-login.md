# 0003 — Conta, login e sessões

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** pronta
- **Slug:** identidade-login
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0002; ADRs 0005, 0006; `.docs/SECURITY.md` §2, `COMPLIANCE.md`, `API.md` §2

## 1. Escopo

### Dentro do escopo

- Cadastro de conta global (nome, e-mail, senha) com aceite registrado dos termos e da política de privacidade.
- Login, logout e renovação da sessão (token de acesso curto e refresh com rotação).
- Controle de sessões: o próprio usuário vê e encerra suas sessões.
- Telas web de cadastro, login e uma área autenticada mínima com "sair".
- Proteção contra tentativas repetidas e mensagem genérica para credenciais inválidas.

### Fora do escopo

- Recuperação de senha → 0004.
- Vínculo com barbearia, papéis, permissões e ativação de acessos → 0005.
- Cadastro de dados do cliente (CPF, data de nascimento) → 0009.
- Login e armazenamento de token no app mobile → 0010.
- Login social, MFA → backlog (não pedidos); confirmação de e-mail no cadastro → backlog (decidido em 2026-12-22).
- Exclusão e anonimização da conta → backlog (LGPD, ADR 0014).

## 2. Contexto

A identidade é **global** (ADR 0005): uma conta pode se vincular a várias barbearias, e o papel vive no vínculo (0005). A autenticação é própria no NestJS (ADR 0006): token de acesso curto, refresh com rotação, sessões em tabela e hash de senha forte. Os parâmetros (algoritmo, prazos, política de senha) estão **A DEFINIR** em `SECURITY.md`.

Decisões compartilhadas: o token identifica a conta, não a barbearia (a barbearia vem por cabeçalho, 0005); dados pessoais nunca em logs; consentimento com data e versão.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Qualquer pessoa que use a plataforma (futuro cliente, barbeiro ou administrador) |
| Decisão ou ação que muda | A pessoa passa a ter identidade própria e sessões controláveis |
| Resultado esperado | Cadastro, login, logout e encerramento de sessões funcionando com segurança |
| Métrica de sucesso | Fluxos cobertos por E2E; token roubado e reutilizado após refresh invalida a sessão |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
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

## 5. Fluxos e estados

- **Caminho feliz:** cadastrar → logar → acessar a área autenticada → sair.
- **Vazio:** sem sessões além da atual, a lista mostra só a sessão corrente.
- **Carregando:** botões em estado de envio, sem permitir duplo envio.
- **Erro:** validação por campo, credenciais inválidas, bloqueio temporário, falha de rede; mensagens sem detalhes internos.
- **Sucesso parcial:** conta criada, mas falha de rede antes do login → a pessoa faz login normalmente.
- **Cancelamento/retry:** token de acesso expirado renova com o refresh de forma transparente; refresh inválido leva ao login.

## 6. Acceptance Criteria

- [ ] Given um e-mail novo, When conclui o cadastro com aceite, Then consegue logar.
- [ ] Given um refresh usado duas vezes, When a segunda chamada ocorre, Then a sessão é encerrada.
- [ ] Given uma sessão encerrada em outro dispositivo, When renova o token, Then recebe recusa.
- [ ] Given senha errada repetida, When excede o limite, Then é bloqueada temporariamente.
- [ ] Given os testes E2E (Playwright), When rodam, Then cobrem cadastro, login, logout e renovação.
- [ ] Given o log da execução, When inspecionado, Then não contém dado pessoal.

## 7. O que fazer

1. Modelar conta, sessão e registro de consentimento, com migrations.
2. Implementar o domínio (regras de senha, rotação de refresh, detecção de reuso) com TDD.
3. Implementar os casos de uso e os endpoints (`/v1/autenticacao/...`, nomes em português sem acento).
4. Implementar a guarda de autenticação e o mecanismo de limite de requisições (por conta e por origem), ambos reutilizáveis; as specs 0004, 0005 e 0007 reutilizam o limite (hoje A DEFINIR em `API.md`).
5. Criar as telas web e o consumo pelo cliente gerado.
6. Registrar o ADR com as decisões de 2026-12-22 (Argon2id, política de senha, prazos, armazenamento na web, limite de tentativas) e com os parâmetros de custo do Argon2id, confirmados pelo responsável.

## 8. O que não fazer

- Não alterar algoritmo, prazos ou política de senha decididos sem nova confirmação do responsável.
- Não guardar token da web fora do desenho decidido (refresh em cookie `httpOnly`, token de acesso em memória).
- Não incluir telefone, CPF ou data de nascimento no cadastro de conta (premissa abaixo).
- Não implementar papéis, vínculos nem recuperação de senha aqui.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0002 para as convenções de banco e o papel de aplicação | Executar depois da 0002 |
| Risco | Falha de segurança em autenticação própria (decisão difícil de reverter) | TDD no domínio, testes de rotação e de reuso, revisão do Advisor |
| Risco | Enumeração de contas pelo cadastro ou pelo login | Mensagens e tempos equivalentes; limite de tentativas |
| Risco | Texto dos termos ainda não definido | Usar texto provisório explicitamente marcado, com versão |

## 10. Resultado

- **Comando/verificação:** testes unitários do domínio, de integração e E2E Playwright (API e web) dos fluxos.
- **Evidência esperada:** testes verdes, incluindo reuso de refresh e limite de tentativas.
- **Comportamento observável:** a pessoa cadastra, loga, vê e encerra sessões e sai.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): hash Argon2id; senha de no mínimo 8 caracteres com maiúscula, número e símbolo; acesso 15 min e refresh 30 dias com rotação; web com refresh em cookie `httpOnly` (SameSite e proteção contra CSRF no refresh) e acesso em memória; limite de 5 falhas em 15 min por conta e origem, bloqueio de 15 min | segurança da autenticação (ADR 0006) | — | Bruno Lucildo |
| Decidido (2026-12-22): custo do Argon2id (memória, iterações, paralelismo) segue a recomendação atual da OWASP; confirmado em 2026-12-22: memória 19456 KiB, 2 iterações, paralelismo 1 | segurança e desempenho do login | — | Bruno Lucildo |
| Decidido (2026-12-22): a conta guarda só nome, e-mail e senha; telefone, CPF e data de nascimento ficam no cadastro de cliente ou de profissional | minimização (LGPD) | — | Bruno Lucildo |
| Decidido (2026-12-22): texto provisório, marcado e versionado; o texto definitivo e a versão inicial seguem A DEFINIR | consentimento | Não | Bruno Lucildo |
| Decidido (2026-12-22): confirmação de e-mail no cadastro fica fora da Fase 1 (backlog); a conta vale logo após o cadastro | segurança do cadastro e escopo | — | Bruno Lucildo |
| Decidido (2026-12-22): cadastro com e-mail já usado informa "e-mail já cadastrado" (enumeração mitigada pelo limite de tentativas; login e recuperação permanecem neutros) | enumeração de contas x experiência | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | R1 e R5 com critérios testáveis; mecanismo de rate limit atribuído a esta spec; pergunta sobre enumeração no cadastro | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
| 2026-12-22 | Pendências do quiz de 2026-12-22 respondidas | Quiz de pendências da Fase 1 |
