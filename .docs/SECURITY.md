# SECURITY — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo; autenticação implementada na spec 0003 (login, sessões, limite de tentativas), recuperação de senha na spec 0004 (ADR 0024), vínculos, permissões por papel e auditoria de acesso na spec 0005 (ADRs 0025 e 0026) e profissionais com conta associada na spec 0007 (ADR 0029); cadastro de clientes na spec 0009 (ADR 0031); app mobile com token no cofre do aparelho na spec 0010 (ADR 0032); agendamentos na spec 0011 (ADR 0033)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Ameaças identificadas a partir dos requisitos

| Ameaça | Mitigação aprovada | Pendência |
| --- | --- | --- |
| Vazamento de dados entre barbearias | `tenant_id` em toda tabela, filtro na aplicação e **RLS** (ADR 0004) | propagação do tenant: configuração local à transação, dois papéis de banco, executor transacional fail-closed (implementado na spec 0002; ADR 0020 `proposto`) |
| Dois agendamentos simultâneos no mesmo horário | restrição de exclusão no banco (ADR 0009) | — |
| Pagamento processado em duplicidade | registro do evento do gateway com idempotência (`API.md` 4) | mecanismo: A DEFINIR |
| Notificação de pagamento falsa | **A DEFINIR** | validação do webhook: A DEFINIR |
| Acesso indevido por papel | autorização por perfis e permissões, papel no vínculo (ADR 0005) | modelo de permissões: três papéis fixos, um por vínculo (decidido em 2026-12-22) |
| Roubo de sessão ou token | token de acesso curto, refresh com rotação, sessões em tabela (ADR 0006) | prazos: acesso 15 min, refresh 30 dias absolutos; reuso de refresh encerra a sessão (spec 0003, ADRs 0021 e 0023 `proposto`) |
| Exposição de dados pessoais em logs | lista "nunca logar" (`OBSERVABILITY.md`) | teste de vazamento nos fluxos de conta e sessão (spec 0003) |
| Força bruta e enumeração de contas | limite por e-mail + IP no login e por IP no cadastro, resposta neutra e mesmo trabalho com conta inexistente (ADR 0022 `proposto`) | premissas do limite não confirmadas (§2.2) |
| CSRF no refresh por cookie | `SameSite=Strict`, `Origin` fixo e cabeçalho próprio (ADR 0023 `proposto`) | exige web e API no mesmo site |

## 2. Autenticação e autorização

- **Autenticação própria** no NestJS: token de acesso curto, refresh com rotação, sessões em tabela, hash de senha forte (ADR 0006).
- Funcionalidades exigidas (contexto §3.1): login e logout, recuperação de senha (por e-mail), permissões por perfil, gerenciamento de usuários, ativação e desativação de contas, controle de sessões.
- O **papel** vem do vínculo da conta com a barbearia.

> **Decidido (2026-12-22, spec 0003):** hash Argon2id com custo m=19456 KiB, t=2, p=1 (perfil da OWASP; **confirmado pelo responsável**); senha com no mínimo 8 caracteres, com maiúscula, número e símbolo; token de acesso de 15 minutos e refresh de 30 dias com rotação; na web, refresh em cookie `httpOnly` e token de acesso em memória; bloqueio de 15 minutos após 5 falhas em 15 minutos por conta e origem (recuperação de senha: 3 pedidos por hora por conta; link de redefinição válido por 1 hora). Confirmação de e-mail no cadastro fica fora da Fase 1.
### 2.1 Implementado na spec 0003 (ADRs 0021 a 0023, `proposto`)

