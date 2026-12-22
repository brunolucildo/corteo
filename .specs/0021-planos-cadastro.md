# 0021 — Cadastro de planos

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** planos-cadastro
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende da Fase 1 (0005, 0006); `.docs/BUSINESS.md` §6.3

## 1. Escopo

### Dentro do escopo

- Cadastro, edição, consulta, ativação e desativação de **planos** pelo administrador, na web.
- Dados do plano: nome, descrição, valor mensal (centavos), benefícios e regras de utilização em texto informativo, disponibilidade para contratação.
- **Serviços incluídos** no plano, cada um com quantidade de utilizações por ciclo (ou ilimitado).
- **Limite de agendamentos** por ciclo (opcional).
- Regra de **créditos**: expiram no fim do ciclo ou acumulam para o ciclo seguinte.
- Listagem dos planos disponíveis para qualquer vínculo ativo (consumida pelo app na 0031).

### Fora do escopo

- Contratar, alterar, suspender, cancelar e reativar assinaturas → 0023.
- Cobrança e pagamento da mensalidade → 0022 e 0023.
- Consumo de créditos, saldo e expiração aplicados ao ciclo → 0024.
- Desconto calculado em serviços (decidido: benefícios são só texto informativo).
- Outros períodos de cobrança além do mensal → backlog.
- Telas do cliente para ver planos → 0031.

## 2. Contexto

O plano é o produto vendido pela barbearia: uma mensalidade que dá direito a utilizações de serviços. Esta spec define o **catálogo**; quem o consome são a assinatura (0023) e a utilização (0024). O período de cobrança é **mensal** (decidido), o que resolve a pendência de "período de cobrança versus plano mensal" do `BUSINESS.md` §6.3.

Alterar um plano **não** muda assinaturas já contratadas: a assinatura guarda uma cópia das condições no momento da contratação, na 0023.

Decisões compartilhadas: dinheiro em centavos; RLS; auditoria dos cadastros administrativos; dados pessoais fora de logs; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (cadastra) e, indiretamente, cliente (vê) |
| Decisão ou ação que muda | A barbearia define o que vende e em que condições, sem planilha |
| Resultado esperado | Catálogo de planos claro, com regras de uso e de créditos |
| Métrica de sucesso | O administrador cria um plano e ele aparece como disponível para contratação |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria e edita plano com nome (único entre os planos disponíveis da barbearia), descrição, valor mensal inteiro em centavos maior que zero, benefícios e regras de utilização em texto | Must | Given valor zero, When salva, Then recebe 422; Given nome já usado por plano disponível, Then 409; Given plano indisponível cujo nome já é de um disponível, When o torna disponível, Then recebe 409 |
| R2 | O plano inclui um ou mais serviços ativos; cada um com quantidade de utilizações por ciclo (inteiro maior que zero) ou ilimitado | Must | Given um serviço desativado, When tenta incluir, Then recebe 422; Given quantidade 4, Then salva; Given o mesmo serviço duas vezes no plano, Then recebe 422 |
| R3 | O plano pode ter limite de agendamentos por ciclo (opcional, inteiro maior que zero) | Must | Given limite 8, When consulta o plano, Then o limite aparece; Given em branco, Then sem limite |
| R4 | O plano define a regra de créditos: expiram no fim do ciclo ou acumulam para o ciclo seguinte | Must | Given "acumulam", When consulta, Then a regra aparece e fica disponível para a 0024 |
| R5 | O administrador ativa ou desativa a disponibilidade para contratação; plano indisponível não é oferecido a novas contratações mas mantém as assinaturas existentes | Must | Given plano indisponível, When o cliente lista planos, Then ele não aparece |
| R6 | Editar um plano não altera assinaturas existentes (condições copiadas na contratação, 0023) | Must | Given uma assinatura e o plano editado depois, When consulta a assinatura, Then mostra as condições contratadas |
| R7 | Plano que já teve alguma assinatura (inclusive cancelada) não pode ser excluído; só desativado | Must | Given plano com assinatura, When tenta excluir, Then recebe 409 |
| R8 | Qualquer vínculo ativo lista os planos disponíveis e consulta o detalhe; somente administrador cria, edita ou altera disponibilidade | Must | Given um cliente, When tenta editar, Then recebe 403; Given um cliente, When lista, Then vê só os disponíveis; Given o administrador, When lista, Then vê também os indisponíveis |
| R9 | Criações e alterações geram auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given duas barbearias, When cada uma lista, Then não vê os planos da outra |
| R10 | Tela de planos na web com listagem, filtro por disponibilidade, formulário e estados vazio, carregando e erro | Should | Given nenhum plano, When abre a lista, Then vê o estado vazio com a ação "Novo plano" |

