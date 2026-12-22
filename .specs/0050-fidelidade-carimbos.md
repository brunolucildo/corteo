# 0050 — Fidelidade: regra e carimbos

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** fidelidade-carimbos
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0006 e 0019; ADR 0008; integra-se ao mecanismo de anonimização da 0035 (Fase 4, já existente)

## 1. Escopo

### Dentro do escopo

- **Configuração do programa** pelo administrador: ligado ou desligado, número de atendimentos por recompensa (N) e a **recompensa** (um serviço gratuito).
- **Acúmulo de carimbos**: cada atendimento **Concluído** (avulso ou por plano) gera um carimbo para o cliente, por job, a partir do evento da 0019.
- **Cartão de fidelidade** do cliente (carimbos atuais, recompensas disponíveis) e **histórico de carimbos**.
- Consulta do cartão pelo administrador no detalhe do cliente.

### Fora do escopo

- Resgate da recompensa no agendamento e visualização no app → 0051.
- Pontos por valor gasto e catálogo de recompensas → não adotados.
- Desconto percentual como recompensa → não adotado.
- Campanhas, aniversariante e indicação → backlog.
- Carimbos retroativos de atendimentos anteriores à ativação do programa → backlog (premissa: só contam os concluídos depois da ativação).

## 2. Contexto

O responsável decidiu a mecânica: **cartão de carimbos**. A cada **N** atendimentos **Concluídos** (conta qualquer atendimento, **avulso ou por plano**), o cliente ganha uma **recompensa**: um **serviço gratuito** definido pelo administrador. O acúmulo é feito por **job** que consome o evento "atendimento concluído" (0019), de forma **idempotente** por agendamento.

O carimbo **não depende** de recebimento no caixa nem de pagamento. **Cliente ausente e cancelados não contam.** Quando o cartão completa N carimbos, gera uma **recompensa disponível** e o cartão recomeça (carimbos além de N passam para o próximo cartão).

Decisões compartilhadas: eventos por tabela e job; auditoria da configuração; RLS; dados pessoais fora de logs; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (configura e consulta), cliente (acumula, via 0051) |
| Decisão ou ação que muda | A barbearia recompensa quem volta |
| Resultado esperado | Carimbos corretos e recompensas geradas sem trabalho manual |
| Métrica de sucesso | Cada atendimento concluído gera exatamente um carimbo, mesmo com evento repetido |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador liga e desliga o programa e define N (inteiro de 2 a 50) e o serviço gratuito da recompensa (serviço ativo) | Must | Given N 1, When salva, Then recebe 422; Given N 10, Then salva |
| R2 | Com o programa ligado, cada atendimento Concluído do cliente gera um carimbo, uma única vez por agendamento, por job idempotente | Must | Given o evento repetido, When processa duas vezes, Then há um só carimbo |
| R3 | Cliente ausente, Cancelado e atendimentos concluídos fora de um período em que o programa estava ligado não geram carimbo; vale o instante da conclusão, comparado ao histórico de liga e desliga (e não o instante em que o job processa) | Must | Given um atendimento Cliente ausente, When processa, Then não há carimbo; Given um atendimento concluído com o programa desligado e processado depois de religá-lo, When processa, Then não há carimbo |
| R4 | Ao atingir N carimbos, o cartão gera uma recompensa disponível e publica o evento "recompensa gerada" (tabela de eventos, para a notificação da 0051), e recomeça, mantendo o excedente; os carimbos de um mesmo cliente são processados em série | Must | Given 9 carimbos e N 10, When o décimo chega, Then há uma recompensa e o cartão volta a 0; Given dois atendimentos do mesmo cliente processados ao mesmo tempo no limite do cartão, When executam, Then não há recompensa duplicada nem carimbo perdido |
| R5 | O administrador consulta o cartão do cliente (carimbos, recompensas disponíveis e resgatadas) e o histórico, no detalhe do cliente | Must | Given um cliente, When abre o detalhe, Then vê o cartão e o histórico |
| R6 | Alterar N ou a recompensa vale para o futuro: recompensas já geradas mantêm o serviço original; carimbos acumulados não são recalculados | Must | Given N alterado, When consulta uma recompensa antiga, Then ela mantém o serviço original |
| R7 | Desligar o programa suspende o acúmulo e preserva carimbos e recompensas existentes | Must | Given o programa desligado, When um atendimento conclui, Then não há carimbo novo e o cartão permanece |
| R8 | A anonimização do titular usa o mecanismo da 0035: o cartão do cliente deixa de identificar a pessoa (ADR 0014; o histórico agregado pode permanecer sem vínculo identificável) | Must | Given a anonimização, When consulta, Then o cartão não identifica a pessoa |
| R9 | Somente administradores configuram; dados isolados por barbearia com RLS; alterações geram auditoria sem dados pessoais | Must | Given um cliente, When tenta configurar, Then recebe 403 |
| R10 | Tela de configuração e cartão no detalhe do cliente na web, com estados vazio, carregando e erro | Should | Given o programa desligado, When abre a configuração, Then vê o estado desligado com a ação "Ativar" |

