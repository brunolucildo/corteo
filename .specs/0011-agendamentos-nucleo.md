# 0011 — Núcleo do agendamento

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** pronta
- **Slug:** agendamentos-nucleo
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende da Fase 1 (0005, 0006, 0007, 0008, 0009); ADRs 0003, 0004, 0009; `.docs/BUSINESS.md` §6.1 e §6.2, `DATA.md`, `SECURITY.md` §6

## 1. Escopo

### Dentro do escopo

- Entidade **agendamento** com **itens de serviço**, cliente, profissional, início, fim, status, observações e origem (administrador ou cliente).
- **Snapshot** de preço, duração e tempo adicional de cada serviço no momento da criação.
- **Restrição de exclusão** no PostgreSQL que impede sobreposição por profissional.
- Criação de agendamento pela API com profissional e horário explícitos, com chave de idempotência; validação contra jornada, folgas, ausências e bloqueios (0008).
- Cancelamento, com a regra de antecedência do cliente.
- **Histórico de status**, eventos de domínio e auditoria do grupo "agendamentos".
- Consulta por identificador e listagem por período, profissional e cliente, com permissões por papel.

### Fora do escopo

- Cálculo e oferta de horários disponíveis, intervalo de início por serviço e "qualquer profissional" → 0012.
- Atualização em tempo real → 0013.
- Telas da agenda do administrador, criação manual na web, edição e troca de profissional → 0014.
- Agendamento pelo cliente no app → 0015; telas de "meus agendamentos" → 0016.
- Solicitação de reagendamento → 0017.
- Transições Confirmado, Em atendimento, Concluído e Cliente ausente → 0019.
- Notificações → 0020.
- Utilização de plano, cobrança e comissão → Fase 3.

## 2. Contexto

A restrição de exclusão por profissional (ADR 0009) garante, no banco, que dois agendamentos não ocupem o mesmo profissional ao mesmo tempo, mesmo com requisições simultâneas. O agendamento guarda **preço e duração do momento da criação**, de modo que alterar um serviço não altera agendamentos existentes (`BUSINESS.md` 6.2).

Esta spec é **habilitadora**: 0012, 0013, 0014, 0015, 0016, 0017, 0018 e 0019 dependem do modelo e das regras daqui. Não tem tela: é verificada por testes de integração e E2E de API (Playwright).

