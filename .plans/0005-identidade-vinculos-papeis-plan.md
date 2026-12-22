# Plano — Vínculos, papéis e permissões

- **Status:** rascunho
- **Slug:** identidade-vinculos-papeis
- **Spec:** `.specs/0005-identidade-vinculos-papeis.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação
- **Branch sugerida:** feat/0005-identidade-vinculos-papeis
- **Depende de (planos):** 0002-barbearias-isolamento-plan, 0003-identidade-login-plan (a 0004 não é pré-requisito; ordem do mapa: após a 0004)
- **Bloqueios herdados da spec:** nenhum bloqueante. R13 foi marcado "a confirmar" no refinamento da spec, apesar de Must (ver Perguntas abertas); retenção da auditoria A DEFINIR.

## Contexto
ADR 0005: conta global, papel no vínculo. O token identifica a conta; a barbearia vem por `X-Barbearia`, validada contra os vínculos ativos e propagada à RLS (0002). Define o mecanismo de auditoria reutilizado pelas demais specs e a guarda de papéis.

## Objetivo
Vínculo conta–barbearia com papel e estado; guarda que exige barbearia e papel; entrada de cliente por código; CLI do primeiro administrador; gestão de acessos na web; auditoria de acesso; consulta dos próprios vínculos; serviço interno de vínculo de barbeiro; evento "vínculo de cliente criado".

## Não-objetivos
Criação de barbearia (0002); cadastro/login/sessões (0003); convite por e-mail; deep link; permissões granulares; auditoria de agendamentos, financeiro e planos (Fases 2 e 3, reutilizam o mecanismo); superadmin.

## Usuários e permissões
Matriz da Fase 1 (spec §2): gerir acessos e ler auditoria = só administrador; consultar próprios vínculos e entrar por código = qualquer conta; demais capacidades definidas nas 0006–0009 usam a guarda desta spec. Rotas de autenticação, entrada por código e consulta de vínculos (R13) não exigem barbearia. Desativar vínculo não encerra sessões; o vínculo é conferido a cada requisição (decidido).

## Fluxos e estados
- Feliz: CLI vincula o primeiro administrador → loga e escolhe a barbearia → cliente entra por código → administrador vê o acesso.
- Vazio: lista só com o administrador; conta sem vínculo vê "Informe o código da barbearia". Carregando: listas e ações com estado de carregamento.
- Erro: 403/400 em `problem+json` sem revelar existência de barbearias; último administrador com explicação. Ativar/desativar idempotentes; cada mudança é uma transação com auditoria.

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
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

## Contratos de dados
- `vinculo` (**com `tenant_id` e RLS** pelo recurso da 0002): `id`, `conta_id`, `tenant_id`, `papel` (cliente|barbeiro|administrador), `ativo`, timestamps. Único `(conta_id, tenant_id)`.
  - Atenção: a consulta dos próprios vínculos (R13) e a validação do cabeçalho ocorrem **antes** de haver tenant; precisam de caminho de leitura sem tenant só por `conta_id` (política RLS adicional por `conta_id` configurada na transação, ou função `SECURITY DEFINER`). Decidir na fatia 1 e registrar no ADR; nunca usar o papel administrativo na API.
- `auditoria` (com `tenant_id` e RLS): `id`, `tenant_id`, `ator_conta_id`, `acao`, `alvo_tipo`, `alvo_id`, `grupo` ("acesso"…), `ocorrida_em`; **sem PII** (só ids). Mecanismo genérico reutilizado pelas Fases 2 e 3. Campos mínimos são premissa; retenção A DEFINIR; consulta só pelo administrador (R12).
- Evento de domínio `VinculoDeClienteCriado { vinculoId, contaId, tenantId }` (sem PII; o nome da conta é lido pelo consumidor via contrato público).
- Contrato público do módulo: `CriarVinculoBarbeiro(contaId, tenantId, ator)`, `ConsultarVinculosAtivos(contaId)`, `ResolverVinculo(contaId, tenantId)`.
- Cabeçalho `X-Barbearia` (id da barbearia, uuid); CLI usa o papel administrativo.

## Integrações
Sem sistemas externos. Eventos no mesmo processo (ADR 0003): na Fase 1 o evento é publicado de forma síncrona após o commit do vínculo, com consumidor idempotente (0009). A garantia híbrida (tabela de eventos + job) é da 0020; aqui registrar a lacuna como premissa. Entrada por código sob o limite da 0003 (5 falhas/15 min).

## Decisões e premissas
- Decisão (2026-12-22): três papéis fixos, um por vínculo; `X-Barbearia`; desativar vínculo não encerra sessões; entrada por código usa limite da 0003.
- Premissa: o evento `VinculoDeClienteCriado` é entregue em processo, de forma síncrona e idempotente na Fase 1; a 0009 R4 exige reconciliação por migration para cobrir perdas. Reversível quando a 0020 introduzir a tabela de eventos.
- Premissa: auditoria com campos mínimos acima, gravada na mesma transação da mudança; retenção A DEFINIR (sem job de limpeza).
- Premissa: R13 (Must) tratado como Must; sua "confirmação" pendente é só registro documental (ver inconsistências).
- ADRs a escrever: (a) mecanismo de auditoria; (b) resolução de barbearia por cabeçalho e acesso sem tenant para vínculos; (c) guarda de papéis. Atualizar `API.md` (cabeçalho), `SECURITY.md` (auditoria e matriz), `DATA.md`.

## Abordagem
1. Migrations de `vinculo` e `auditoria` com o recurso de RLS da 0002 e a leitura por conta.
2. Domínio com TDD: papéis, regra de vínculo único, último administrador (R8), transições de estado.
3. Casos de uso: entrar por código, listar próprios vínculos, listar/ativar/desativar/alterar papel, criar vínculo de barbeiro, consultar auditoria.
4. Interceptor/guarda de `X-Barbearia` (400 sem cabeçalho, 403 sem vínculo ativo) + guarda de papel + abertura da transação com `set_config` (0002), aplicados **por padrão** (rota nova exige marcar explicitamente como pública).
5. CLI `vincular-administrador` (papel administrativo) com auditoria.
6. Telas web: escolha de barbearia e "Acessos"; cliente gerado regenerado.
7. Testes de integração e E2E de API (isolamento com requisições reais) e web; atualizar docs e registrar ADRs.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: CLI vincula administrador, e uma rota protegida de teste responde 200 com `X-Barbearia` válido e 403/400 nos demais casos, com RLS efetiva | R1, R2, R3, R4, R6 | Unitário: regra de vínculo único; integração: 400/403 e RLS; E2E API (Playwright): barbearia do cabeçalho vale na RLS | pendente |
| 2 | Guarda de papel por padrão e teste de rota sem papel | R4 | Integração: cliente em rota de administrador → 403; rota nova sem marcação falha em teste | pendente |
| 3 | Consulta dos próprios vínculos (sem barbearia) | R13, R2 | Integração/E2E API: 2 ativos + 1 inativo → 2 com nome e papel | pendente |
| 4 | Entrada por código com resposta única e limite | R5 | Unitário; integração: código inválido = inativo; bloqueio após 5 falhas; E2E API | pendente |
| 5 | Gestão de acessos: listar, ativar/desativar, mudar papel; último administrador; efeito imediato | R7, R8 | Unitário (TDD) de R8; integração: desativado → 403 imediato sem esperar o token; idempotência | pendente |
| 6 | Auditoria de acesso e consulta restrita; serviço interno de barbeiro; evento de cliente | R9, R10, R12 | Integração: registro em toda mudança, sem PII; cliente lê auditoria → 403; evento publicado | pendente |
| 7 | Telas web: escolha de barbearia e "Acessos" | R11 | E2E Playwright web: duas barbearias → escolher; administrador ativa/desativa | pendente |

## Arquivos previstos
- `apps/api/src/modules/identidade-acesso/{domain,application,infrastructure,presentation}/vinculo|auditoria/` — domínio e casos de uso
- `apps/api/src/compartilhado/{resolvedor-barbearia,guardas}/` — guarda/interceptor (camada `presentation`/infra transversal)
- `apps/api/src/cli/vincular-administrador.ts`; `apps/api/drizzle/*`
- `apps/web/app/(area)/{escolher-barbearia,acessos}/`; `packages/cliente-api` regenerado
- `apps/api/test/*`, `e2e/*`; `.docs/API.md`, `.docs/SECURITY.md`, `.docs/DATA.md`, `.adrs/*`

## Testes
- Unitário: papéis, R1, R5, R8.
- Integração (PostgreSQL real): RLS com requisição real, 400/403, desativação imediata, auditoria sem PII, leitura por conta.
- E2E (Playwright, API e web): fluxo cabeçalho + RLS; entrada por código; gestão de acessos.
- Manual: CLI com conta inexistente; navegação por teclado na tela "Acessos".

## Riscos e rollback
- Risco: esquecer a guarda numa rota nova → guarda por padrão + teste que enumera rotas. Risco: enumeração de códigos → código não previsível, resposta única, limite.
- Risco: spec G → telas mínimas; se estourar, devolver ao `breakdown-specs`.
- Risco: leitura de vínculos sem tenant abre brecha na RLS → política restrita por `conta_id` do token + teste cruzado.
- Reverter: migrations com `down` para `vinculo` e `auditoria`; CLI removível; sem dados de negócio dependentes ainda.

## Critério de pronto
- [ ] Critérios de aceite R1–R13 e os 8 da spec verificados com evidência.
- [ ] Gates 1–3 de `QA.md` passando; teste de isolamento E2E com requisições reais.
- [ ] `API.md`, `SECURITY.md` e `DATA.md` atualizados (cabeçalho, auditoria, matriz).
- [ ] ADRs escritos (propostos; aceitos pelo responsável).
- [ ] Auditoria sem PII; logs sem dados pessoais.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor e "pronto para implementar" | libera código | Sim (sair de rascunho) | Responsável/Advisor |
| Gate de QA.md com comando A DEFINIR até a 0001 | gates | Sim até a 0001 concluir | Bruno Lucildo |
| Confirmar formalmente R13 e a matriz de permissões (spec: "a confirmar") | contrato com a 0010 e telas | Não (seguir como Must e matriz como está) | Bruno Lucildo |
| Retenção e campos adicionais da auditoria | LGPD | Não (campos mínimos como premissa) | Bruno Lucildo |
| Mecanismo de leitura de vínculos antes de haver tenant (política por conta vs. função) | segurança | Não (decidir na fatia 1, ADR) | Advisor |
