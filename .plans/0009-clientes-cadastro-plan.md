# Plano — Cadastro de clientes

- **Status:** rascunho
- **Slug:** clientes-cadastro
- **Spec:** `.specs/0009-clientes-cadastro.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0009-clientes-cadastro
- **Depende de (planos):** 0005-identidade-vinculos-papeis-plan (convenção de lista da 0006: após 0008 na sequência do mapa)
- **Bloqueios herdados da spec:** nenhum bloqueante; finalidade, base legal e retenção de telefone, CPF e data de nascimento seguem A DEFINIR (campos opcionais).

## Contexto
O cliente é um registro **por barbearia**, ligado ou não a uma conta. Dados pessoais: nome, e-mail, telefone, CPF, data de nascimento (`DATA.md` §3). Módulo `clientes`; consome o evento "vínculo de cliente criado" da 0005.

## Objetivo
Administrador cria, edita, busca, ativa e desativa clientes; quem entra por código ganha cadastro automaticamente; CPF mascarado na lista e completo só no detalhe; sem dado pessoal em logs e auditoria.

## Não-objetivos
Entrada por código e vínculo (0005); histórico de agendamentos (Fase 2), planos e inadimplência (Fase 3); edição pelo próprio cliente; exclusão/anonimização (backlog, ADR 0014); importação em massa.

## Usuários e permissões
Somente administradores acessam as rotas de cliente (barbeiro e cliente → 403). `X-Barbearia`, `tenant_id` e RLS; o administrador nunca vê cliente de outra barbearia, mesmo para a mesma conta.

## Fluxos e estados
- Feliz: criar cliente (ou recebê-lo por código) → buscar → editar → desativar.
- Vazio: "Nenhum cliente"; busca sem resultado "Nada encontrado". Carregando: esqueleto e botões bloqueados.
- Erro: validação por campo (CPF, data, e-mail), conflito de CPF, falha de rede. Cancelamento: descartar edição com aviso.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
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

## Contratos de dados
- `cliente`: `id`, `tenant_id`, `conta_id` (nullable), `nome`, `telefone`, `email` (contato, não é o da conta), `cpf` (11 dígitos normalizados), `data_nascimento`, `ativo`, timestamps. PII: todos os campos pessoais. Únicos parciais: `(tenant_id, cpf) where cpf is not null`; `(tenant_id, conta_id) where conta_id is not null` (idempotência do evento).
- Resposta de lista: `cpf` mascarado (ex.: `***.***.***-NN`, formato final na fatia 5); detalhe: completo, só para administrador. Telefone e e-mail na lista conforme necessidade da busca (premissa: exibidos, pois a tela do administrador é o fim da cadeia).
- Auditoria (mecanismo da 0005): ids e nomes de **campos** alterados, nunca valores.
- Dados de teste: CPFs gerados e fictícios; nenhuma pessoa real. Retenção e base legal: A DEFINIR (COMPLIANCE.md); sem apagamento nesta spec.
- Busca por telefone/e-mail/nome: normalização (sem acento, caixa); índice a definir (volumes A DEFINIR em `DATA.md`).

## Integrações
Evento `VinculoDeClienteCriado` (0005): consumidor idempotente em `clientes/application`; nome da conta via contrato público de `identidade-acesso`. Na Fase 1 o evento é em processo; a perda de evento é coberta pela reconciliação (migration, e teste que roda o reconciliador de forma idempotente). Falha do consumidor não desfaz o vínculo (registrar sem PII e reprocessar); a garantia híbrida vem na 0020.

## Decisões e premissas
- Decisão (2026-12-22): CPF e nascimento ficam só no cliente, não na conta; CPF único por barbearia; CPF mascarado na lista e completo no detalhe.
- Premissa: a migration de reconciliação cria o cliente para vínculos de **papel cliente** existentes, usando nome da conta; reexecutável (idempotente). Na prática não há dados reais ainda (Fase 1).
- Premissa: e-mail/telefone do cliente não são verificados nem únicos. Reversível.
- Premissa: validação de CPF implementada no `domain` (sem dependência nova).
- Sem ADR novo previsto. Atualizar `COMPLIANCE.md` listando campos coletados e a pendência de base legal.

## Abordagem
1. Migration de `cliente` com RLS e índices únicos parciais, e migration de reconciliação (rodável de novo).
2. Domínio com TDD: CPF (formato e dígitos), data de nascimento, e-mail, estado, máscara.
3. Repositório, casos de uso (criar, editar, ativar/desativar, listar, detalhar) e consumidor do evento.
4. Controllers `/v1/clientes` restritos a administrador; convenção de lista da 0006; auditoria sem PII.
5. Telas web (lista com busca, formulário, detalhe).
6. Testes de integração (isolamento, papéis, evento, logs) e E2E.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: criar e listar clientes (nome obrigatório) com RLS e só-administrador | R1, R8, R9 | Unitário: nome vazio; integração: isolamento A×B; E2E API: admin cria e lista; barbeiro e cliente → 403 | pendente |
| 2 | Validações de CPF, e-mail e data de nascimento; unicidade de CPF por barbearia | R1, R2, R3 | Unitário (TDD): CPFs gerados válidos/ inválidos; integração: CPF repetido recusado, repetido em outra barbearia aceito | pendente |
| 3 | Edição, ativação/desativação preservando dados | R7 | Integração: desativado fora dos ativos e legível | pendente |
| 4 | Listagem com busca, filtro de estado, paginação e CPF mascarado (detalhe completo) | R5, R6 | Integração: 50 clientes; resposta da lista sem CPF completo; detalhe completo só para administrador | pendente |
| 5 | Consumidor do evento de vínculo e reconciliação por migration | R4 | Integração: entrada por código cria cliente (idempotente se o evento repetir); migration cria cliente para vínculos existentes; E2E API: cliente entra por código e aparece na lista | pendente |
| 6 | Auditoria e logs sem dado pessoal | R10, R11 | Integração: registro de auditoria sem valores; varredura dos logs dos testes sem nome, e-mail, telefone ou CPF | pendente |
| 7 | Telas web | R12 | E2E Playwright web: criar, buscar, editar, desativar; vazio; "Nada encontrado" | pendente |

## Arquivos previstos
- `apps/api/src/modules/clientes/{domain,application,infrastructure,presentation}/`
- `apps/api/src/modules/identidade-acesso/application/` — contrato público (nome da conta; evento consumido)
- `apps/api/drizzle/*` — tabela e reconciliação; `apps/web/app/(admin)/clientes/`; `packages/cliente-api` regenerado
- `apps/api/test/clientes/*`, `e2e/clientes.*`; `.docs/DATA.md`, `.docs/COMPLIANCE.md`, `.docs/API.md`

## Testes
- Unitário: CPF, data, e-mail, máscara, estado.
- Integração (PostgreSQL real): isolamento, papéis, evento idempotente, reconciliação, auditoria e logs sem PII.
- E2E (Playwright, API e web): criar, buscar, editar, desativar; entrada por código → aparece na lista.
- Manual: ler a resposta HTTP da lista e do detalhe; conferir logs do ambiente local.

## Riscos e rollback
- Risco: coleta sem finalidade definida → campos opcionais e pergunta aberta. Risco: vazamento de CPF → máscara, regra de logs, teste de inspeção.
- Risco: divergência entre cliente e vínculo → reconciliação idempotente e teste do evento.
- Reverter: migrations com `down` (a de reconciliação só insere em `cliente`; remover a tabela a desfaz); consumidor desligável sem afetar o vínculo.

## Critério de pronto
- [ ] Critérios de aceite R1–R12 e os 7 da spec verificados com evidência.
- [ ] Gates 1–3 de `QA.md` passando; isolamento e papéis na suíte.
- [ ] `DATA.md`, `COMPLIANCE.md` e `API.md` atualizados.
- [ ] ADR: nenhum previsto; registrar o motivo no relatório.
- [ ] Nenhum dado real; logs e auditoria sem dado pessoal.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Sim até a 0001 concluir | Bruno Lucildo |
| Finalidade, base legal e retenção de telefone, CPF e nascimento | LGPD | Não (campos opcionais) | Bruno Lucildo |
| Telefone e e-mail exibidos na lista do administrador | privacidade | Não (premissa) | Bruno Lucildo |
