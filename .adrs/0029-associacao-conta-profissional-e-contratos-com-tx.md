# 0029 — Associação conta–profissional e contratos entre módulos na mesma transação

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A spec 0007 cadastra profissionais e permite ligar um deles a uma conta já existente, que passa a entrar como barbeiro. A ligação envolve três módulos (`profissionais`, `identidade-acesso` e `servicos`), e a troca do vínculo, a gravação no profissional e a auditoria precisam ser confirmadas ou desfeitas juntas. O contrato `CriarVinculoBarbeiro` (ADR 0025) recusava qualquer conta já vinculada, o que não cobre reassociar nem remover. Itens marcados como **premissa não confirmada** valem até o responsável aceitar este ADR.

## Decisão
1. **O profissional pertence à barbearia e não depende de conta.** `profissional.conta_id` é nulo ou aponta, por FK composta `(tenant_id, conta_id)`, para o **vínculo** da barbearia. Índice único parcial: a mesma conta não fica em dois profissionais da barbearia.
2. **Contratos públicos de `identidade-acesso`** (substituem `CriarVinculoBarbeiro`):
   - `LocalizarContaPorEmail`: devolve no máximo o id da conta. Abre conexão própria, então roda **antes** da transação. Limite de 10 buscas em 15 min por conta do ator (sucesso conta, nunca é zerado, bloqueio de 15 min); e-mail malformado não consome tentativa.
   - `GarantirVinculoBarbeiro(tx, ...)`: cria o vínculo de barbeiro, mantém o ativo ou reativa o inativo; recusa conta que é cliente ou administrador.
   - `DesativarVinculoBarbeiro(tx, ...)`: desativa só se o vínculo ainda for de barbeiro e estiver ativo.
3. **Transação compartilhada:** o módulo que orquestra abre `comBarbearia` e passa a transação aos contratos, que reconfirmam o ator como administrador sob trava. `ServicosDaBarbearia` (`travarAtivos`, `resumir`) segue o mesmo formato. Nenhum contrato tem rota própria.
4. **Ordem das travas:** profissional e depois vínculos (associar e remover); profissional e depois serviços (`FOR SHARE`, em ordem de id). Os vínculos são travados em ordem de id (`FOR NO KEY UPDATE`).

**Premissas não confirmadas:** associar conta de cliente ou de administrador é `409` (a troca de papel é em "Acessos"); repetir a mesma conta devolve o estado atual sem mudar nem reativar nada; remover a conta desativa o vínculo de barbeiro, ou seja, a pessoa perde todo o acesso de barbeiro à barbearia e **o código da barbearia não o devolve** (é preciso associar de novo ou reativar em Acessos); desativar o profissional **não** desativa o vínculo; a resposta não devolve o e-mail, só se há conta (e apenas ao administrador).

## Alternativas consideradas
| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| Evento após o commit | módulos sem transação comum | profissional associado sem vínculo se o consumidor falhar | a ligação e o acesso precisam ser atômicos |
| `profissionais` gravar em `vinculo` | menos contratos | quebra a fronteira do ADR 0003 e a auditoria de acesso | o dono da tabela é `identidade-acesso` |
| `conta_id` como FK para `conta` | simples | permitiria conta sem vínculo na barbearia | a FK composta para o vínculo barra no banco |
| Convite por e-mail a quem não tem conta | dispensa o cadastro prévio | fluxo, token e envio novos | fora do escopo da spec |
| Manter o vínculo ao remover a conta | reversível sem nova associação | acesso de barbeiro sem profissional | a remoção encerra o acesso concedido pela associação |

## Consequências
- Positivas: não há profissional com conta sem vínculo, nem vínculo concedido sem registro; os contratos servem às próximas specs.
- Negativas: a transação atravessa três módulos e a ordem das travas precisa ser respeitada por quem vier depois; o administrador descobre se um e-mail tem conta (limitado, mas visível); uma busca consome tentativa mesmo se o profissional não existir, porque ela precede a transação.
- Impacto: migration `0010`; `identidade-acesso` (contratos, limite `busca_conta_email`), `servicos` (`ServicosDaBarbearia`), módulo `profissionais`, auditoria do grupo `profissionais` (ADR 0026), rotas e telas web. Substitui a premissa do ADR 0025 sobre `CriarVinculoBarbeiro`.