Decisões compartilhadas: o agendamento nasce **Agendado**; o cliente cancela até 2 horas antes; o administrador cancela antes do atendimento; auditoria e eventos seguem o padrão do épico.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador, barbeiro e cliente (consomem o modelo nas specs seguintes) |
| Decisão ou ação que muda | Existe um registro confiável de quem vai ser atendido, por quem, quando e por quanto |
| Resultado esperado | Nenhum conflito de horário passa, mesmo sob concorrência, e o histórico é preservado |
| Métrica de sucesso | Teste de concorrência prova que só uma de duas criações simultâneas no mesmo horário vence |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O agendamento guarda cliente, profissional, início e fim (UTC), status, observações opcionais (até 300 caracteres) e origem | Must | Given dados válidos, When cria, Then o agendamento existe com status Agendado; Given observações acima de 300 caracteres, Then recebe 422 |
| R2 | Cada item de serviço guarda nome, preço em centavos, duração e tempo adicional do momento da criação | Must | Given um serviço alterado depois, When consulta o agendamento, Then os valores do item não mudaram |
| R3 | O fim é o início mais a soma das durações dos serviços mais o tempo adicional (o maior entre os serviços escolhidos) aplicado uma vez ao final (decidido) | Must | Given serviços de 30 e 20 minutos e adicional de 10, When cria às 10:00, Then o fim é 11:00 |
| R4 | Uma restrição de exclusão no banco impede sobreposição de agendamentos do mesmo profissional, exceto os Cancelados | Must | Given um agendamento 10:00–10:30, When tenta criar outro 10:15–10:45 para o mesmo profissional, Then o banco recusa e a API devolve 409; Given o primeiro Cancelado, Then cria; Given o primeiro 10:00–10:30, When cria outro 10:30–11:00, Then é aceito (intervalos semiabertos) |
| R5 | Duas criações simultâneas no mesmo horário e profissional resultam em exatamente uma criada e uma recusada | Must | Given duas requisições concorrentes, When executam, Then uma recebe 201 e a outra 409 |
| R6 | A criação exige cliente ativo, profissional ativo que execute todos os serviços (ativos) e horário dentro da jornada, sem folga, ausência, férias nem bloqueio (0008) | Must | Given profissional em folga, When cria nesse dia, Then recebe 422 no formato padrão; Given serviço que ele não executa, Then 422 |
| R7 | O cancelamento passa Agendado ou Confirmado a Cancelado e libera o horário; o cancelamento feito pelo administrador aceita motivo opcional (texto curto, guardado no agendamento e lido só pelo administrador: não é exibido ao cliente nem enviado na notificação) | Must | Given um Agendado, When cancela, Then o horário volta a aceitar outro agendamento; Given um motivo informado pelo administrador, When o administrador consulta, Then o motivo consta; Given o mesmo agendamento, When o cliente (dono) o consulta, Then a resposta não traz o motivo; Given um cancelamento sem motivo, Then é aceito; Given um Concluído, When cancela, Then recebe 422 |
| R8 | O cliente cancela apenas o próprio agendamento e até 2 horas antes do início; o administrador cancela antes do horário de início; o barbeiro não cancela | Must | Given 90 minutos antes, When o cliente cancela, Then recebe 422; Given o administrador antes do início, Then cancela; Given o administrador após o horário de início, Then recebe 422; Given um barbeiro, Then recebe 403; Given o agendamento de outro cliente, When o cliente cancela, Then recebe 403 |
| R9 | Cada mudança de status é registrada com status anterior, novo, ator e instante | Must | Given um cancelamento, When consulta o histórico, Then há o registro com o ator |
| R10 | Criação e cancelamento publicam eventos de domínio (agendamento criado, agendamento cancelado), gravados em uma tabela de eventos na mesma transação do dado, e geram auditoria quando feitos pelo administrador | Must | Given uma criação pelo administrador, When a transação confirma, Then o evento está gravado e há registro de auditoria sem dados pessoais; Given a transação desfeita, Then nenhum evento existe |
| R11 | O administrador consulta todos os agendamentos da barbearia; o barbeiro, os seus; o cliente, os seus; listagem por período, profissional, cliente, serviço e status, com ordenação crescente ou decrescente por início e paginação (convenção da 0006), para atender as telas das specs seguintes; a resposta ao barbeiro traz do cliente apenas o nome (sem CPF, e-mail, telefone nem data de nascimento) | Must | Given um barbeiro, When lista, Then vê só os agendamentos dele e, do cliente, só o nome; Given um cliente, Then só os dele; Given um barbeiro sem profissional associado (0007), Then recebe coleção vazia; Given o filtro por status e a ordem decrescente, When lista, Then recebe o recorte ordenado |
| R12 | Dados isolados por barbearia com RLS | Must | Given agendamentos em A e B, When A lista, Then não vê os de B |
| R13 | A criação aceita uma chave de idempotência enviada pelo cliente da API: a repetição da mesma chave não cria outro agendamento e devolve o resultado da primeira | Must | Given duas requisições com a mesma chave e o mesmo conteúdo, When executam, Then existe um só agendamento e a segunda devolve o mesmo resultado (sem 409 contra si mesma) |

## 5. Fluxos e estados

