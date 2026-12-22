# 0023 — Assinaturas

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** assinaturas-gestao
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0009 (Fase 1), 0020, 0021 e 0022; `.docs/BUSINESS.md` §6.3

## 1. Escopo

### Dentro do escopo

- Entidade **assinatura**: cliente, plano (com cópia das condições contratadas), estado, ciclo e próximo vencimento.
- **Contratação** pela API, pelo cliente ou pelo administrador, com a primeira cobrança.
- **Cobrança mensal** gerada por job, no mesmo dia da contratação a cada mês.
- Gestão pelo administrador na web: consultar, vincular, **alterar plano**, **suspender**, **cancelar** e **reativar**.
- **Cancelamento direto** pelo cliente, com efeito no fim do ciclo pago.
- **Solicitação de alteração de plano** pelo cliente e decisão do administrador.
- Histórico preservado e auditoria.

### Fora do escopo

- Catálogo de planos → 0021; cobrança e pagamento no gateway → 0022.
- Saldo, consumo, acúmulo e expiração de créditos → 0024.
- Vencimento, tolerância, suspensão automática e avisos → 0025.
- Telas do cliente (planos, contratar, cancelar, solicitar) → 0031.
- Relatórios e listas financeiras → 0026 e 0027.
- Cartão salvo e débito automático → backlog.

## 2. Contexto

Cada cliente tem **no máximo uma assinatura ativa** por barbearia (decidido). O ciclo é **mensal**, com vencimento no **mesmo dia da contratação** (em meses curtos, o último dia). A assinatura nasce **Pendente** e só fica **Ativa** quando a primeira cobrança é paga (evento "cobrança paga", 0022).

A **troca de plano** vale a partir do **próximo ciclo**; créditos não usados do plano anterior não migram. O cliente **cancela direto** (vale no fim do ciclo pago, sem devolução); a **alteração** é solicitada e o administrador decide, como no reagendamento da Fase 2.

