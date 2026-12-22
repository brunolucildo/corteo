# 0007 — Cadastro de profissionais

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** profissionais-cadastro
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0005 e 0006; ADR 0005; `.docs/BUSINESS.md` §6.2

## 1. Escopo

### Dentro do escopo

- Cadastro, edição, ativação e desativação de **profissionais** (barbeiros) da barbearia.
- **Associação de conta de acesso**: ligar o profissional a uma conta existente, criando o vínculo de barbeiro (serviço interno da 0005).
- Definição dos **serviços executados** por profissional (um profissional executa vários; um serviço tem vários profissionais).
- Listagem com busca e filtro por estado e por serviço.
- Telas web do administrador.

### Fora do escopo

- Jornada, intervalos, folgas, férias e bloqueios → 0008.
- Percentual de comissão por barbeiro → Fase 3.
- Agenda individual do profissional → Fase 2.
- Convite por e-mail para quem ainda não tem conta → backlog.
- Foto do profissional → backlog.
- Criação do serviço e da categoria → 0006.

## 2. Contexto

O profissional é a entidade de negócio que recebe agendamentos; a conta é a identidade de acesso (ADR 0005). Um profissional pode existir sem conta (por exemplo, enquanto a pessoa ainda não se cadastrou) e ser associado depois. A associação cria o vínculo de barbeiro pelo serviço interno da 0005, com auditoria.

Decisões compartilhadas: só o administrador gerencia profissionais; `tenant_id` e RLS em todas as tabelas; histórico não é apagado.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (gerencia); barbeiro (passa a ter acesso); cliente (consulta profissionais ativos na Fase 2) |
| Decisão ou ação que muda | A barbearia define quem atende e o que cada pessoa executa |
| Resultado esperado | Profissionais ativos, com serviços e conta associados, prontos para ter horários e agenda |
| Métrica de sucesso | O administrador cadastra, associa conta e serviços, e o barbeiro consegue entrar com papel de barbeiro |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria e edita profissionais com nome de exibição e estado | Must | Given dados válidos, When salva, Then o profissional é listado; Given nome vazio, Then é recusado |
| R2 | O administrador associa uma conta existente (pelo e-mail) ao profissional, criando o vínculo de barbeiro | Must | Given e-mail de conta existente, When associa, Then o vínculo de barbeiro é criado e auditado; Given e-mail inexistente, Then recebe mensagem orientando a pessoa a se cadastrar antes |
| R3 | Uma conta se associa a no máximo um profissional por barbearia, e um profissional a no máximo uma conta | Must | Given conta já associada, When tenta associar a outro, Then é recusado |
| R4 | O administrador define os serviços que o profissional executa, escolhendo entre os serviços ativos | Must | Given um profissional, When marca três serviços, Then a consulta mostra esses três; Given serviço desativado, Then não pode ser adicionado |
| R5 | O administrador ativa e desativa profissionais; desativar não apaga histórico nem serviços associados | Must | Given um profissional desativado, When consulta ativos, Then ele não aparece e o registro permanece legível |
| R6 | A listagem tem busca por nome e filtros por estado e por serviço, com paginação (convenção da 0006) | Must | Given 20 profissionais, When filtra por serviço, Then recebe o recorte correto |
| R7 | Qualquer vínculo ativo consulta profissionais ativos; só o administrador altera | Must | Given um cliente, When tenta criar, Then 403; When consulta, Then vê os ativos |
| R8 | Dados isolados por barbearia com RLS | Must | Given profissionais em A e B, When A lista, Then não vê os de B |
| R9 | Telas web de listagem, criação, edição, associação de conta e de serviços, com estados vazio, carregando e erro | Should | Given nenhum serviço ativo, When abre a associação de serviços, Then é orientado a cadastrar serviços |
| R10 | Associação e remoção de conta e mudanças de estado são auditadas | Must | Given a associação, When ocorre, Then existe registro de auditoria |

## 5. Fluxos e estados

- **Caminho feliz:** criar profissional → associar conta → marcar serviços → ativar.
- **Vazio:** "Nenhum profissional" com ação de criar; "Nenhum serviço disponível" ao marcar serviços.
- **Carregando:** esqueleto de lista; botões bloqueados no envio.
- **Erro:** conta inexistente, conta já associada, serviço inativo, falha de rede.
- **Sucesso parcial:** não se aplica; associação e vínculo ocorrem numa transação.
- **Cancelamento/retry:** remover a associação da conta desativa o vínculo de barbeiro, sem apagar o profissional.

## 6. Acceptance Criteria

- [ ] Given um profissional com conta associada, When a conta loga e informa a barbearia, Then é aceita com papel de barbeiro.
- [ ] Given um profissional, When desativa, Then deixa de aparecer na consulta de ativos.
- [ ] Given um serviço desativado, When tenta associá-lo, Then é recusado.
- [ ] Given duas barbearias, When cada uma lista, Then cada uma vê só os seus profissionais.
- [ ] Given o E2E (Playwright), When roda, Then cobre criar, associar conta, marcar serviços e desativar.

## 7. O que fazer

1. Modelar `profissional` e `profissional_servico`, com `tenant_id`, RLS e migrations.
2. Implementar o domínio (unicidade de associação, regras de estado) com TDD.
3. Implementar casos de uso, endpoints (`/v1/profissionais`) e o uso do serviço interno de vínculo da 0005.
4. Criar as telas web.
5. Escrever testes de integração (incluindo isolamento) e E2E.

## 8. O que não fazer

- Não criar contas por aqui (a pessoa se cadastra na 0003).
- Não definir jornada, comissão nem agenda.
- Não expor e-mail de outras contas em respostas além do necessário para a associação.
- Não apagar profissionais.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0005 (vínculo de barbeiro e auditoria) e 0006 (serviços) | Executar depois delas |
| Risco | Consulta por e-mail revela quais e-mails têm conta | Só o administrador consulta, resposta mínima e limite de tentativas (mecanismo da 0003) |
| Risco | Desativar profissional e vínculo ficarem inconsistentes | Regra única de domínio e teste de integração |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (isolamento) e E2E Playwright.
- **Evidência esperada:** testes verdes; barbeiro associado acessa com o papel correto.
- **Comportamento observável:** o administrador mantém a equipe na web e o barbeiro entra com seu acesso.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): profissional pode existir sem conta e ser associado depois | cadastro | — | Bruno Lucildo |
| Decidido (2026-12-22): desativar o profissional não desativa o vínculo; o acesso é gerido na 0005 | segurança | — | Bruno Lucildo |
| Decidido (2026-12-22): remover a associação da conta desativa o vínculo de barbeiro | segurança | — | Bruno Lucildo |
| Dados do profissional além do nome (telefone, e-mail de contato) | LGPD | Não (somente nome de exibição agora) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | Paginação e limite de tentativas apontam para as convenções das 0006 e 0003 | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