- **Permissões:** criar: administrador (para qualquer cliente) e cliente (só para si); barbeiro recebe 403 (criação pelo barbeiro está no backlog). Cancelar: administrador e cliente dono (R8). Consultar: R11. Outros vínculos ou barbearias: 403 ou 404 sem revelar existência.
- **Caminho feliz:** criar → (status Agendado) → consultar → cancelar se preciso.
- **Vazio:** listagens sem resultado retornam coleção vazia.
- **Carregando:** não se aplica (sem tela).
- **Erro:** 409 conflito de horário, 422 regra violada (jornada, folga, serviço não executado, prazo de cancelamento), 403 papel, 404 inexistente, sempre em `problem+json`.
- **Sucesso parcial:** criação e histórico na mesma transação; falha em qualquer parte desfaz tudo.
- **Efeito sobre solicitações de reagendamento:** o cancelamento publica o evento "agendamento cancelado", que a 0017 consome para encerrar a solicitação pendente do agendamento (0017 R13); a 0011 não conhece a solicitação.
- **Cancelamento/retry:** cancelar um agendamento já cancelado é idempotente (200 sem novo registro de histórico); repetir a criação com a mesma chave de idempotência devolve o resultado da primeira (R13).

## 6. Acceptance Criteria

- [ ] Given dois agendamentos concorrentes no mesmo horário e profissional, When rodam, Then exatamente um é criado.
- [ ] Given um agendamento criado, When o preço do serviço muda, Then o agendamento mantém o preço original.
- [ ] Given um agendamento cancelado, When outro é criado no mesmo horário, Then é aceito.
- [ ] Given um cliente a 90 minutos do início, When tenta cancelar, Then é recusado.
- [ ] Given a mesma chave de idempotência enviada duas vezes, When a criação é repetida, Then existe um só agendamento.
- [ ] Given um barbeiro, When tenta criar ou cancelar, Then recebe 403.
- [ ] Given dois tenants, When cada um lista, Then não enxerga o outro (teste de isolamento do módulo).
- [ ] Given o E2E de API (Playwright), When roda, Then cobre criar, conflito, cancelar e permissões.

## 7. O que fazer

1. Modelar `agendamento`, `agendamento_item` e `agendamento_historico_status`, com `tenant_id`, RLS e migrations; a restrição de exclusão entra em SQL manual na migration (ADR 0009).
2. Implementar o domínio (cálculo do fim, regras de cancelamento, estados) com TDD.
3. Implementar casos de uso e endpoints (`/v1/agendamentos`), eventos de domínio e auditoria. Criar a tabela de eventos e o gravador transacional (decidido em 2026-12-22), reutilizados pelas specs seguintes; o processamento por job fica na 0020.
4. Escrever testes de integração (concorrência, RLS, restrição) e E2E de API.
5. Registrar o modelo em `DATA.md` e as rotas em `API.md`.

## 8. O que não fazer

- Não implementar disponibilidade, "qualquer profissional", telas nem notificações.
- Não proteger o conflito apenas na aplicação: a garantia é do banco.
- Não copiar dados do cliente para o agendamento além do identificador.
- Não registrar dados pessoais (inclusive o texto das observações e do motivo de cancelamento) em log, auditoria, evento ou mensagem de erro.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | Fase 1: serviços (0006), profissionais (0007), horários (0008), clientes (0009), papéis e auditoria (0005) | Executar depois da Fase 1 |
| Risco | A restrição de exclusão exige SQL manual no Drizzle e extensão do PostgreSQL | Registrar em ADR e testar a migration em PostgreSQL real |
| Risco | Estados que ocupam horário mal definidos | Regra única: só Cancelado libera; testes por status |
| Risco | Spec com muitos requisitos Must | Mantida só com o núcleo; disponibilidade e telas ficam nas vizinhas |

## 10. Resultado