- **Senha:** Argon2id por `node:crypto` (`engines` `>=24.7`), sal de 16 bytes, formato PHC, `timingSafeEqual`; no máximo 128 caracteres (e-mail 254, nome 120). O hash roda fora da transação. Conta inexistente executa uma verificação com hash fictício de mesmos parâmetros, para igualar tempo e resposta (R5).
- **Token de acesso:** JWT HS256 (`jose`) de 15 minutos com `sub`, `sid`, `iss`, `aud`, `iat`, `exp`; a guarda global (nega por padrão; `@Publica()` nas rotas abertas) confere se a sessão segue ativa, então sair ou encerrar uma sessão vale na hora.
- **Sessões e refresh:** `sessao` e `sessao_refresh` guardam só o SHA-256 do refresh (token de 32 bytes aleatórios). Renovação sob `SELECT … FOR UPDATE`; reuso encerra a sessão inteira; prazo de 30 dias **absoluto** desde o login. Sessão de outra conta responde `404`. Tabelas globais sem RLS, com `REVOKE … FROM PUBLIC` e privilégio por coluna (`DATA.md` §7).
- **Web:** refresh em cookie `HttpOnly; Secure; SameSite=Strict; Path=/v1/autenticacao`, acesso só em memória; CSRF por `Origin` = `WEB_ORIGEM` mais o cabeçalho `X-Corteo-Requisicao`; clientes não-web usam o modo `corpo`. Respostas com token levam `Cache-Control: no-store`.
- **Erros e logs:** `403` (CSRF), `429` com `Retry-After`, `503` neutro com o banco fora; JSON malformado não ecoa o corpo. Os logs só têm método, caminho sem query, status, duração e `correlationId`; nunca e-mail, senha, token, cookie, IP, chave do limite nem `User-Agent`.

### 2.1.1 Recuperação de senha (spec 0004, ADR 0024 `proposto`)

Pedido responde `202` fixo (neutro por construção; busca, token e envio rodam depois da resposta). Token de 32 bytes aleatórios, só o SHA-256 guardado, 1 h, uso único; novo pedido invalida os anteriores. Link com **fragmento** (`#token=`), `Referrer-Policy: no-referrer`, token só no corpo do `POST`; base do link de `WEB_ORIGEM`. Redefinição atômica: aplica a política de senha, encerra **todas** as sessões e zera o limite de login. Limites: 3/h por conta e 10/h por origem (premissa não confirmada; risco: terceiro pode esgotar a cota da vítima). Falha de envio registra só evento, tipo e `correlationId`. Risco aceito: queda do processo perde o envio.

### 2.2 Limite de tentativas (ADR 0022)

Login: 5 falhas em 15 min por **e-mail + IP**, bloqueio de 15 min; cadastro: 5 respostas `409` em 15 min **por IP** (reserva atômica depois do conflito; o excedente concorrente vira `429`). Chave HMAC (`LIMITE_SEGREDO`), reserva atômica antes do Argon2, `429` idêntico para conta existente ou não. `TRUST_PROXY` desligado por padrão (o `X-Forwarded-For` é forjável). Falha fechada se o segredo faltar.

**Busca de conta por e-mail (spec 0007, ADR 0029 `proposto`):** 10 buscas em 15 min por **conta do ator**, bloqueio de 15 min, `429` com `Retry-After`. Sucesso também conta e o contador nunca é zerado; e-mail malformado não consome.

> **Premissas não confirmadas (spec 0003):** (1) o refresh de 30 dias é prazo absoluto desde o login; (2) "por conta e origem" significa o par e-mail + IP; (3) o limite do cadastro é 5 em 15 min por origem; (4) renovação simultânea com o mesmo refresh é tratada como reuso e encerra a sessão, e uma resposta de renovação perdida obriga a novo login (sem janela de tolerância). Valem até o responsável aceitar os ADRs 0021 a 0023.

> **Decidido (2026-12-22, spec 0005):** três papéis fixos (cliente, barbeiro, administrador), um por vínculo; permissões granulares configuráveis ficam fora.

### 2.3 Autorização por barbearia (spec 0005, ADR 0025 `proposto`)

Guardas globais que negam por padrão (`GuardaAutenticacao` e depois `GuardaBarbearia`); contrato de marcações e respostas em `API.md` §2.1. O vínculo é conferido a cada requisição: desativar ou rebaixar vale na hora, sem encerrar sessões. O último administrador ativo não pode ser desativado nem rebaixado. A entrada por código tem resposta única para código inválido e limite por conta (5 tentativas sem vínculo criado em 15 min). Antes de haver barbearia, a leitura de vínculos usa uma política RLS só de `SELECT` por `conta_id` do token (`DATA.md` §8).

**Matriz de permissões** (Fase 1 e núcleo da Fase 2; serviços e categorias aplicados na spec 0006, profissionais na 0007, horários na 0008 e clientes na 0009; alterá-la exige confirmação):

