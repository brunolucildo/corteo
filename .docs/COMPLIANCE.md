# COMPLIANCE — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo; cadastro com consentimento versionado (spec 0003, texto provisório), auditoria de acesso (spec 0005), profissionais (spec 0007), clientes (spec 0009), app mobile (spec 0010) e agendamentos (spec 0011, §3.5) implementados
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

> Este documento **não é parecer jurídico**. Onde o responsável não sabe a resposta, o item fica **A DEFINIR**, com quem deve responder.

## 1. Norma aplicável

- **LGPD**, obrigatória desde o início (confirmado por Bruno Lucildo em 2026-12-22, contexto inicial §7).
- Contexto: hoje o Corteo é projeto de portfolio, sem usuários reais. A obrigação foi assumida como requisito de projeto, com efeito imediato no desenho.

> ⚠ A DEFINIR: se alguma outra norma se aplica (ex.: regras do gateway de pagamento) — impacto: dados e fluxos de cobrança — dono: Bruno Lucildo

## 2. Dados cobertos

Nome, e-mail, telefone, CPF e data de nascimento (R5C). Finalidade formal e base legal de cada um: **A DEFINIR** (ver `DATA.md` seção 3).

## 3. Decisões já tomadas

| Tema | Decisão | Origem |
| --- | --- | --- |
| Pedido de exclusão | **Anonimizar** dados pessoais e manter registros de histórico e financeiro (ADR 0014) | R5C |
| Consentimento | Registrar aceite de termos e política de privacidade com **data e versão** | R5C |
| Auditoria | Registro das operações administrativas (4 grupos em `SECURITY.md`) | R5C |
| Logs | Nunca registrar senhas, tokens, dados pessoais ou payload completo de webhooks | R5B |
| Dados em teste | Sem dados reais de pessoas em teste, exemplo ou log | `RULES.md` |

### 3.1 Dados da conta e consentimento (spec 0003, implementado)

| Dado | Onde | Observação |
| --- | --- | --- |
| Nome, e-mail, hash Argon2id da senha | `conta` | sem telefone, CPF ou data de nascimento no cadastro; senha nunca em claro nem em log |
| Aceite de termos e de privacidade, com **data e versão** | `consentimento` (um registro por documento) | caixas começam desmarcadas; o cliente envia a versão exibida e a API recusa versão desatualizada; **texto e versão provisórios** (`2026-12-22-provisorio`), marcados como tal nas páginas `/termos` e `/privacidade` |
| Rótulo grosso do agente, datas e encerramento da sessão | `sessao` | **sem IP e sem origem**; o `User-Agent` bruto não é gravado (minimização) |
| Hash do refresh token | `sessao_refresh` | só SHA-256; o token não é recuperável |
| SHA-256 do token de redefinição, validade e uso | `redefinicao_senha` | sem o token em claro; retenção A DEFINIR; o e-mail da redefinição só contém o link e nunca é logado |
| HMAC do par e-mail + IP (ou do IP) e contadores | `limite_tentativa` | sem e-mail nem IP em claro; serve à segurança (força bruta) |

Logs de requisição e de erro não têm e-mail, senha, token, cookie, IP, chave do limite nem `User-Agent` (teste de vazamento, `TESTING.md`). A resposta do cadastro e do login é neutra onde possível; o `409` do cadastro revela a existência do e-mail e por isso é limitado (ADR 0022).

> ⚠ A DEFINIR: retenção de `sessao`, `sessao_refresh`, `limite_tentativa` e `consentimento` (hoje nada é apagado) — impacto: jobs de limpeza — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: texto e versão definitivos dos termos e da privacidade; base legal do tratamento da conta e dos registros de segurança — impacto: cadastro — dono: Bruno Lucildo

### 3.2 Vínculos, auditoria, profissionais e horários (specs 0005, 0007 e 0008, implementado)