- **Comando/verificação:** testes unitários do domínio, de integração com PostgreSQL real (concorrência, RLS, restrição) e E2E de API com Playwright.
- **Evidência esperada:** testes verdes, incluindo a corrida de duas criações.
- **Comportamento observável:** pela API, o administrador cria, consulta e cancela; conflitos são recusados.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): com vários serviços, o tempo adicional é o maior entre eles, aplicado uma vez ao final | duração ocupada | — | Bruno Lucildo |
| Decidido (2026-12-22): só o status Cancelado libera o horário (Cliente ausente e Concluído continuam ocupando o intervalo passado) | restrição de dados | — | Bruno Lucildo |
| Decidido (2026-12-22): cliente com dois agendamentos sobrepostos em profissionais diferentes é permitido | restrição de dados | — | Bruno Lucildo |
| Decidido (2026-12-22): o prazo de 2 horas do cliente é uma constante do sistema | configuração | — | Bruno Lucildo |
| Decidido (2026-12-22): garantia híbrida: eventos gravados em tabela na mesma transação e processados por job (notificações e comissão); SSE em memória após o commit | consistência com a 0020 | — | Bruno Lucildo |
| Premissa: intervalos ocupados são semiabertos [início, fim): um agendamento pode começar no instante em que outro termina | restrição de dados e horários oferecidos | Não | Bruno Lucildo |
| Premissa: chave de idempotência da criação enviada em cabeçalho pelo cliente da API, gerada por tentativa; nome do cabeçalho e prazo de retenção da chave definidos no plano e em `API.md` | duplicidade na 0015 e na 0014 | Não | Bruno Lucildo |
| Premissa: o limite de 300 caracteres das observações (decidido para o cliente na 0015) vale também para o administrador; o motivo de cancelamento tem limite curto definido no plano e só o administrador o lê (o cliente não o vê) | privacidade e validação | Não | Bruno Lucildo |
| Premissa: "antes do início" do cancelamento pelo administrador é o horário de início do agendamento; Agendado ou Confirmado que passou do horário sem ação só sai desse estado por Confirmado e ações da 0019 (rotina de encerramento é backlog da 0019) | regra de cancelamento | Não | Bruno Lucildo |
| Retenção da tabela de eventos já processados (contém só identificadores) | dados e operação | Não (definida no plano da 0020, que processa os eventos) | Bruno Lucildo |
| Decidido (2026-12-22): o cancelamento pelo administrador guarda motivo opcional (texto curto) no agendamento; o motivo não é exibido ao cliente nem enviado na notificação (0014, 0016, 0020, 0037) | modelo de dados e privacidade | — | Bruno Lucildo |
| Decisão do catálogo de eventos: 0011 publica "agendamento criado" e "agendamento cancelado"; "agendamento alterado" nasce na 0014 (e na aprovação da 0017) e "status alterado" na 0019, na mesma tabela e no mesmo formato | contrato entre specs | — (registro) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | R1: limite de 300 caracteres nas observações; R3: "o maior" tempo adicional explícito; R4: critério de intervalos semiabertos; R7: motivo opcional de cancelamento e 422 fora de Agendado/Confirmado; R8: barbeiro 403, 403 para agendamento alheio e 422 do administrador após o início; R11: filtros por serviço e status, ordenação e paginação exigidos pelas 0014 e 0016, resposta ao barbeiro só com o nome do cliente; **R13 novo (Must)**: chave de idempotência da criação, extraída da premissa já registrada na 0015; permissões em §5; premissas e perguntas novas em §11 | Auditoria do `refine-spec`: critérios ausentes, permissão do barbeiro indefinida, contrato de listagem insuficiente para os consumidores, idempotência sem dono |
| 2026-12-22 | R7: motivo opcional restrito ao cancelamento do administrador, guardado no agendamento, não exibido ao cliente nem enviado na notificação (critério de leitura pelo cliente); §5: o evento de cancelamento encerra a solicitação de reagendamento pendente (0017 R13); decisão em §11 | Decisão do responsável no quiz das perguntas abertas |
| 2026-12-23 | Implementação: a chave de idempotência **não expira** (o plano previa 24 h; a spec deixava o prazo para o plano e `API.md`). E2E de API executado (193 testes no total) | Reconciliação com o Advisor no plano 0011 (premissa 7); ADR 0033 `proposto` |
