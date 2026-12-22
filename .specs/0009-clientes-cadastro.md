# 0009 — Cadastro de clientes

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** clientes-cadastro
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0005; ADRs 0004, 0005, 0014; `.docs/DATA.md` §3, `COMPLIANCE.md`, `OBSERVABILITY.md`

## 1. Escopo

### Dentro do escopo

- Cadastro e edição de **clientes** da barbearia pelo administrador: nome, telefone, e-mail, CPF e data de nascimento.
- Criação automática do cliente quando uma conta entra na barbearia por código (reação ao evento da 0005).
- Pesquisa por nome, telefone e e-mail; filtro por estado; ativação e desativação.
- Telas web do administrador.

### Fora do escopo

- Entrada da conta por código e criação do vínculo → 0005.
- Histórico de agendamentos e atendimentos → Fase 2.
- Planos contratados, histórico de pagamentos e inadimplência → Fase 3.
- Edição do perfil pelo próprio cliente e preferências de notificação → Fases 2 e 4 (app).
- Exclusão e anonimização a pedido do titular → backlog (ADR 0014).
- Importação em massa de clientes → backlog.

## 2. Contexto

O cliente é um registro **por barbearia**, ligado ou não a uma conta (um cliente pode ser cadastrado pelo administrador sem conta). Os dados pessoais coletados são nome, e-mail, telefone, CPF e data de nascimento (`DATA.md` §3); finalidade, base legal e retenção estão **A DEFINIR** e, por isso, os campos além de nome são opcionais e não são exigidos por esta spec.

Decisões compartilhadas: dados pessoais nunca em logs; `tenant_id` e RLS; só o administrador gerencia clientes; histórico não é apagado.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (gerencia); cliente (é cadastrado) |
| Decisão ou ação que muda | A barbearia passa a ter sua base de clientes, com busca e controle de estado |
| Resultado esperado | Registro de cada cliente, criado manualmente ou ao entrar por código |
| Métrica de sucesso | O administrador encontra qualquer cliente pela busca; todo vínculo de cliente tem um cadastro |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria e edita clientes (nome obrigatório; telefone, e-mail, CPF e data de nascimento opcionais) | Must | Given nome válido, When salva, Then o cliente é listado; Given nome vazio ou e-mail em formato inválido, Then é recusado |
| R2 | CPF, quando informado, é validado (formato e dígitos verificadores) e é único por barbearia | Must | Given CPF inválido ou repetido na barbearia, When salva, Then é recusado |
| R3 | Data de nascimento, quando informada, não pode estar no futuro | Must | Given data futura, When salva, Then é recusada |
| R4 | Quando uma conta ganha vínculo de cliente (evento da 0005), o cliente correspondente é criado com nome da conta e ligado a ela; vínculos anteriores à spec são reconciliados por migration | Must | Given uma conta que entra por código, When o vínculo é criado, Then existe um cliente ligado a essa conta; Given vínculos já existentes, When a migration roda, Then cada um tem cliente |
| R5 | A listagem tem busca por nome, telefone e e-mail, filtro por estado e paginação (convenção da 0006) | Must | Given 50 clientes, When busca por parte do nome, Then recebe o recorte correto |
| R6 | CPF aparece mascarado na listagem e completo apenas no detalhe, visível ao administrador | Must | Given a listagem, When inspeciona a resposta, Then o CPF vem mascarado |
| R7 | Ativar e desativar cliente; desativar não apaga dados nem histórico | Must | Given um cliente desativado, When consulta ativos, Then ele não aparece; o registro permanece legível |
| R8 | Somente administradores acessam o cadastro de clientes | Must | Given um barbeiro ou cliente, When chama a rota, Then recebe 403 |
| R9 | Dados isolados por barbearia com RLS | Must | Given clientes em A e B, When A lista, Then não vê os de B |
| R10 | Nenhum dado pessoal do cliente aparece em log, mensagem de erro ou registro de auditoria | Must | Given os fluxos, When inspeciona logs e auditoria, Then só há identificadores |
| R11 | Criação, edição e mudança de estado são auditadas (identificadores, sem dado pessoal) | Should | Given uma edição, When ocorre, Then existe registro sem os valores dos campos pessoais |
| R12 | Telas web de listagem, busca, criação, edição e detalhe, com estados vazio, carregando e erro | Should | Given nenhum cliente, When abre a lista, Then vê o estado vazio com ação de criar |