| Dado | Onde | Observação |
| --- | --- | --- |
| Conta, barbearia, papel, estado e datas | `vinculo` | liga uma pessoa a uma barbearia; o administrador vê **nome**, papel, estado e data, sem e-mail; resposta sem cache |
| Identificadores de ator e alvo, ação, data e papel anterior e novo | `auditoria` | sem nome, e-mail ou outro dado pessoal além de identificadores; consulta só pelo administrador |
| Nome de exibição do profissional | `profissional` | visível a qualquer vínculo ativo da barbearia enquanto ativo |
| Ligação do profissional à conta | `profissional.conta_id` | só o identificador; o administrador vê apenas se há conta |
| E-mail informado para associar | não é gravado | usado só para localizar a conta; não é devolvido nem logado |
| Conta associada ou removida | `auditoria` (`detalhes.contaId`) | só identificadores; sem consulta pela API |
| HMAC da conta do ator e contador de buscas | `limite_tentativa` | segurança (enumeração de e-mails) |
| Jornada e exceções do profissional (datas e horas em que não trabalha) | `jornada_faixa`, `jornada_intervalo`, `folga`, `ausencia`, `bloqueio` | rotina de uma pessoa; as regras são só do administrador; os demais vínculos veem apenas as janelas livres, sem a causa |
| Motivo de ausência ou bloqueio (texto livre, 1 a 200) | `ausencia.motivo`, `bloqueio.motivo` | **só o administrador lê**; nunca em log, erro, auditoria ou disponibilidade; a tela pede para não informar dados de saúde (dado sensível), mas nada impede o texto; apagado junto com a regra |
| Id da barbearia escolhida | `localStorage` do navegador (`corteo.barbearia`) | só o id; apagado ao sair pela interface |

A CLI `vinculo:criar-administrador` recebe o e-mail como argumento e nunca o imprime; o argumento pode ficar no histórico do terminal de quem a executa.

> ⚠ A DEFINIR: retenção de `vinculo` e `auditoria` e efeito da anonimização (ADR 0014) sobre eles — impacto: LGPD — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: retenção de `profissional` e efeito da anonimização (ADR 0014) sobre nome de exibição e ligação à conta — impacto: LGPD — dono: Bruno Lucildo (validar com profissional jurídico)

> ⚠ A DEFINIR: retenção das regras de horário (hoje as passadas permanecem até serem removidas), tratamento de um motivo que contenha dado sensível e efeito da anonimização (ADR 0014) sobre `motivo` — impacto: LGPD — dono: Bruno Lucildo (validar com profissional jurídico)

### 3.3 Clientes (spec 0009, implementado)

| Dado | Onde | Quem vê | Observação |
| --- | --- | --- | --- |
| Nome | `cliente.nome` | administrador da barbearia | obrigatório; no cadastro automático, copiado da conta |
| Telefone e e-mail de contato | `cliente.telefone`, `cliente.email` | administrador (lista e detalhe) | opcionais, não verificados; o e-mail da conta **não** é copiado |
| CPF | `cliente.cpf` | administrador: mascarado na lista, completo no detalhe e na edição | opcional |
| Data de nascimento | `cliente.data_nascimento` | administrador, só no detalhe e na edição | opcional |
| Ligação à conta | `cliente.conta_id` | ninguém vê o identificador; só se há conta | |
| Criação, alteração e estado | `auditoria` | sem consulta pela API | só identificadores e nomes de campos |

Desativar não apaga dados nem tira o acesso da conta. Nenhum campo vai para log, mensagem de erro ou auditoria. Não há exclusão nem anonimização (backlog, ADR 0014).

> ⚠ **Condição para usar dados reais** (A DEFINIR, dono: Bruno Lucildo, validar com profissional jurídico): **finalidade, base legal e retenção** do cadastro de clientes, em especial de telefone, CPF e data de nascimento, e o efeito da anonimização sobre ele. Enquanto isso, só dados fictícios.

### 3.4 Dados no aparelho (spec 0010, implementado)

| Dado | Onde | Observação |
| --- | --- | --- |
| Refresh token | armazenamento seguro do aparelho (`expo-secure-store`, chave `corteo.renovacao`) | apagado ao sair, mesmo sem rede, e quando a API o recusa |
| Id da barbearia escolhida | mesmo armazenamento (`corteo.barbearia`) | só o id; apagado ao sair ou perder a sessão |
| Nome, e-mail e senha digitados | só a memória da tela | não são persistidos nem vão para log |

