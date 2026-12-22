# 0043 — Unidades da barbearia

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** unidades-cadastro
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-5-evolucao-breakdown.md`; depende de 0002, 0005 e 0007 (Fase 1); ADR 0004; `.docs/ROADMAP.md`, `DATA.md`, `ARCHITECTURE.md`

## 1. Escopo

### Dentro do escopo

- Entidade **unidade** (filial) **dentro** da barbearia: nome, endereço, contato e situação (ativa ou inativa).
- **Unidade padrão** criada para todas as barbearias existentes, sem quebrar nada.
- **Profissional pertence a exatamente uma unidade**; troca de unidade pelo administrador.
- **Unidade ativa** escolhida pelo administrador na web, usada para filtrar listas e telas que passam a ter unidade (spec 0044 e seguintes).
- Contrato técnico: coluna de unidade nas tabelas que dependem dela e como a API recebe a unidade.
- ADR da decisão: unidade é nível **dentro** do tenant, sem alterar o isolamento por barbearia.

### Fora do escopo

- Escolha de unidade no agendamento, disponibilidade e agenda por unidade → 0044.
- Caixa, despesas e estoque por unidade → 0045, 0047 e 0048.
- Administrador restrito a uma unidade (decidido: não existe; o administrador vê todas).
- Relatórios comparativos entre unidades → 0053.
- Serviços, planos e clientes por unidade (decidido: são da barbearia, compartilhados).

## 2. Contexto

O ROADMAP deixou "múltiplas unidades" em aberto. O responsável decidiu: **unidade é um nível dentro da barbearia** (um tenant, várias filiais). O isolamento por `tenant_id` e RLS **não muda** (ADR 0004); a unidade é um filtro de negócio **dentro** do tenant.

O que é da **barbearia** (compartilhado): clientes, serviços, planos, assinaturas, cobranças, comissões e configuração. O que é da **unidade**: profissionais (e suas agendas), agendamentos (por meio do profissional), caixa, despesas e estoque. **Barbeiros ficam em uma unidade**; o administrador gere todas e escolhe a unidade ativa.

A migração deve ser **retrocompatível**: toda barbearia existente ganha uma unidade padrão e todos os profissionais vão para ela.

Decisões compartilhadas: RLS inalterada; auditoria dos cadastros; dados pessoais fora de logs; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (dono de uma ou mais filiais) |
| Decisão ou ação que muda | A barbearia passa a operar em mais de um endereço dentro do mesmo sistema |
| Resultado esperado | Cadastro de unidades e profissionais distribuídos, sem quebrar as barbearias com uma só |
| Métrica de sucesso | Barbearia existente continua funcionando com a unidade padrão após a migração |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador cria, edita, ativa e desativa unidades com nome (único na barbearia), endereço e contato | Must | Given nome já usado, When salva, Then recebe 409 |
| R2 | Toda barbearia tem pelo menos uma unidade ativa; a última ativa não pode ser desativada | Must | Given uma só unidade ativa, When tenta desativar, Then recebe 409 |
| R3 | A migração cria uma unidade padrão em cada barbearia existente e associa todos os profissionais a ela, sem alterar agendamentos | Must | Given dados antigos, When migra, Then todos os profissionais têm unidade e a agenda segue igual |
| R4 | Cada profissional pertence a exatamente uma unidade; o administrador o transfere para outra unidade ativa. A transferência é bloqueada enquanto o profissional tiver agendamentos futuros (Agendado, Confirmado ou Em atendimento), com a orientação de cancelá-los ou trocar o profissional antes (premissa). A transferência guarda o histórico (unidade anterior e data) e não altera a unidade de agendamentos passados | Must | Given agendamento futuro, When transfere, Then recebe 409 com a orientação; Given transferência concluída, When consulta um agendamento passado, Then ele continua na unidade anterior |
| R5 | Desativar uma unidade exige que ela não tenha profissionais ativos nem agendamentos futuros, nem caixa aberto, estoque com saldo ou despesas a pagar (409 com a orientação: fechar o caixa, zerar o estoque por saída ou ajuste, quitar ou cancelar as despesas); a unidade padrão não pode ser desativada (premissa). As verificações de caixa, estoque e despesas são acrescentadas pelas 0045, 0047 e 0048, que vêm depois; até lá vale só a verificação de profissionais e agendamentos | Must | Given profissional ativo, When desativa a unidade, Then recebe 409; Given a unidade padrão, When tenta desativar, Then recebe 409; Given (com as 0045, 0047 e 0048 entregues) caixa aberto, estoque com saldo ou despesa a pagar na unidade, When desativa, Then recebe 409 com a orientação correspondente (critérios nas 0045 R11, 0047 R10 e 0048 R12) |
| R6 | O administrador escolhe a unidade ativa na web (ou "todas") e a escolha persiste na sessão do navegador e filtra as listas que têm unidade (a API não guarda a unidade ativa: a web a envia em cada consulta, conforme R7) | Must | Given a unidade B ativa, When abre a lista de profissionais, Then vê só os dela |
| R7 | A API aceita a unidade como parâmetro explícito, validada contra a barbearia e o papel; barbeiro só enxerga a própria | Must | Given um barbeiro, When pede outra unidade, Then recebe 403 |
| R8 | A criação de barbearia pela CLI cria a unidade padrão; as unidades herdam o fuso da barbearia | Must | Given a CLI, When cria a barbearia, Then ela já tem uma unidade |
| R9 | Alterações geram auditoria sem dados pessoais; dados isolados por barbearia com RLS | Must | Given duas barbearias, When cada uma lista, Then não vê as unidades da outra |
| R10 | Tela de unidades na web com listagem, formulário e seletor de unidade ativa, com estados vazio, carregando e erro | Should | Given uma só unidade, When abre o seletor, Then o seletor não aparece (sem ruído para barbearia simples) |
| R11 | Qualquer vínculo ativo consulta o catálogo de unidades ativas (nome, endereço e contato); só o administrador altera. O catálogo não é filtrado pela unidade do barbeiro (o filtro de R7 vale para dados da unidade) | Must | Given um cliente, When consulta as unidades, Then vê só as ativas e, When tenta criar ou editar, Then recebe 403 |

## 5. Fluxos e estados

- **Caminho feliz:** o administrador cria a unidade → transfere profissionais → escolhe a unidade ativa → vê as listas filtradas.
- **Vazio:** barbearia com uma unidade não mostra seletor.
- **Carregando:** esqueleto da lista; botões bloqueados durante o envio.
- **Erro:** nome duplicado (409), última unidade ativa (409), transferência bloqueada (409), sem permissão (403).
- **Sucesso parcial:** a transferência de profissional é atômica.
- **Concorrência:** a verificação de agendamentos futuros e a transferência (ou a desativação da unidade) ocorrem na mesma transação, com o profissional (ou a unidade) bloqueado; um agendamento criado ao mesmo tempo ou impede a transferência (409) ou a antecede.
- **Cancelamento/retry:** repetir a ativação e a desativação é idempotente.

## 6. Acceptance Criteria

- [ ] Given uma barbearia existente, When a migração roda, Then existe uma unidade padrão com todos os profissionais.
- [ ] Given duas unidades, When o administrador troca a unidade ativa, Then as listas de profissionais mudam.
- [ ] Given uma unidade com profissional ativo, When tenta desativá-la, Then é recusado.
- [ ] Given um barbeiro, When tenta acessar outra unidade, Then é recusado.
- [ ] Given dois tenants, When cada um lista, Then não vê o outro.
- [ ] Given um profissional transferido, When consulta agendamentos anteriores à transferência, Then eles seguem na unidade anterior.
- [ ] Given a unidade padrão, When tenta desativá-la, Then é recusado.
- [ ] Given (após as 0045, 0047 e 0048) uma unidade com caixa aberto, estoque com saldo ou despesas a pagar, When tenta desativá-la, Then recebe 409 com a orientação, e desativa depois de regularizar.
- [ ] Given um cliente, When consulta as unidades, Then vê só as ativas e não pode alterá-las.
- [ ] Given o E2E (Playwright, web e API), When roda, Then cobre criar, transferir, desativar e seleção de unidade.

## 7. O que fazer

1. Registrar o ADR "unidade é nível dentro do tenant" e atualizar `ARCHITECTURE.md`, `DATA.md` e `ROADMAP.md` (fecha o A DEFINIR).
2. Modelar `unidade` e a associação do profissional, com `tenant_id`, RLS e migration retroativa; definir o padrão de coluna de unidade para as specs seguintes.
3. Implementar domínio, casos de uso e endpoints (`/v1/unidades`), com auditoria; ajustar a CLI de criação de barbearia.
4. Criar as telas e o seletor de unidade ativa na web.
5. Escrever testes de migração, de integração (RLS, permissões) e E2E; atualizar `API.md`.

## 8. O que não fazer

- Não alterar o isolamento por barbearia nem criar tenant por unidade.
- Não criar o papel de administrador de unidade.
- Não mover clientes, serviços e planos para a unidade.
- Não implementar agendamento por unidade (0044).
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | Fase 1: barbearia (0002), papéis (0005) e profissionais (0007) | Executar depois das Fases 1 a 4 do mapa |
| Risco | Migração em barbearia com dados reais | Migração retrocompatível, testada em cópia com dados semeados |
| Risco | Decisão estrutural tocando muitas tabelas | ADR e contrato de coluna de unidade definidos aqui, aplicados por spec |
| Risco | Seletor de unidade confuso para barbearia simples | Seletor só aparece com duas ou mais unidades |

## 10. Resultado

- **Comando/verificação:** testes de migração, de integração (RLS, permissões) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes, incluindo migração sobre dados existentes.
- **Comportamento observável:** o administrador cria unidades, distribui profissionais e filtra a web pela unidade ativa.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): unidade é um nível dentro da barbearia (um tenant, várias filiais) | modelo de dados | — | Bruno Lucildo |
| Decidido (2026-12-22): o administrador vê e gere todas as unidades; barbeiros ficam em uma unidade | permissões | — | Bruno Lucildo |
| Premissa: clientes, serviços, planos e assinaturas são da barbearia, compartilhados entre unidades | modelo | Não | Bruno Lucildo |
| Premissa: transferir profissional com agendamentos futuros é bloqueado | regra | Não | Bruno Lucildo |
| Premissa: a unidade entra na API como parâmetro explícito de consulta (nome a definir no plano) | contrato | Não | Bruno Lucildo |
| Premissa: a unidade padrão não pode ser desativada e não há troca de unidade padrão nesta fase (as 0045 e 0047 usam a padrão para mensalidades e despesas gerais) | modelo | Não | Bruno Lucildo |
| Decidido (2026-12-22): desativar unidade com caixa aberto, estoque com saldo ou despesas a pagar é bloqueado (409) com orientação para fechar o caixa, zerar o estoque por saída ou ajuste (a transferência de estoque entre unidades está no backlog) e quitar ou cancelar as despesas | regra | — | Bruno Lucildo |
| Risco de ordem: esta spec é entregue antes das 0045, 0047 e 0048, então as verificações novas do R5 só existem depois delas (cada uma as implementa e as testa); a 0043 só bloqueia por profissionais e agendamentos até lá | execução | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 5 |
| 2026-12-22 | R4 sem ambiguidade (status que bloqueiam, histórico da transferência, unidade de agendamentos passados preservada); R5 e premissa: unidade padrão não desativável; R6: API não guarda a unidade ativa; novo R11 (catálogo de unidades para qualquer vínculo ativo); linha de concorrência no fluxo; critérios e perguntas correspondentes | Lacunas: 0044 R1 e R6 precisam do catálogo para o cliente; unidade padrão desativável quebraria as mensalidades da 0045; transferência alteraria a unidade de agendamentos passados |
| 2026-12-22 | R5: desativação também bloqueada com caixa aberto, estoque com saldo ou despesas a pagar (409 com orientação), com a nota de que essas verificações chegam com as 0045, 0047 e 0048; pergunta de §11 decidida e risco de ordem registrado | Decisão do responsável no quiz das perguntas abertas |