## 5. Fluxos e estados

- **Caminho feliz:** criar cliente (ou recebê-lo por entrada com código) → buscar → editar → desativar se preciso.
- **Vazio:** "Nenhum cliente" com ação de criar; busca sem resultado mostra "Nada encontrado".
- **Carregando:** esqueleto de lista; botões bloqueados no envio.
- **Erro:** validação por campo (CPF, data); falha de rede; conflito de CPF.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** descartar edição com aviso de alterações não salvas.

## 6. Acceptance Criteria

- [ ] Given um administrador, When cadastra um cliente com CPF válido, Then ele é encontrado pela busca por nome.
- [ ] Given um cliente que entra por código, When o vínculo é criado, Then aparece na lista.
- [ ] Given CPF repetido na mesma barbearia, When salva, Then é recusado.
- [ ] Given a listagem, When inspeciona a resposta, Then o CPF não vem completo.
- [ ] Given duas barbearias, When cada uma lista, Then cada uma vê só os seus clientes.
- [ ] Given os logs dos testes, When inspecionados, Then não há nome, e-mail, telefone ou CPF de cliente.
- [ ] Given o E2E (Playwright), When roda, Then cobre criar, buscar, editar e desativar.

## 7. O que fazer

1. Modelar `cliente` com `tenant_id`, RLS e migrations; incluir a reconciliação de vínculos existentes.
2. Implementar o domínio (validação de CPF e data, regras de estado) com TDD.
3. Implementar o tratamento do evento da 0005, os casos de uso e os endpoints (`/v1/clientes`).
4. Criar as telas web.
5. Escrever testes de integração (isolamento e papéis) e E2E, usando apenas dados fictícios.

## 8. O que não fazer

- Não usar dados reais de pessoas em teste, exemplo ou seed; CPFs de teste são gerados e fictícios.
- Não logar nem auditar valores de campos pessoais.
- Não exigir CPF ou data de nascimento antes de a finalidade estar definida.
- Não implementar anonimização, histórico de agendamentos nem inadimplência aqui.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0005 (vínculo de cliente, evento, papéis e auditoria) | Executar depois da 0005 |
| Risco | Coleta de dado pessoal sem finalidade definida (LGPD) | Campos opcionais; finalidade e base legal ficam como pergunta aberta |
| Risco | Vazamento de CPF em respostas ou logs | Máscara na listagem, regra de logs e teste de inspeção |
| Risco | Divergência entre cliente e vínculo | Reconciliação por migration e teste do evento |

## 10. Resultado

- **Comando/verificação:** testes unitários (validações), de integração (isolamento, papéis, evento) e E2E Playwright.
- **Evidência esperada:** testes verdes; inspeção de logs sem dados pessoais.
- **Comportamento observável:** o administrador gerencia a base de clientes na web, e quem entra por código aparece nela.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Finalidade e base legal de telefone, CPF e data de nascimento; retenção | LGPD e minimização | Não (campos opcionais enquanto isso) | Bruno Lucildo |
| Decidido (2026-12-22): CPF e data de nascimento ficam só no cliente, não na conta (0003) | modelo de dados | — | Bruno Lucildo |
| Decidido (2026-12-22): CPF único por barbearia (não global) | validação | — | Bruno Lucildo |
| Decidido (2026-12-22): CPF mascarado na listagem; completo no detalhe para o administrador | privacidade | — | Bruno Lucildo |
| Premissa: o administrador não vê cliente de outra barbearia, mesmo que a conta seja a mesma | isolamento | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | R1 cobre e-mail inválido; paginação aponta para a convenção da 0006 | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