O token de acesso fica só em memória. No iOS, o Keychain pode sobreviver à desinstalação (não verificado).

### 3.5 Agendamentos (spec 0011, implementado)

| Dado | Onde | Quem lê |
| --- | --- | --- |
| Vínculo com o cliente (`cliente_id`), horário, serviços, preço e histórico | `agendamento` e tabelas filhas | administrador; o próprio cliente; o barbeiro do agendamento (do cliente, só o nome) |
| Observações (texto livre, até 300) | `agendamento.observacoes` | administrador, o cliente e o **barbeiro** do agendamento, só no detalhe |
| Motivo do cancelamento (texto livre, até 200) | `agendamento.motivo_cancelamento` | só o administrador |

- Texto livre pode conter dado pessoal, inclusive sensível; não há filtro. Não vai para log, erro, evento nem auditoria.
- O evento e a auditoria guardam só identificadores, horários e papel.
- Não há exclusão, anonimização nem prazo de retenção: ⚠ A DEFINIR, condição para usar dados reais — dono: Bruno Lucildo.

## 4. Pontos que precisam de parecer ou de decisão do responsável

> ⚠ A DEFINIR: base legal de cada tratamento (consentimento, execução de contrato, outra) — impacto: cadastro e cobrança — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: prazos de retenção por tipo de dado — impacto: jobs de limpeza e anonimização — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: texto dos termos de uso e da política de privacidade — impacto: tela de cadastro — dono: Bruno Lucildo
> ⚠ A DEFINIR: processo para os direitos do titular (acesso, correção, exclusão, portabilidade) — impacto: telas e fluxos — dono: Bruno Lucildo
> ⚠ A DEFINIR: tratamento de incidentes e comunicação — impacto: operação — dono: Bruno Lucildo
> ⚠ A DEFINIR: papel de controlador e operador, já que o produto é SaaS multi-tenant (a barbearia versus o Corteo) — impacto: contratos e termos — dono: Bruno Lucildo (validar com profissional jurídico)
> ⚠ A DEFINIR: uso de CPF e data de nascimento (se a minimização exigir menos dados) — impacto: schema — dono: Bruno Lucildo

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| LGPD obrigatória desde o início | decidido | confirmação 2026-12-22 | todo o projeto | — |
| Anonimização na exclusão | sugestão aprovada | R5C, 2026-12-22 | modelo de dados | — |
| Lista de acessos sem e-mail e auditoria só com identificadores | premissa não confirmada (ADRs 0025 e 0026) | spec 0005 | LGPD | Bruno Lucildo |
| Nome de exibição e ligação à conta; e-mail usado só para localizar | premissa não confirmada (ADR 0029) | spec 0007 | LGPD | Bruno Lucildo |
| Motivo livre opcional ou obrigatório conforme o tipo, só para o administrador, fora de logs e da disponibilidade | premissa não confirmada (ADR 0030) | spec 0008 | LGPD | Bruno Lucildo |
| Cadastro de clientes: campos além do nome opcionais, só o administrador vê, CPF mascarado; dados reais condicionados a finalidade, base legal e retenção | premissa não confirmada (ADR 0031) | spec 0009 | LGPD | Bruno Lucildo |
| Consentimento com data e versão | sugestão aprovada | R5C, 2026-12-22 | cadastro | — |
| Recuperação de senha: e-mail só com o link, token só como hash, sem e-mail/token/corpo em log, limite por origem 10/h e texto do e-mail provisórios | premissa não confirmada (ADR 0024) | spec 0004 | recuperação | Bruno Lucildo |
| Dados da conta, aceite versionado provisório e minimização da sessão (sem IP nem origem) | premissa não confirmada (ADRs 0021 e 0022) | spec 0003 | cadastro | Bruno Lucildo |
| Base legal, retenção, termos, direitos do titular, incidentes, controlador e operador | A DEFINIR | R5C | LGPD | Bruno Lucildo |
| Agendamentos: texto livre (observações visíveis ao barbeiro; motivo só ao administrador), sem retenção definida | premissa não confirmada (ADR 0033) | spec 0011 | LGPD | Bruno Lucildo |