Decisões compartilhadas: a assinatura guarda uma cópia das condições do plano (valor, serviços, quantidades, regra de créditos); cancelar nunca apaga histórico; notificações dentro do app pelo módulo da 0020.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente (contrata, cancela, solicita) e administrador (gere) |
| Decisão ou ação que muda | A relação do cliente com o plano passa a ter estado, ciclo e histórico confiáveis |
| Resultado esperado | Assinaturas corretas, com uma só ativa por cliente, cobrança a cada ciclo e histórico preservado |
| Métrica de sucesso | Uma assinatura contratada e paga fica Ativa e gera a cobrança do mês seguinte |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Contratar cria a assinatura Pendente com cópia das condições do plano e a primeira cobrança (0022); a contratação aceita chave de idempotência por tentativa (mesma convenção da 0015) | Must | Given plano disponível, When o cliente contrata, Then a assinatura fica Pendente e a cobrança é criada; Given a mesma tentativa repetida, When contrata, Then não cria segunda assinatura nem segunda cobrança |
| R2 | Um cliente tem no máximo uma assinatura Pendente, Ativa ou Suspensa por barbearia | Must | Given uma assinatura Ativa, When tenta contratar outra, Then recebe 409 |
| R3 | A assinatura fica Ativa quando a primeira cobrança é paga; o dia de vencimento dos ciclos seguintes é o dia da contratação (último dia do mês nos meses curtos), independentemente da data do pagamento | Must | Given cobrança paga em 31/01, When ativa, Then o próximo vencimento é o último dia de fevereiro; Given contratada em 31/01 e paga em 02/02, When ativa, Then o próximo vencimento continua no último dia de fevereiro |
| R4 | Um job gera a cobrança de cada ciclo antes do vencimento (antecedência de 5 dias, premissa da seção 11) para assinaturas Ativas | Must | Given assinatura Ativa, When chega a janela, Then existe uma cobrança Pendente do ciclo e nunca duas |
| R5 | O administrador altera o plano: a mudança vale no próximo ciclo e os créditos não usados do plano anterior não migram | Must | Given troca solicitada no meio do ciclo, When consulta, Then o plano atual segue até o fim do ciclo e o novo começa no seguinte |
| R6 | O cliente solicita a alteração de plano; o administrador aprova ou recusa, com motivo opcional na recusa e uma solicitação pendente por assinatura; a aprovação equivale à troca do R5 (vale no próximo ciclo) | Must | Given solicitação pendente, When o cliente pede outra, Then recebe 409; Given solicitação pendente, When o administrador aprova, Then a troca fica agendada para o próximo ciclo; Given a recusa com motivo, When o cliente consulta, Then vê o estado e o motivo e a assinatura não muda |
| R7 | O administrador suspende e reativa uma assinatura; a suspensão bloqueia só os créditos do plano (0024) | Must | Given assinatura suspensa, When reativada, Then volta a Ativa e os créditos voltam a valer |
| R8 | O administrador cancela a assinatura a qualquer momento, com efeito imediato; o cliente cancela direto, com efeito no fim do ciclo pago (assinatura Pendente: efeito imediato); cobranças Pendentes futuras são canceladas | Must | Given o cancelamento do cliente, When consulta, Then a assinatura segue Ativa até o fim do ciclo e depois fica Cancelada; Given o cancelamento pelo administrador, When consulta, Then a assinatura fica Cancelada na hora |
| R9 | O administrador vincula um cliente a um plano na web (contratação em nome do cliente), gerando a cobrança | Should | Given o administrador, When vincula, Then a assinatura é criada e a cobrança, gerada |
| R10 | O histórico de estados e de planos da assinatura é preservado e consultável; ações do administrador geram auditoria sem dados pessoais | Must | Given uma assinatura cancelada, When consulta, Then o histórico completo permanece |
| R11 | Consulta e listagem por cliente, plano e estado, com paginação; o cliente vê só a própria; o administrador vê todas; o barbeiro não tem acesso; dados isolados por barbearia com RLS | Must | Given outro cliente, When consulta a assinatura alheia, Then recebe 403 ou 404; Given um barbeiro, When consulta, Then recebe 403 |
| R12 | Estados e ações têm eventos de domínio (contratada, ativada, suspensa, reativada, cancelada, plano alterado) para os outros módulos | Must | Given uma ativação, When ocorre, Then o evento é gravado na tabela de eventos |
| R13 | O cancelamento da assinatura (do administrador ou do cliente) não cancela nem perdoa as cobranças Vencidas: elas permanecem devidas, continuam Vencidas e visíveis ao administrador (listas e totais da 0026), e podem ser pagas pelo gateway ou manualmente; só as cobranças Pendentes futuras são canceladas (R8) | Must | Given uma assinatura Ativa com uma cobrança Vencida, When o administrador a cancela, Then a assinatura fica Cancelada, a cobrança Vencida continua Vencida e consta na lista do administrador, e as Pendentes futuras ficam Canceladas; Given essa cobrança Vencida, When é paga, Then fica Paga e a assinatura continua Cancelada |

## 5. Fluxos e estados

- **Estados:** Pendente → Ativa → Suspensa → Ativa; Ativa ou Suspensa → Cancelada; Pendente → Cancelada (primeira cobrança não paga ou cancelamento).
- **Caminho feliz:** contratar → pagar → Ativa → cobranças mensais.
- **Vazio:** cliente sem assinatura retorna vazio.
- **Carregando:** botões bloqueados durante o envio.
- **Erro:** plano indisponível (422), assinatura duplicada (409), gateway indisponível na criação da cobrança (a assinatura não é criada), sem permissão (403).
- **Sucesso parcial:** assinatura e primeira cobrança na mesma transação; se a cobrança falhar, nada é criado.
- **Cancelamento/retry:** repetir cancelar, suspender ou reativar é idempotente.

## 6. Acceptance Criteria

- [ ] Given um plano disponível, When o cliente contrata e paga, Then a assinatura fica Ativa e o próximo vencimento está correto.
- [ ] Given uma assinatura Ativa, When o job do ciclo roda duas vezes, Then há uma só cobrança do ciclo.
- [ ] Given a troca de plano, When o ciclo termina, Then o novo plano passa a valer e o anterior aparece no histórico.
- [ ] Given o cancelamento direto do cliente, When o ciclo pago termina, Then a assinatura fica Cancelada e o histórico permanece.
- [ ] Given outro cliente, When tenta ver a assinatura alheia, Then é recusado.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre contratar, pagar, ciclo, trocar, suspender, cancelar e reativar.

## 7. O que fazer