| Capacidade | Cliente | Barbeiro | Administrador |
| --- | --- | --- | --- |
| Consultar os próprios vínculos e entrar por código | sim | sim | sim |
| Gerenciar acessos e ler a auditoria de acesso | não | não | sim |
| Serviços e categorias: consultar ativos / alterar (0006) | sim / não | sim / não | sim / sim |
| Profissionais: consultar ativos / alterar (0007) | sim / não | sim / não | sim / sim |
| Horários: consultar / configurar (0008) | sim / não | sim / não | sim / sim |
| Clientes: consultar e alterar (0009) | não | não | sim |
| Agendamentos: criar (0011, Fase 2) | sim, só para si | não | sim |
| Agendamentos: consultar (0011) | os seus | os do seu profissional | todos |
| Agendamentos: cancelar (0011) | o seu, até 2 h antes | não | antes do início |
| Agendamentos: observações / motivo e ator do histórico (0011) | sim / não | sim / não | sim / sim |
| Agenda: editar, ler a agenda, contagem e profissionais disponíveis (0014) | não | não | sim |
| Horários disponíveis: consultar (0012) | sim, de 1 h a 7 dias | sim | sim |
| Horários disponíveis: desconsiderar um agendamento (0012) | só o seu | não | qualquer um |

A web esconde o que o papel não permite, mas quem decide é a API.

**Catálogo (spec 0006):** escrita só com `@Papeis('administrador')`; cliente e barbeiro veem apenas ativos (id inativo responde `404`, filtro `estado` responde `403`). Toda consulta filtra por `tenant_id` além da RLS; categoria de outra barbearia recebe a mesma resposta de inexistente, e a FK composta a barra no banco. Busca e ordenação são parametrizadas, com lista permitida de campos. Sem dado pessoal; alterações do catálogo não são auditadas.

**Profissionais (spec 0007, ADR 0029 `proposto`):** escrita, inclusive associar e remover conta, só com `@Papeis('administrador')`, e o ator é reconfirmado sob trava na mesma transação da mudança de vínculo. Cliente e barbeiro veem só ativos, sem `contaAssociada` e sem serviços inativos. O e-mail serve só para localizar a conta: não é devolvido, gravado nem logado. A resposta de "sem conta" revela ao administrador se um e-mail tem cadastro (risco aceito como premissa, limitado em §2.2). Remover a conta encerra o acesso de barbeiro na hora; desativar o profissional não.

**Horários (spec 0008, ADR 0030 `proposto`):** regras (ler e gravar) só com `@Papeis('administrador')`; a disponibilidade é dos três papéis e devolve apenas janelas. Regra é buscada por barbearia **e** profissional, com `404` único, o que impede alterar regra alheia trocando o id; FK composta barra no banco a referência a profissional de outra barbearia. Entradas limitadas (10 trechos por lista, 7 dias por consulta, motivo de 200). O `motivo` não vai para log, erro, auditoria nem disponibilidade. O ator não é reconfirmado dentro da transação (diferente da associação de conta) e horários não são auditados (premissas).

**Clientes (spec 0009, ADR 0031 `proposto`):** dado pessoal; as quatro rotas só com `@Papeis('administrador')`, com filtro por `tenant_id` além da RLS. CPF mascarado na lista e nas respostas de escrita; completo só no detalhe. `contaId` não sai nem entra. Entrar por código não se liga a cadastro manual com o mesmo e-mail (não verificado). O `409` de CPF não identifica o outro cliente. O erro do driver traz o CPF: o repositório o troca por erro de domínio, e logs registram só o tipo. Na web, o termo buscado e o CPF não vão para a URL nem para o `localStorage`. O ator não é reconfirmado na transação e a leitura do CPF não é auditada (premissas).

**Agendamentos (spec 0011, ADR 0033 `proposto`):** o escopo do papel é somado a toda consulta, além da RLS; consulta fora do escopo é `404`, cancelamento alheio na mesma barbearia é `403`. Do cliente, barbeiro e cliente recebem só o nome. Observações são texto livre e podem conter dado pessoal; também o barbeiro do agendamento as lê. Observações e motivo não vão para log, erro, evento nem auditoria: o erro do banco que os traz é trocado por erro de domínio sem `cause`. O `409` não revela o outro agendamento. O ator não é reconfirmado na transação (premissa).