## 5. Fluxos e estados

- **Caminho feliz:** abrir planos → criar → incluir serviços e regras → marcar disponível → ele aparece na lista de planos disponíveis.
- **Vazio:** sem planos, estado vazio com ação de criar.
- **Carregando:** esqueleto da lista; botão de salvar bloqueado durante o envio.
- **Erro:** validação (422), nome duplicado (409), serviço inativo, sem permissão (403), falha de rede.
- **Sucesso parcial:** plano e itens salvos na mesma transação.
- **Cancelamento/retry:** fechar o formulário descarta alterações, com aviso se houver mudanças não salvas.

## 6. Acceptance Criteria

- [ ] Given um administrador, When cria um plano com dois serviços e regra de acúmulo, Then ele é salvo e listado.
- [ ] Given um plano em uso, When o administrador altera o valor, Then assinaturas existentes mantêm o valor contratado.
- [ ] Given um plano indisponível, When o cliente lista, Then não o vê.
- [ ] Given um barbeiro, When tenta criar plano, Then recebe 403.
- [ ] Given dois tenants, When cada um lista, Then não enxerga o outro.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre criar, editar, indisponibilizar e permissões.

## 7. O que fazer

1. Modelar `plano` e `plano_servico`, com `tenant_id`, RLS e migrations; criar o módulo `assinaturas` (camadas) que abriga planos.
2. Implementar domínio, casos de uso e endpoints (`/v1/planos`), com auditoria.
3. Criar as telas da web.
4. Escrever testes de domínio, de integração (RLS, permissões) e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não implementar contratação, cobrança nem consumo de créditos.
- Não calcular desconto em serviços.
- Não permitir alterar retroativamente assinaturas.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | Fase 1: serviços (0006) e papéis (0005) | Executar na ordem do mapa (a Fase 2 já concluída) |
| Risco | Regras de crédito mal modeladas atrapalham a 0024 | Guardar regra e quantidades como dados explícitos, com testes de leitura |
| Risco | Primeiro módulo da Fase 3 | Criar a estrutura do módulo `assinaturas` conforme `ARCHITECTURE.md` |

## 10. Resultado

- **Comando/verificação:** testes unitários do domínio, de integração e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo validações, permissões e isolamento.
- **Comportamento observável:** o administrador mantém o catálogo e o cliente passa a ver os planos disponíveis pela API.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): período de cobrança é só mensal | modelo de plano | — | Bruno Lucildo |
| Decidido (2026-12-22): benefícios e descontos são texto informativo, sem cálculo | modelo de plano | — | Bruno Lucildo |
| Premissa: créditos acumulados não têm teto enquanto a assinatura estiver ativa | 0024 | Não | Bruno Lucildo |
| Premissa: editar o plano vale só para novas contratações | 0023 | Não | Bruno Lucildo |
| Pergunta (sugestão: o plano mantém o item e a tela sinaliza "serviço desativado"): serviço desativado depois de incluído no plano | 0021 (tela) e 0024 | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R1: "ativo" trocado por "disponível" e critério de reativação com nome repetido; R2: serviço repetido (422); R7: "já teve assinatura"; R8: critério de listagem por papel; risco de ordem corrigido; pergunta sobre serviço desativado | Vocabulário igual ao de R5/R10, critérios incompletos e lacuna de modelo |