## 5. Fluxos e estados

- **Caminho feliz:** o administrador ativa o programa → clientes são atendidos → os carimbos acumulam → a recompensa fica disponível.
- **Vazio:** cliente sem carimbos mostra cartão vazio.
- **Carregando:** esqueleto; botão de salvar bloqueado durante o envio.
- **Erro:** N inválido (422), serviço inativo (422), sem permissão (403).
- **Sucesso parcial:** cada atendimento é processado em transação própria, em série por cliente.
- **Cancelamento/retry:** o job repete sem duplicar.

## 6. Acceptance Criteria

- [ ] Given o programa ligado com N 3, When três atendimentos do cliente são concluídos, Then há uma recompensa disponível e o cartão zera.
- [ ] Given o mesmo evento repetido, When processa, Then há um só carimbo.
- [ ] Given um Cliente ausente, When processa, Then não gera carimbo.
- [ ] Given o programa desligado e religado, When processa um atendimento concluído no intervalo desligado, Then não gera carimbo.
- [ ] Given o décimo carimbo, When processa, Then o evento "recompensa gerada" é gravado uma vez.
- [ ] Given N alterado, When consulta uma recompensa antiga, Then ela mantém o serviço de origem.
- [ ] Given dois tenants, When cada um consulta, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre configurar, acumular e completar o cartão.

## 7. O que fazer

1. Modelar `fidelidade_config`, `fidelidade_carimbo` e `fidelidade_recompensa`, com `tenant_id`, RLS e migrations.
2. Implementar o domínio (acúmulo, ciclo do cartão) com TDD e o consumidor do evento de conclusão por job idempotente.
3. Implementar endpoints (`/v1/fidelidade/configuracao`, `/v1/clientes/{id}/fidelidade`) e a auditoria.
4. Criar a tela de configuração e o cartão no detalhe do cliente na web.
5. Escrever testes unitários, de integração e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não implementar resgate nem telas do app (0051).
- Não contar Cliente ausente nem cancelados.
- Não calcular pontos por valor nem desconto.
- Não recalcular carimbos antigos ao mudar a regra.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0006 (serviços) e 0019 (evento de conclusão) | Executar depois delas |
| Risco | Evento duplicado | Idempotência por agendamento |
| Risco | Cliente anonimizado com cartão | Tratado na anonimização (R8) e testado |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (idempotência, RLS) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo acúmulo, ciclo do cartão e regras de exclusão.
- **Comportamento observável:** o cartão do cliente acumula carimbos e gera recompensa ao completar N.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): cartão de carimbos; todo atendimento Concluído conta (avulso ou por plano); recompensa é um serviço gratuito definido pelo administrador | regra | — | Bruno Lucildo |
| Premissa: só contam atendimentos concluídos depois de ligar o programa | regra | Não | Bruno Lucildo |
| Premissa: uma única recompensa configurada por barbearia | modelo | Não | Bruno Lucildo |
| Premissa: recompensas não expiram | regra | Não | Bruno Lucildo |
| Pergunta: quando N é reduzido abaixo dos carimbos acumulados (ex.: 8 carimbos e N de 10 para 5), o que acontece no próximo carimbo. Sugestão: gerar as recompensas devidas (9 carimbos com N 5 geram uma recompensa e mantêm 4), sem recalcular o passado | regra de R6 | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R3 (critério de ativação pelo instante da conclusão, com histórico de liga e desliga), R4 (evento "recompensa gerada" para a 0051 e processamento em série por cliente), R8 (mecanismo de anonimização da 0035 em vez de "remover", coerente com o ADR 0014); Relacionados; fluxo, critérios e pergunta sobre redução de N | A 0051 R8 precisava de um evento que a 0050 não publicava; job assíncrono tornava "programa desligado" ambíguo; concorrência no limite do cartão; R8 contradizia o critério |
