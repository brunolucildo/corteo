# Plano — Vínculos, papéis e permissões

- **Status:** implementado (aguarda PR e revisão)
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

## Reconciliação com o Advisor (2026-12-22)
Parecer: sem pendência bloqueante (RULES §8). O que segue **prevalece** sobre as seções anteriores em caso de conflito.

### Premissas (reversíveis, a citar no PR)
- Cliente desativado que digita o código não é reativado: `409` com o mesmo texto para vínculo ativo ou inativo ("Esta conta já tem vínculo com esta barbearia. Se não consegue acessar, fale com o administrador.").
- Barbearia inativa: `403` idêntico ao de "sem vínculo"; CLI recusa; R13 omite.
- CLI ou `CriarVinculoBarbeiro` sobre conta que já tem vínculo: recusa tipada (CLI saída 3); troca de papel só em "Acessos". Conta que já é cliente não vira o 1º administrador pela CLI. (A 0007 terá de decidir o caso "barbeiro que antes era cliente".)
- Administrador pode alterar a si mesmo, sujeito a R8.
- Lista de acessos expõe só nome, papel, estado e data (sem e-mail); `Cache-Control: no-store`.
- Limite da entrada por código com chave `contaId` (várias contas no mesmo IP não são limitadas em conjunto).
- R13 e a matriz da Fase 1 seguem como estão. Mudança de papel para cliente também emite o evento.

### Ajustes ao código real
- Não existe `src/compartilhado/`: guardas, decorators e portas em `apps/api/src/shared/autenticacao/`; implementações em `apps/api/src/infrastructure/`. Módulo plano por camada (sem subpastas `vinculo|auditoria`). Esquema em `src/infrastructure/esquema/{vinculo,auditoria}.ts`, exportado no `index.ts`.
- Marcar `GET conta`, `GET sessoes` e `DELETE sessoes/:id` com `@SemBarbearia()` na fatia 1.
- CORS (`shared/configurar-app.ts`): permitir `X-Barbearia` e `PATCH`, com teste.
- Migration: `drizzle/meta` não tem snapshot da 0007; o `generate` vai reemitir `redefinicao_senha` (remover do SQL novo). O `when` das novas entradas deve ser maior que `1797980000000`, senão o migrator pula sem erro. Reversão vai em `apps/api/drizzle/REVERSAO.md`.
- Não abrir transação em guarda ou interceptor: a guarda só valida e põe `{ vinculoId, barbeariaId, papel }` na requisição. Cabeçalho ausente ou não UUID → `400` (antes de chegar ao executor).
- Sem rota de teste no E2E: usar `GET /v1/acessos`.
- Testes de integração/app ficam ao lado do código (`*.integration.spec.ts`, `*.app.spec.ts`); `apps/api/test/` só helpers. Web em `app/(area)/area/{barbearias,acessos}/`, componentes em `apps/web/componentes/`.
- `packages/cliente-api/src/index.ts` não é todo gerado: criar o erro `proibido` para 403 e tratar em `apps/web/sessao/mensagens.ts`.
- `CriarVinculoBarbeiro` e o registro de auditoria recebem `tx: TransacaoBanco`. Auditoria tem `detalhes jsonb` nulo, só chaves permitidas (papel anterior/novo), nunca valor pessoal.
- Paginação em acessos e auditoria: `?pagina=1&tamanho=20` (máx. 100) → `{ itens, pagina, tamanho, total }`.
- Evento: porta mínima `PublicadorEventos` em `src/shared/`, sem dependência nova; publica após o commit, aguarda o consumidor; falha registrada só com nome do evento e tipo do erro, sem derrubar a requisição.

