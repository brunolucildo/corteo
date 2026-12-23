# 0005 — Vínculos, papéis e permissões

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** pronta
- **Slug:** identidade-vinculos-papeis
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0002 e 0003; ADRs 0004, 0005; `.docs/SECURITY.md` §2 e §6, `API.md` §2, `BUSINESS.md` §2

## 1. Escopo

### Dentro do escopo

- **Vínculo** entre conta e barbearia, com papel (cliente, barbeiro ou administrador) e estado (ativo ou inativo).
- Identificação da barbearia por **cabeçalho em cada requisição**, validada contra os vínculos ativos da conta.
- Autorização por **papéis fixos** (decidido), aplicada por guarda reutilizável.
- Entrada de cliente numa barbearia **por código**.
- Comando (CLI) para vincular uma conta existente como **administrador** de uma barbearia.
- Gerenciamento de acessos pelo administrador na web: listar vínculos, ativar e desativar, alterar papel.
- **Auditoria** das mudanças de acesso (grupo "acesso" de `SECURITY.md` §6), definindo o mecanismo de auditoria reutilizado pelas demais specs.
- Consulta, pela própria conta, dos seus vínculos ativos (barbearia e papel).
- Serviço interno para criar vínculo de barbeiro, usado pela 0007.
- Evento de domínio "vínculo de cliente criado", consumido pela 0009.

### Fora do escopo

- Criação da barbearia → 0002.
- Cadastro, login e sessões → 0003.
- Convite por e-mail para entrar numa barbearia → backlog.
- Entrada por link (deep link) → backlog; só o código digitado entra aqui.
- Permissões granulares configuráveis → backlog (premissa: três papéis fixos).
- Auditoria dos demais grupos (agendamentos, financeiro, planos) → Fases 2 e 3, reutilizando o mecanismo definido aqui.
- Tela de superadmin → backlog (decidido).

## 2. Contexto

ADR 0005: conta global; o papel vive no vínculo. Decisão compartilhada do épico: o token identifica a conta, e a requisição informa a barbearia por cabeçalho (nome `X-Barbearia`), conferido contra os vínculos ativos. Não há cadastro self-service de barbearias; o primeiro administrador entra pela CLI e o cliente por código.

**Matriz de permissões da Fase 1** (derivada dos requisitos das specs 0005 a 0009; alterá-la exige confirmação):

| Capacidade | Cliente | Barbeiro | Administrador |
| --- | --- | --- | --- |
| Consultar os próprios vínculos e entrar por código | sim | sim | sim |
| Gerenciar acessos (listar, ativar, desativar, papel) e ler a auditoria de acesso | não | não | sim |
| Serviços e categorias: consultar ativos / alterar (0006) | sim / não | sim / não | sim / sim |
| Profissionais: consultar ativos / alterar (0007) | sim / não | sim / não | sim / sim |
| Horários: consultar a disponibilidade configurada / configurar (0008) | sim / não | sim / não | sim / sim |
| Clientes: consultar e alterar (0009) | não | não | sim |

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (gere acessos); cliente (entra pela barbearia); barbeiro (recebe vínculo pela 0007) |
| Decisão ou ação que muda | Cada conta passa a ter papel e acesso por barbearia, revogáveis e auditados |
| Resultado esperado | Uma rota só responde se a conta tiver vínculo ativo com papel suficiente na barbearia informada |
| Métrica de sucesso | Testes provam acesso negado por papel, por vínculo inativo e por barbearia sem vínculo |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Existe o vínculo conta–barbearia com papel e estado; uma conta tem no máximo um vínculo por barbearia | Must | Given um vínculo existente, When tenta criar outro para a mesma barbearia, Then é recusado |
| R2 | Toda rota de negócio exige a barbearia no cabeçalho e rejeita se a conta não tiver vínculo ativo nela; as rotas de autenticação, a entrada por código e a consulta dos próprios vínculos (R13) não exigem barbearia | Must | Given conta sem vínculo, When chama com a barbearia, Then recebe 403; Given vínculo inativo, Then 403; Given sem cabeçalho numa rota de negócio, Then 400; Given uma rota de autenticação, Then funciona sem cabeçalho |
| R3 | A barbearia validada é propagada ao banco conforme a 0002, de modo que a RLS vale para a requisição | Must | Given conta vinculada à A, When informa a B, Then recebe 403 e nenhum dado da B é lido |
| R4 | Guarda de autorização por papel reutilizável pelas demais specs | Must | Given uma rota restrita a administrador, When um cliente a chama, Then recebe 403 |
| R5 | O cliente entra numa barbearia informando o código; cria vínculo de cliente ativo | Must | Given código válido de barbearia ativa, When informa, Then o vínculo de cliente é criado; Given código inválido ou barbearia inativa, Then recebe a mesma resposta de "não encontrada" |
| R6 | A CLI vincula uma conta existente como administrador de uma barbearia | Must | Given conta e barbearia existentes, When roda o comando, Then cria o vínculo de administrador; Given conta inexistente, Then falha com mensagem clara |
| R7 | O administrador lista os vínculos da sua barbearia, ativa ou desativa um acesso e altera o papel | Must | Given um administrador, When desativa um vínculo, Then a conta perde o acesso a essa barbearia imediatamente |
| R8 | O último administrador ativo de uma barbearia não pode ser desativado nem rebaixado | Must | Given um único administrador, When tenta desativar ou rebaixar, Then é recusado |
| R9 | Mudanças de acesso (criar vínculo, ativar, desativar, alterar papel) geram registro de auditoria com ator, ação, alvo, barbearia e data | Must | Given uma mudança, When ocorre, Then existe o registro; o registro não contém dado pessoal além de identificadores |
| R10 | Serviço interno cria vínculo de barbeiro para uma conta existente; publica evento de vínculo de cliente criado | Must | Given a chamada interna, When executada pelo administrador (0007), Then cria o vínculo e audita |
| R11 | Telas web: escolha da barbearia quando há mais de um vínculo e tela de "Acessos" do administrador | Should | Given duas barbearias, When loga, Then escolhe uma; Given um administrador, When abre "Acessos", Then vê, ativa e desativa |
| R12 | A consulta da auditoria de acesso é restrita a administradores da barbearia | Should | Given um cliente, When tenta ler a auditoria, Then recebe 403 |
| R13 | A conta consulta os próprios vínculos ativos (barbearia e papel), sem informar barbearia | Must | Given dois vínculos ativos e um inativo, When consulta, Then recebe os dois ativos com nome da barbearia e papel |

