# 0025 — Vínculos, cabeçalho `X-Barbearia`, leitura por conta e guardas

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A spec 0005 implementa o vínculo conta–barbearia (ADR 0005). O token identifica a conta; a barbearia vem a cada requisição e precisa ser validada contra os vínculos **antes** de existir um tenant na transação, o que a política de isolamento (ADR 0020) sozinha não permite: sem `app.tenant_id`, ela devolve zero linhas. O mesmo vale para "quais são os meus vínculos". Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **Tabela `vinculo`** com `tenant_id` e RLS; no máximo um por `(tenant_id, conta_id)`; papéis fixos `cliente`, `barbeiro`, `administrador` (decidido). A aplicação só altera `papel`, `ativo` e `atualizado_em` e nunca apaga.
2. **Cabeçalho `X-Barbearia`** (id da barbearia, UUID; nome decidido).
3. **Leitura antes do tenant:** política extra `leitura_dos_proprios_vinculos` (`PERMISSIVE FOR SELECT TO corteo_app`, `conta_id = app.conta_id`). O executor ganha `comConta(contaId, trabalho)`; **toda** transação define `app.tenant_id` e `app.conta_id`, a não usada vazia, porque políticas permissivas somam por OR. O `contaId` vem do token, nunca da entrada.
4. **Exceção de leitura de `barbearia`:** o módulo `identidade-acesso` faz `JOIN` somente leitura com a tabela `barbearia` (do núcleo) para recusar ou omitir barbearia inativa e para o nome em "meus vínculos". É uma exceção à regra de acessar o núcleo por contrato (spec 0002).
5. **Guardas globais, negando por padrão**, depois da `GuardaAutenticacao`: a `GuardaBarbearia` só valida e anota `{ vinculoId, barbeariaId, papel }` na requisição (não abre transação para o resto dela). Marcações: `@Publica()`, `@SemBarbearia()` e `@Papeis(...)`. Cabeçalho ausente ou que não é UUID: `400`. Sem vínculo ativo, vínculo inativo, papel insuficiente, barbearia inexistente ou inativa: o mesmo `403`. Rota sem marcação exige vínculo e responde `403`. O vínculo é conferido a cada requisição, sem cache.
6. **Exatamente uma marcação por rota**, somando handler e classe: verificado por teste (`apps/api/test/verificar-marcacoes.ts`). Sem isso, `@Publica()` na classe abriria um método marcado com `@Papeis`.
7. **Último administrador:** a alteração trava (`FOR NO KEY UPDATE`, em ordem de id) o alvo e os administradores ativos, reconfirma o ator e decide pelo estado final (função pura de domínio).
8. **Contratos do módulo:** `ResolvedorVinculo` (porta da guarda), `CriarVinculoBarbeiro(tx, ...)` e o evento `VinculoDeClienteCriado`, publicado após o commit por `PublicadorEventos`, em processo.

**Premissas não confirmadas:** cliente desativado não se reativa pelo código (`409`, mesmo texto para vínculo ativo ou inativo); barbearia inativa responde como "sem vínculo" (`403`), é recusada pela CLI e omitida em "meus vínculos"; CLI e `CriarVinculoBarbeiro` recusam conta que já tem vínculo (a troca de papel é só em "Acessos"); o administrador pode alterar a si mesmo, sujeito ao último administrador; o limite da entrada por código é por conta (5 tentativas sem vínculo criado em 15 min); o evento não tem garantia de entrega nesta fase.

> **Nota (spec 0007, ADR 0029 `proposto`):** `CriarVinculoBarbeiro` deixou de existir. No lugar dele há `LocalizarContaPorEmail`, `GarantirVinculoBarbeiro` e `DesativarVinculoBarbeiro`; a premissa de recusar conta já vinculada continua só para a CLI. O contrato novo recusa cliente e administrador, mantém o barbeiro ativo e reativa o barbeiro inativo.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Função `SECURITY DEFINER` para ler vínculos | uma única política | caminho privilegiado na API, dependente de `BYPASSRLS` | política só de leitura, restrita à conta |
| Ler com o papel administrativo | simples | a API teria credencial que ignora a RLS | proibido (ADR 0020) |
| `vinculo` sem RLS | sem política extra | tabela de negócio sem a segunda barreira | ADR 0004 |
| Barbearia no token | sem consulta por requisição | revogação só ao expirar | decidido no épico: cabeçalho |
| Transação aberta pela guarda ou por interceptor | um só `set_config` | transação presa durante toda a requisição | cada repositório abre a sua |
| `@Papeis` opcional (rota sem marcação liberada) | menos anotações | rota nova nasce aberta | negar por padrão |

## Consequências
- Positivas: revogação imediata; rota nova nasce fechada; nenhum caminho privilegiado na API.
- Negativas: uma consulta por requisição de negócio; segunda política numa tabela (exceção explícita no verificador de catálogo); o `JOIN` acopla a leitura ao esquema do núcleo; queda do processo perde o evento (tabela de eventos: spec 0020).
- Impacto: migration `0008`, `ExecutorTransacional.comConta`, `shared/autenticacao/`, `shared/eventos.ts`, CORS (`PATCH` e `X-Barbearia`), CLI `vinculo:criar-administrador`, telas web. Os testes de RLS, corrida e catálogo ficam em `test:integration`, fora do gate de merge.