**Agenda do administrador (spec 0014, ADR 0036 `proposto`):** as rotas novas e o `PATCH` só com `@Papeis('administrador')`, com filtro por `tenant_id` além da RLS; agendamento de outra barbearia é `404`. A agenda não traz observações nem motivo (de exceção ou de cancelamento). O aviso de afetados devolve só identificador, data e hora. No banco, `cliente_id`, `origem` e autor continuam sem `UPDATE`, e o item só pode ser apagado, não alterado. O ator não é reconfirmado na transação (premissa).

**Horários disponíveis (spec 0012, ADR 0034 `proposto`):** a resposta só traz instantes e horas; não revela cliente, agendamento, motivo da indisponibilidade nem qual profissional está livre em "qualquer". Toda leitura filtra por barbearia, além da RLS; agendamento a desconsiderar de outra barbearia é `404`, e o de outro cliente, `403`. A janela do cliente também vale na criação. Entradas limitadas (uma data, até 20 serviços); não há limite de requisições próprio para a rota.

### 2.4 App mobile (spec 0010, ADR 0032 `proposto`)

- Usa o modo `corpo`: sem cookie nem cabeçalho de CSRF. Só o **refresh** é persistido, no `expo-secure-store` (`WHEN_UNLOCKED_THIS_DEVICE_ONLY`), junto do id da barbearia escolhida; o token de acesso fica em memória.
- Sair sempre apaga os tokens do aparelho; sem rede, a sessão pode seguir ativa no servidor, e o app avisa. `401` mesmo após renovar também apaga o refresh.
- O app não escreve em log (`no-console` no ESLint e teste do fluxo), não mostra corpo bruto de erro e não põe dado pessoal nem token em parâmetro de rota.
- HTTP simples só em desenvolvimento; build de loja exige HTTPS (Fase 4). `EXPO_PUBLIC_*` é público: nunca pôr segredo.
- **Não verificado:** comportamento do cofre em aparelho real; no iOS, o Keychain pode sobreviver à desinstalação; `logcat` em execução.

### 2.5 Fluxo de tempo real (spec 0013, ADR 0035 `proposto`)

- `GET /v1/eventos` usa as mesmas guardas; o token vai só no cabeçalho, nunca na URL nem em log. O log do fim do fluxo não traz conta nem barbearia.
- **Janela de revogação de até cerca de 25 s:** sair, encerrar a sessão, desativar o vínculo ou trocar o papel vale na hora nas rotas comuns, mas em uma conexão já aberta só na próxima revalidação. Passam apenas identificadores. Nada é entregue depois do fim do token.
- Filtro único que nega por padrão: a barbearia é comparada primeiro; o payload não leva `clienteId`, ator, nome ou contato.
- Limites contra abuso: 5 conexões por conta e corte de quem não lê (64 KiB). Não há limite de taxa para abrir o fluxo.

## 3. Segredos

- Nunca commitar `.env`, chave, token ou credencial (`RULES.md`).
- Credenciais de Mercado Pago, Resend, Supabase e Expo ficam fora do repositório.
- **Segredos de assinatura:** `JWT_SEGREDO` (assina o token de acesso) e `LIMITE_SEGREDO` (chave do HMAC do limite), cada um com no mínimo 32 bytes aleatórios; a API recusa subir sem eles (validação em `main.ts`, mensagem só com o nome da variável). `.env.example` traz placeholders; CI e E2E usam valores fictícios próprios. Trocar `JWT_SEGREDO` invalida todos os tokens de acesso em circulação; trocar `LIMITE_SEGREDO` zera na prática os contadores.
- **Banco:** duas credenciais separadas, `DATABASE_URL` (papel `corteo_app`, usado pela API) e `DATABASE_ADMIN_URL` (papel `corteo_admin`, `BYPASSRLS`, só para migrations e CLI); a senha do superusuário `POSTGRES_PASSWORD` só serve ao Compose e ao `pnpm db:papeis`. A API nunca usa `DATABASE_ADMIN_URL` (regras do dependency-cruiser controlam os imports); no ambiente local ela chega ao processo pelo `.env` compartilhado, e em ambiente publicado essa variável não deve ser fornecida à API. Scripts e CLI não imprimem URL nem senha. `.env.example` só tem placeholders; o CI usa valores fictícios.

> ⚠ A DEFINIR: onde os segredos ficam em cada ambiente — impacto: infraestrutura — dono: Bruno Lucildo

## 4. Dados pessoais