## 5. Fluxos e estados

- **Caminho feliz:** o responsável vincula o primeiro administrador por CLI → o administrador loga e escolhe a barbearia → um cliente entra por código → o administrador vê o acesso na lista.
- **Vazio:** lista de acessos com apenas o administrador; conta sem vínculo vê a tela "Informe o código da barbearia".
- **Carregando:** listas e ações com estado de carregamento.
- **Erro:** 403 e 400 no formato de erro padrão, mensagens sem revelar a existência de barbearias; erro de operação (último administrador) com explicação.
- **Sucesso parcial:** não se aplica; cada mudança é uma transação com sua auditoria.
- **Cancelamento/retry:** ativar e desativar são idempotentes.

## 6. Acceptance Criteria

- [ ] Given vínculos nas barbearias A e B, When a conta usa o cabeçalho da B, Then só enxerga dados da B.
- [ ] Given um vínculo desativado, When a conta chama uma rota com essa barbearia, Then recebe 403 sem esperar expirar o token.
- [ ] Given um código válido, When o cliente entra, Then passa a ter papel de cliente nessa barbearia.
- [ ] Given a CLI, When vincula um administrador, Then o administrador acessa a tela "Acessos".
- [ ] Given uma conta com dois vínculos, When consulta os próprios vínculos, Then recebe ambos com papel.
- [ ] Given o único administrador, When tenta se desativar, Then é recusado.
- [ ] Given qualquer mudança de acesso, When ocorre, Then há registro de auditoria.
- [ ] Given o teste de isolamento, When rodado com requisições reais, Then comprova que a barbearia do cabeçalho vale na RLS (E2E Playwright na API).

## 7. O que fazer

1. Modelar vínculo e auditoria, com migrations (vínculo com `tenant_id` e RLS).
2. Implementar o domínio de papéis e as regras R1, R5 e R8 com TDD.
3. Implementar o resolvedor de barbearia por cabeçalho, a guarda de autorização e a propagação ao banco.
4. Implementar entrada por código, consulta dos próprios vínculos, CLI de administrador e o serviço interno de vínculo de barbeiro.
5. Implementar a listagem, a ativação e a mudança de papel, com auditoria.
6. Criar as telas web e os testes (integração e E2E).
7. Registrar o mecanismo de auditoria e o contrato do cabeçalho em `API.md` e `SECURITY.md`.

## 8. O que não fazer

- Não colocar a barbearia no token (decisão do épico).
- Não criar permissões granulares configuráveis.
- Não gravar dados pessoais no registro de auditoria.
- Não permitir que um papel altere o próprio papel ou vínculo além do que R8 e R7 definem.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0002 (propagação do tenant) e 0003 (conta e sessão) | Executar depois delas |
| Risco | Esquecer a guarda em alguma rota nova | Guarda aplicada por padrão e teste de rota sem papel; as specs seguintes a usam |
| Risco | Enumeração de códigos de barbearia | Código não previsível, resposta única e limite de tentativas |
| Risco | Spec grande (G) | Limitar as telas ao mínimo; se passar da heurística, devolver ao `breakdown-specs` |

## 10. Resultado

- **Comando/verificação:** testes unitários do domínio, integração (RLS com requisições reais) e E2E Playwright.
- **Evidência esperada:** testes verdes de 403 por papel, por vínculo inativo e por barbearia errada.
- **Comportamento observável:** o administrador gerencia acessos; o cliente entra pelo código e só vê a sua barbearia.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): três papéis fixos (cliente, barbeiro, administrador); um papel por vínculo | modelo de permissões (`SECURITY.md` §2) | — | Bruno Lucildo |
| Decidido (2026-12-22): cabeçalho chamado `X-Barbearia` | contrato da API | — | Bruno Lucildo |
| Campos mínimos e retenção da auditoria | LGPD e operação | Não (campos mínimos como premissa; retenção A DEFINIR) | Bruno Lucildo |
| Decidido (2026-12-22): desativar o vínculo não encerra as sessões da conta; o vínculo é conferido a cada requisição | segurança | — | Bruno Lucildo |
| Decidido (2026-12-22): a entrada por código usa o limite da 0003 (5 falhas em 15 minutos, bloqueio de 15) | segurança | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho; CLI de administrador movida da 0002 para cá | `breakdown-specs` da Fase 1; o administrador depende de conta e vínculo |
| 2026-12-22 | Adicionados a matriz de permissões da Fase 1 e R13 (consulta dos próprios vínculos, necessária ao R11 e à 0010 R6, **a confirmar**); R2 explicita as rotas sem barbearia | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
| 2026-12-22 | Promovida a pronta; premissas de implementação registradas no plano | Validação do plano pelo Advisor |