1. Modelar `assinatura`, `assinatura_historico` e `solicitacao_alteracao_plano`, com `tenant_id`, RLS e migrations.
2. Implementar o domínio (estados, ciclo, datas) com TDD e os casos de uso.
3. Implementar endpoints (`/v1/assinaturas`, `/v1/solicitacoes-alteracao-plano`), o job de ciclo, os eventos e a auditoria.
4. Criar as telas de gestão de assinaturas na web (lista, detalhe, ações e decisão das solicitações).
5. Escrever testes unitários, de integração e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não consumir créditos nem calcular saldo (0024).
- Não suspender por atraso (0025).
- Não apagar histórico ao cancelar.
- Não permitir duas assinaturas vivas para o mesmo cliente.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0021 (planos), 0022 (cobrança) e 0020 (notificações em eventos) | Executar depois delas |
| Risco | Datas de ciclo em fusos e meses curtos | Cálculo no fuso da barbearia e testes de bordas |
| Risco | Geração duplicada de cobrança | Chave única por assinatura e ciclo |
| Risco | Spec grande (estados, ciclo, solicitações) | Mantida por compartilhar o agregado; refinar pode dividir |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (ciclo, idempotência, RLS) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo estados, ciclo e permissões.
- **Comportamento observável:** o administrador gere assinaturas na web e a API sustenta a contratação do cliente.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): vencimento no mesmo dia da contratação a cada mês; um ciclo mensal | cálculo de ciclo | — | Bruno Lucildo |
| Decidido (2026-12-22): troca de plano vale no próximo ciclo; créditos não migram | créditos | — | Bruno Lucildo |
| Decidido (2026-12-22): cancelamento do cliente é direto e vale no fim do ciclo pago; alteração é solicitada e o administrador decide | fluxo | — | Bruno Lucildo |
| Premissa: assinatura Pendente cancela sozinha se a primeira cobrança vencer sem pagamento | limpeza de dados | Não | Bruno Lucildo |
| Premissa: a cobrança do ciclo é gerada 5 dias antes do vencimento | experiência | Não | Bruno Lucildo |
| Premissa: não há devolução de valores no cancelamento | regra | Não | Bruno Lucildo |
| Pergunta (sugestão: vence no dia da contratação, no fim do dia, no fuso da barbearia): prazo para pagar a primeira cobrança, que define quando a assinatura Pendente é cancelada sozinha | primeira contratação | Não | Bruno Lucildo |
| Pergunta (sugestão: o ciclo e as datas seguem, mas nenhuma cobrança nova é gerada enquanto Suspensa; o administrador decide cancelar ou reativar): ciclo e cobrança de assinatura Suspensa | cobrança, 0024 e 0025 | Não | Bruno Lucildo |
| Decidido (2026-12-22): ao cancelar a assinatura, as cobranças Vencidas mantêm-se devidas e visíveis ao administrador (não são canceladas nem perdoadas automaticamente; R13) | inadimplência e 0025 e 0026 | — | Bruno Lucildo |
| Pergunta (sugestão: cancelar a Pendente e gerar outra com o valor do novo plano): troca aprovada depois que a cobrança do próximo ciclo já foi gerada | valor cobrado | Não | Bruno Lucildo |
| Pergunta (sugestão: só assinatura Ativa ou Suspensa pode solicitar alteração; a Pendente cancela e contrata outro): quem pode solicitar alteração de plano | 0031 | Não | Bruno Lucildo |
| Pergunta (sugestão: sim, aviso dentro do app, tipo novo da 0020): avisar o cliente da decisão da solicitação | notificações | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R1: idempotência da contratação; R3: âncora do dia de vencimento (contratação) com critério extra; R4: antecedência de 5 dias referenciada à premissa; R6: critérios de aprovação e recusa com motivo opcional (a 0031 R7 já mostra o motivo); R8: efeito imediato do administrador e da assinatura Pendente; R11: permissões do administrador e do barbeiro; seis perguntas não bloqueantes | Ambiguidade na data de ciclo, antecedência sem valor, critérios de decisão ausentes, estados Suspensa e Vencida sem regra, divergência com a 0031 |
| 2026-12-22 | **R13 novo (Must)**: cancelar a assinatura mantém as cobranças Vencidas devidas e visíveis ao administrador (só as Pendentes futuras são canceladas); pergunta correspondente de §11 decidida (antes sugeria o cancelamento manual) | Decisão do responsável no quiz das perguntas abertas |
