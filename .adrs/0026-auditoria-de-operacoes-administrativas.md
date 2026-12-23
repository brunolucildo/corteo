# 0026 — Auditoria das operações administrativas

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
`SECURITY.md` §6 aprova a auditoria em quatro grupos (agendamentos, financeiro, acesso, planos). A spec 0005 entrega o mecanismo e o grupo `acesso`; as Fases 2 e 3 reutilizam. Campos e retenção estavam **A DEFINIR**: os campos abaixo são **premissa não confirmada** e a retenção segue A DEFINIR.

## Decisão
1. **Tabela `auditoria`** com `tenant_id` e RLS: `id`, `tenant_id`, `grupo`, `acao`, `ator_tipo` (`conta` ou `cli`), `ator_conta_id` (nulo só para `cli`, garantido por `CHECK`), `alvo_tipo`, `alvo_id`, `detalhes` (`jsonb` opcional) e `ocorrida_em`.
2. **Sem dado pessoal:** só identificadores; `detalhes` leva apenas `papelAnterior` e `papelNovo`.
3. **Somente inserção e leitura** para `corteo_app` (`UPDATE` e `DELETE` revogados).
4. **Mesma transação da mudança:** `registrarAuditoria(tx, registro)` em `src/infrastructure/registro-auditoria.ts`. Novos grupos e ações entram nos tipos dessa função; o banco não restringe `grupo`.
5. **Grupo `acesso`:** `vinculo.criado`, `vinculo.papel_alterado`, `vinculo.ativado`, `vinculo.desativado`. Mudança de papel e de estado no mesmo pedido gera dois registros; pedido sem mudança real não gera nenhum.
6. **Consulta:** `GET /v1/acessos/auditoria`, só administrador da barbearia, só o grupo `acesso`, paginada, da mais nova para a mais antiga.

> **Nota (spec 0007, ADR 0029 `proposto`):** há um segundo grupo, `profissionais` (`profissional.ativado`, `profissional.desativado`, `profissional.conta_associada`, `profissional.conta_removida`; alvo `profissional`), e `detalhes` ganhou `contaId` (só o identificador). Os contratos de vínculo do ADR 0029 também emitem `vinculo.criado`, `vinculo.ativado` e `vinculo.desativado`. A consulta segue listando só o grupo `acesso`: não há rota para o grupo `profissionais`. `SECURITY.md` §6 aprova quatro grupos e não cita este; confirmar com o responsável.

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Gatilhos no banco | impossível esquecer | ator e intenção ficam fora do banco; lógica escondida | registro explícito na transação |
| Só logs | sem tabela | sem consulta por barbearia nem garantia de gravação | log não é auditoria |
| Gravação assíncrona por evento | menos latência | mudança sem registro em caso de queda | mesma transação |
| Guardar nomes e valores antigos | leitura mais amigável | dado pessoal em tabela sem retenção definida | só identificadores |

## Consequências
- Positivas: não há mudança de acesso feita pela aplicação ou pela CLI sem registro; a aplicação não reescreve o histórico.
- Negativas: quem escreve nova operação precisa lembrar de chamar o registro; a tabela cresce sem limpeza (retenção A DEFINIR); o papel administrativo pode alterar a auditoria; a tela web de auditoria não existe.
- Impacto: migration `0008`; `SECURITY.md` §6, `DATA.md` §8 e `API.md`.