### Decisões técnicas
**Leitura antes do tenant:** política RLS adicional `FOR SELECT` por `conta_id` (não `SECURITY DEFINER`, que criaria caminho privilegiado na API e dependeria de `BYPASSRLS`).
- Executor ganha `comConta(contaId, trabalho)` (mesma validação de UUID); **toda** transação define `app.tenant_id` e `app.conta_id`, a não usada vazia (políticas permissivas somam por OR). Implementar também em `ExecutorTransacionalIndisponivel`.
- `vinculo`: `id`, `tenant_id` FK barbearia, `conta_id` FK conta, `papel` com CHECK, `ativo`, `criado_em`, `atualizado_em`; únicos `(tenant_id, conta_id)` e `(tenant_id, id)`; índice em `conta_id`; `REVOKE ALL FROM PUBLIC`; `habilitar_isolamento_por_barbearia`; depois `REVOKE UPDATE, DELETE` e `GRANT UPDATE (papel, ativo, atualizado_em)` para `corteo_app`; política `leitura_dos_proprios_vinculos` (`PERMISSIVE FOR SELECT TO corteo_app USING (conta_id = nullif(current_setting('app.conta_id', true), '')::uuid)`). Usar `colunaTenantId()`, `indicePorTenant()` e `Relogio`.
- `auditoria`: `id`, `tenant_id`, `grupo`, `acao`, `ator_tipo` (`conta`|`cli`), `ator_conta_id` (FK, nulo), `alvo_tipo`, `alvo_id`, `detalhes`, `ocorrida_em`; `CHECK ((ator_tipo = 'conta') = (ator_conta_id IS NOT NULL))`; índice `(tenant_id, ocorrida_em DESC, id)`; só inserção e leitura para `corteo_app`; sem CHECK restringindo `grupo`.
- `apps/api/test/verificar-catalogo.ts`: exceção explícita só para o par (`vinculo`, `leitura_dos_proprios_vinculos`), exigindo permissiva, comando `r`, só `corteo_app`, `USING` com `app.conta_id`, sem `WITH CHECK`; provar que a mesma política em outra tabela ou `FOR ALL` é acusada.
- **Resolvedor:** porta `ResolvedorVinculo` em `shared/autenticacao` (molde de `VerificadorAcesso`), implementada em `identidade-acesso/application`; usa `comConta`, filtra `conta_id` e `tenant_id`, exige vínculo e barbearia ativos, sem cache. O join com `barbearia` é exceção de leitura à premissa da 0002 (registrar no ADR 0025).
- **Guardas:** segundo `APP_GUARD`, depois de `GuardaAutenticacao`; marcações `@Publica()`, `@SemBarbearia()`, `@Papeis(...)` (atalho para os três); rota sem marcação exige vínculo e nega 403. Teste de app enumera handlers (`ModulesContainer`/`MetadataScanner`) exigindo exatamente uma marcação, provado com controller fictício. `403` idêntico para sem vínculo, inativo, barbearia inexistente ou inativa. `Papel` em `shared/autenticacao` (`presentation` não importa `domain`).
- **Entrada por código:** reutilizar `ConsultarBarbeariaPorCodigo` (`BarbeariaModule`), traduzindo para um único `404`; `ON CONFLICT DO NOTHING RETURNING` → sem linha `409`; vínculo e auditoria na mesma transação. Limite: `REGRA_LIMITE_ENTRADA_CODIGO` (`entrada_codigo`, 5/15 min/15 min) em `domain/limites.ts`; `reservar` antes; `zerar` só quando o vínculo for criado.
- **CLI:** `vinculo:criar-administrador --email --codigo`, molde de `src/cli/criar-barbearia.ts`; repositório `infrastructure/repositorio-vinculo-admin.ts`; uma transação, `tenant_id` explícito, ator `cli`; saídas 0–3 como hoje e 4 = conta ou barbearia não encontrada (mensagens distintas); imprime o id da barbearia, nunca o e-mail.
- **Último administrador:** `SELECT ... WHERE tenant_id=$1 AND (id=$2 OR (papel='administrador' AND ativo)) ORDER BY id FOR NO KEY UPDATE`; domínio puro decide pelo estado final; alvo ausente 404, último administrador 409; reconfirmar que o ator ainda é administrador ativo; sem mudança real, sem UPDATE e sem auditoria.
- **Rotas:** `GET/POST /v1/vinculos` (`@SemBarbearia`), `GET /v1/acessos`, `PATCH /v1/acessos/{id}`, `GET /v1/acessos/auditoria` (só grupo `acesso`), estas três para administrador.
- **E2E:** criar barbearia e administrador pelas CLIs de `apps/api/dist/cli/` com `DATABASE_ADMIN_URL`. Web guarda só o id da barbearia escolhida e revalida com `GET /v1/vinculos`.
- **ADRs:** 0025 (vínculos, leitura por conta, cabeçalho e guardas) e 0026 (auditoria), ambos `proposto`.
- **Risco:** testes de RLS, corrida e catálogo ficam em `test:integration`, fora do gate de merge.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Base: migrations, `comConta`, registro de auditoria, CLI de administrador, guardas por padrão, marcação das rotas atuais, CORS e `GET /v1/acessos` | R1, R2, R3, R4, R6, R9 (criação) | Unitário: papéis e guarda. App: enumeração de rotas, 400/403, CORS. Integração: catálogo, política por conta (2 contas × 2 barbearias, sem vazar em `comBarbearia`), auditoria sem UPDATE/DELETE, CLI atômica e códigos de saída. E2E API: A × B pelo cabeçalho | concluída (lint, format, typecheck, build; 288 unit, 166 integração, 78 E2E) |
| 2 | Consulta dos próprios vínculos | R13 | Integração: 2 ativos + 1 inativo; barbearia inativa omitida. E2E API | concluída (290 unit, 172 integração, 80 E2E) |
| 3 | Entrada por código, limite e evento de cliente | R5, R9, R10 (evento) | Unitário: 409 não zera o limite. Integração: malformado = inexistente = inativa; entradas simultâneas criam um vínculo; evento só após commit. E2E API: 404, 409, 429; cliente em rota de administrador → 403 | concluída (296 unit, 180 integração, 87 E2E) |
| 4 | Alterar acesso: ativar, desativar, papel | R7, R8, R9 | Unitário (TDD): R8. Integração: corrida entre dois administradores, vínculo de outra barbearia → 404, idempotência sem auditoria. E2E API: desativado → 403 com o mesmo token | concluída (321 unit, 186 integração, 88 E2E) |
| 5 | Consulta da auditoria e `CriarVinculoBarbeiro(tx, ...)` | R10, R12 | Integração: rollback junto com a transação de quem chama; recusa se já houver vínculo; registro sem dado pessoal. E2E API: cliente → 403 | concluída (326 unit, 194 integração, 89 E2E) |
| 6 | Web: entrada por código, escolha da barbearia, "Acessos" | R11 | E2E web: sem vínculo → código; duas barbearias → escolher; administrador desativa/ativa; mensagem do último administrador | concluída (326 unit, 194 integração, 98 E2E) |
| 7 | Documentos, ADRs 0025 e 0026, gates e suítes fora do gate | todos | Gates 1 a 3, `pnpm test`, `test:integration`, `deps:verificar`, `verificar:contrato` | concluída (gates 1 a 3 e suítes fora do gate verdes: 326 unit, 194 integração, 100 E2E) |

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
- [x] Critérios de aceite R1–R13 e os 8 da spec verificados com evidência.
- [x] Gates 1–3 de `QA.md` passando; teste de isolamento E2E com requisições reais.
- [x] `API.md`, `SECURITY.md` e `DATA.md` atualizados (cabeçalho, auditoria, matriz).
- [x] ADRs escritos (propostos; aceite do responsável pendente).
- [x] Auditoria sem PII; logs sem dados pessoais.

## Desvios e pendências ao fim
- `ConsultarVinculosAtivos` não é exportado pelo módulo (sem consumidor); exportar quando a 0007 ou a 0009 precisar.
- O evento `VinculoDeClienteCriado` não garante vínculo ativo (mudança de papel de um inativo também o emite); a 0009 precisa considerar isso.
- Falha ao zerar o limite após o commit devolve erro com o vínculo já criado (a web se recupera pelo 409).
- O verificador de catálogo confere só que o `USING` cita `app.conta_id`, não a expressão inteira.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Confirmar R13, a matriz de permissões e as premissas da reconciliação | contrato com 0007/0010 e telas | Não (registrar no PR) | Bruno Lucildo |
| Retenção e campos adicionais da auditoria | LGPD | Não (campos mínimos como premissa) | Bruno Lucildo |