Coletados: nome, e-mail, telefone, CPF e data de nascimento (R5C). Nunca aparecem em logs. Exclusão por anonimização (ADR 0014). Ver `COMPLIANCE.md`.

## 5. Isolamento entre tenants

Ver `ARCHITECTURE.md` seção 6, `DATA.md` seção 6 e ADRs 0004 e 0020. Implementado na spec 0002:

- **Barreiras:** `tenant_id` + RLS forçada (`FORCE`) + papel de aplicação sem `BYPASSRLS` + configuração local à transação; sem tenant, zero linhas. O executor transacional recusa papel com `SUPERUSER` ou `BYPASSRLS` (falha fechada) e valida que o identificador da barbearia é um UUID.
- **O que a aplicação não consegue** (provado em teste): desligar a RLS (`SET row_security = off` faz a leitura falhar), assumir `corteo_admin`, `TRUNCATE`, ler ou gravar dados de outra barbearia, trocar o `tenant_id` de uma linha por `UPDATE`, alterar `barbearia`.
- **O que a RLS não cobre:** SQL injection (roda dentro do tenant da transação), o papel administrativo (`BYPASSRLS`) e a verificação de chave estrangeira (use FK composta `(tenant_id, id)`); detalhes em `DATA.md` §6.4.
- **Testes:** catálogo em `TESTING.md` §4.3; rodam em `pnpm test:integration`, fora do gate de merge.

## 6. Auditoria

Registro de operações administrativas relevantes (contexto §7), nos grupos aprovados:

- agendamentos: criar, editar, cancelar, reagendar por administrador;
- financeiro: pagamento manual, regularização, comissão marcada como paga;
- acesso: ativar e desativar contas, mudar permissões;
- planos: alterar, suspender, cancelar assinatura.

**Implementado (spec 0005, ADR 0026 `proposto`):** grupo `acesso` (vínculo criado, papel alterado, ativado, desativado). Registro por barbearia com ator (`conta` ou `cli`), ação, alvo, data e, quando cabe, papel anterior e novo; **sem dado pessoal**. Gravado na mesma transação da mudança; a aplicação só insere e lê. Consulta só pelo administrador da barbearia (`GET /v1/acessos/auditoria`). O grupo `agendamentos` começou na spec 0011; os outros dois chegam depois.

**Implementado (spec 0007):** grupo `profissionais` (ativado, desativado, conta associada, conta removida), com `contaId` em `detalhes` nas duas últimas; associar e remover também geram os registros de vínculo do grupo `acesso`. Criar, renomear e trocar serviços não são auditados. Não há rota de consulta do grupo `profissionais`. Esse grupo não está entre os quatro aprovados acima (premissa não confirmada).

**Implementado (spec 0009):** grupo `clientes` (criado, alterado, ativado, desativado), alvo `cliente`; `detalhes.campos` traz só os **nomes** dos campos alterados. O cadastro automático tem como ator a conta que causou o vínculo; a migration e a CLI, `cli`. Sem rota de consulta. Grupo fora dos quatro aprovados acima (premissa não confirmada).

**Implementado (spec 0011):** grupo `agendamentos` (criado, cancelado), só quando o ator é administrador, alvo `agendamento`, sem `detalhes`. Gravado na transação do fato. Sem rota de consulta. **Spec 0014:** `agendamento.alterado`, só quando o ator é administrador e houve mudança, com `detalhes.campos` contendo apenas NOMES (`profissionalId`, `servicos`, `inicio`, `observacoes`).

> ⚠ A DEFINIR: retenção da auditoria e campos adicionais (os atuais são premissa) — impacto: LGPD — dono: Bruno Lucildo

## 7. Dependências e resposta a incidentes

> ⚠ A DEFINIR: política de atualização de dependências e verificação de vulnerabilidades — impacto: CI — dono: Bruno Lucildo
> ⚠ A DEFINIR: resposta a incidentes (por ser projeto de portfolio, definir o mínimo) — impacto: LGPD — dono: Bruno Lucildo

### Dívidas de segurança registradas (spec 0003)

- **Limite por IP no login para e-mails variados:** o limite é por e-mail + IP; um IP que tenta muitos e-mails diferentes não é bloqueado como um todo. Avaliar um segundo limite só por IP.
- **Agrupamento de IPv6 por /64:** endereços IPv6 hoje contam individualmente; um atacante com um bloco /64 contorna o limite. Agrupar pelo prefixo /64.
- **CSP e `frame-ancestors` na web:** a web ainda não envia `Content-Security-Policy` nem proteção contra enquadramento (clickjacking). Definir na hospedagem ou em `next.config.ts`.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Autenticação própria | decidido (cara de reverter, confirmada) | R3, 2026-12-22 | segurança | — |
| RLS e isolamento por tenant | decidido | R4, 2026-12-22 | segurança | — |
| Auditoria nos 4 grupos | decidido | R5C, 2026-12-22 | rastreabilidade | — |
| Lista "nunca logar" | decidido | R5B, 2026-12-22 | logs | — |
| Parâmetros de senha e tokens (exceto o custo do Argon2id, definido no plano) | decidido | quiz da Fase 1, 2026-12-22 | ADR 0006 | — |
| Modelo de permissões: três papéis fixos | decidido | quiz da Fase 1, 2026-12-22 | autorização | — |
| Validação do webhook | A DEFINIR | contexto §5.4 | financeiro | Bruno Lucildo |
| Segredos por ambiente | A DEFINIR | R5B | infraestrutura | Bruno Lucildo |
| Retenção da auditoria e campos adicionais | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Guardas por padrão, leitura por conta, matriz da Fase 1, limite da entrada por código por conta e campos da auditoria | premissa não confirmada (ADRs 0025 e 0026) | spec 0005 | autorização | Bruno Lucildo |
| Conta por e-mail (limite por conta do ator), acesso encerrado ao remover a conta e auditoria do grupo `profissionais` | premissa não confirmada (ADR 0029) | spec 0007 | autorização e LGPD | Bruno Lucildo |
| Horários só do administrador, disponibilidade para os três papéis, motivo restrito, sem auditoria | premissa não confirmada (ADR 0030) | spec 0008 | autorização e LGPD | Bruno Lucildo |
| Clientes só do administrador, CPF mascarado, auditoria do grupo `clientes` sem valores | premissa não confirmada (ADR 0031) | spec 0009 | autorização e LGPD | Bruno Lucildo |
| Matriz e projeção de agendamentos, observações visíveis ao barbeiro, auditoria do grupo `agendamentos` | premissa não confirmada (ADR 0033) | spec 0011 | autorização e LGPD | Bruno Lucildo |
| Consulta de horários para os três papéis, sem dado de terceiros, e desconsiderar por papel | premissa não confirmada (ADR 0034) | spec 0012 | autorização | Bruno Lucildo |
| Fluxo de eventos: janela de revogação de ~25 s, limite de 5 conexões, sem retomada | premissa não confirmada (ADR 0035) | spec 0013 | autorização | Bruno Lucildo |
| Atualização de dependências e incidentes | A DEFINIR | — | CI e LGPD | Bruno Lucildo |
| Argon2id m=19456 KiB, t=2, p=1 | decidido (confirmado pelo responsável) | spec 0003, 2026-12-22 | senhas | — |
| Argon2id por `node:crypto` (maturidade da API no Node 24; `@node-rs/argon2` como alternativa), JWT HS256 com `jose`, `sessao` e `sessao_refresh`, tabelas globais com grants por coluna | premissa não confirmada (ADR 0021) | spec 0003 | autenticação | Bruno Lucildo |
| Limite: HMAC, reserva atômica, `trust proxy` desligado, falha fechada; "conta e origem" = e-mail + IP; cadastro 5/15 min por origem | premissa não confirmada (ADR 0022) | spec 0003 | força bruta | Bruno Lucildo |
| Cookie `SameSite=Strict`, `Origin` + cabeçalho próprio, promessa única e `navigator.locks`; risco aceito de resposta de renovação perdida; mesmo site exigido | premissa não confirmada (ADR 0023) | spec 0003 | web e hospedagem | Bruno Lucildo |
| Refresh de 30 dias absoluto desde o login; renovação simultânea encerra a sessão | premissa não confirmada (ADRs 0021 e 0023) | spec 0003 | sessões | Bruno Lucildo |
| Retenção de `sessao`, `sessao_refresh` e `limite_tentativa` | A DEFINIR | spec 0003 | LGPD e jobs | Bruno Lucildo |
| Papéis de banco, executor fail-closed e regras do código administrativo | premissa não confirmada (ADR 0020) | spec 0002 | segurança | Bruno Lucildo |
