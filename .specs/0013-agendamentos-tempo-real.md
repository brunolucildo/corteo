# 0013 — Tempo real da agenda (SSE)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** agendamentos-tempo-real
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-2-agendamentos-breakdown.md`; depende de 0011; ADR 0012; `.docs/API.md` §5, `ARCHITECTURE.md`

## 1. Escopo

### Dentro do escopo

- Fluxo **SSE** (Server-Sent Events) autenticado, por barbearia, que avisa mudanças de agendamento e de disponibilidade.
- Eventos para agendamento criado, alterado, cancelado e com status alterado, e para disponibilidade alterada de um profissional em uma data.
- Controle de acesso: cada conexão recebe só eventos que o papel e o vínculo permitem.
- Reconexão, batimento e expiração de sessão.
- Cliente de consumo reutilizável para a web e para o app.

### Fora do escopo

- Telas que consomem o fluxo → 0014, 0015 e 0018.
- Notificações persistidas e lista de notificações (ainda que por SSE) → 0020.
- Criação e cancelamento de agendamentos → 0011.
- Barramento para mais de uma instância da API → backlog (decidir ao definir a hospedagem).
- WebSocket → não adotado (ADR 0012).

## 2. Contexto

O ADR 0012 escolheu SSE para avisar o cliente de mudanças de disponibilidade; a validação final é sempre do servidor. Esta spec é **habilitadora**: a agenda administrativa (0014), o agendamento no app (0015), a agenda do barbeiro (0018) e as notificações (0020) consomem o mesmo fluxo. Sem ela cada tela inventaria o seu mecanismo.

Pendências de `API.md` §5: biblioteca de SSE no React Native, autenticação do fluxo e comportamento com mais de uma instância (hoje a hospedagem é A DEFINIR). Decidido (2026-12-22): uma instância da API.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador, barbeiro e cliente |
| Decisão ou ação que muda | As telas de agenda se atualizam sozinhas quando alguém agenda ou cancela |
| Resultado esperado | Quem está com a agenda ou a lista de horários aberta vê a mudança sem recarregar |
| Métrica de sucesso | Um agendamento criado numa sessão aparece em outra em até alguns segundos, medido em teste |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Existe um endpoint de fluxo SSE (`GET /v1/eventos`) que exige sessão válida e a barbearia no cabeçalho `X-Barbearia` | Must | Given sem sessão, When conecta, Then recebe 401; Given vínculo inativo, Then 403 |
| R2 | Criação, alteração, cancelamento e mudança de status de agendamento geram evento no fluxo da barbearia | Must | Given uma conexão aberta, When outro usuário cria um agendamento, Then a conexão recebe o evento em poucos segundos |
| R3 | Mudança que afeta a disponibilidade de um profissional em uma data gera evento de disponibilidade com profissional e data | Must | Given a lista de horários aberta, When um horário é ocupado, Then o evento chega com o profissional e a data |
| R4 | Cada conexão recebe só o que o papel permite: administrador, tudo da barbearia; barbeiro, os seus agendamentos e a disponibilidade; cliente, apenas a disponibilidade e os seus agendamentos; eventos endereçados a uma conta (como "notificação criada", acrescentado pela 0020) chegam só ao destinatário, nunca ao administrador por isso | Must | Given um barbeiro, When ocorre um agendamento de outro profissional, Then não recebe os dados dele; recebe, no máximo, o aviso de disponibilidade; Given um evento endereçado à conta X, When o administrador está conectado, Then não o recebe |
| R5 | Os eventos não carregam dados pessoais: apenas identificadores, tipo e instante | Must | Given um evento, When inspeciona o conteúdo, Then não há nome, e-mail, telefone ou CPF |
| R6 | O servidor envia batimentos periódicos e o cliente reconecta automaticamente com retomada pelo último evento recebido (quando possível) | Should | Given uma queda de rede, When volta, Then o cliente reconecta e a tela reconsulta o estado |
| R7 | Quando o token de acesso expira, a conexão é encerrada de forma identificável e o cliente renova a sessão e reconecta | Must | Given token expirado, When passa o prazo, Then a conexão encerra com motivo e o cliente reabre com token novo |
| R8 | Dados isolados por barbearia: uma conexão nunca recebe evento de outra barbearia | Must | Given conexões em A e B, When ocorre evento em A, Then B não recebe |
| R9 | Um cliente reutilizável de SSE existe em `packages/` e é usado na web e no app (biblioteca de SSE do React Native decidida no plano) | Must | Given web e app, When consomem, Then usam o mesmo cliente com a mesma tipagem dos eventos |
| R10 | O número de conexões por conta é limitado e conexões ociosas são encerradas | Should | Given conexões acima do limite, When abre outra, Then ocorre a política definida no plano (encerrar a mais antiga ou recusar a nova com 429) e o teste verifica essa política |

## 5. Fluxos e estados

- **Caminho feliz:** a tela abre a conexão → recebe evento → atualiza a lista ou reconsulta a disponibilidade.
- **Vazio:** sem eventos, só batimentos.
- **Carregando:** a tela mostra o estado "conectando" na abertura.
- **Erro:** 401 e 403 na abertura; queda de rede; expiração do token; mostram "atualização ao vivo indisponível" e a tela continua funcionando com recarga manual.
- **Sucesso parcial:** perda de eventos durante a queda é compensada por reconsulta ao reconectar.
- **Cancelamento/retry:** a tela fecha a conexão ao sair; reconexão com espera crescente.

## 6. Acceptance Criteria

- [ ] Given duas sessões da mesma barbearia, When uma cria um agendamento, Then a outra recebe o evento.
- [ ] Given uma conexão da barbearia B, When ocorre evento na A, Then não recebe nada.
- [ ] Given um cliente, When ocorre agendamento de outro cliente, Then não recebe seus dados.
- [ ] Given um evento, When inspeciona o corpo, Then só há identificadores.
- [ ] Given token expirado, When a conexão encerra, Then o cliente renova e reconecta.
- [ ] Given o E2E de API (Playwright), When roda, Then cobre abertura, evento após criação e isolamento entre barbearias.

## 7. O que fazer

1. Definir o contrato dos eventos (tipos e payload só com identificadores) e registrá-lo em `API.md` e no OpenAPI; o catálogo é extensível por tipo (a 0020 acrescenta "notificação criada", com identificador e conta destinatária, sem texto).
2. Implementar o publicador que escuta os eventos de domínio da 0011 (e os que as 0014, 0017 e 0019 publicam no mesmo formato) e o endpoint SSE com filtro por papel e barbearia.
3. Implementar batimento, expiração e limite de conexões.
4. Criar o cliente reutilizável em `packages/` e o uso mínimo na web e no app (teste de componente).
5. Escrever testes de integração e E2E; registrar a decisão da biblioteca de SSE do React Native e a premissa de uma instância em ADR.

## 8. O que não fazer

- Não enviar dados pessoais nos eventos.
- Não tratar o evento como fonte de verdade: a tela reconsulta a API.
- Não adicionar barramento externo (Redis) sem decisão.
- Não criar notificação persistida aqui (0020).

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0011 (eventos de agendamento) | Executar depois da 0011 |
| Risco | SSE com autenticação em React Native exige biblioteca fora do padrão (EventSource não é nativo) | Decidir no plano com ADR; validar cedo no app da 0010 |
| Risco | Mais de uma instância da API perde eventos | Premissa de uma instância; revisar ao definir a hospedagem |
| Risco | Vazamento de dados entre papéis ou barbearias | Filtro único e teste de isolamento por papel |

## 10. Resultado

- **Comando/verificação:** testes de integração e E2E de API com Playwright.
- **Evidência esperada:** testes verdes, incluindo isolamento por barbearia e por papel.
- **Comportamento observável:** uma sessão recebe o evento quando outra cria ou cancela um agendamento.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Biblioteca de SSE no React Native e forma de autenticar o fluxo (na web, o `EventSource` nativo não envia cabeçalhos como `Authorization` e `X-Barbearia`; o cliente de R9 precisa de alternativa, por exemplo SSE sobre `fetch`) | app mobile e web | Não (decidida no plano, com ADR) | Bruno Lucildo |
| Pergunta (default sugerido: sim, de forma aditiva): mudanças de jornada, folga, férias, ausência e bloqueio da 0008 também geram "disponibilidade alterada" (hoje a 0008 não publica evento; quem o publicaria seria a 0013 estendendo o módulo `profissionais`) | R3 e telas abertas na 0014, 0015 e 0018 | Não | Bruno Lucildo |
| Decidido (2026-12-22): uma instância da API; com mais de uma, usar LISTEN/NOTIFY do PostgreSQL (ADR 0012) | escala | — | Bruno Lucildo |
| Decidido (2026-12-22): eventos só com identificadores; os dados vêm da reconsulta | privacidade | — | Bruno Lucildo |
| Limite de conexões por conta, período do batimento e política ao exceder o limite (encerrar a mais antiga ou 429) | operação | Não (definidos no plano) | Bruno Lucildo |
| Decidido (2026-12-22): o SSE sai da memória após o commit; a garantia de entrega por tabela de eventos vale para notificações e comissão, não para o SSE | confiabilidade do aviso ao vivo | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 2 |
| 2026-12-22 | Decisões do quiz de 2026-12-22 aplicadas (premissas aceitas e garantia de entrega dos eventos) | Quiz da Fase 2 |
| 2026-12-22 | Últimas premissas decididas no quiz | Quiz da Fase 2 |
| 2026-12-22 | R4: eventos endereçados a uma conta só chegam ao destinatário (necessário para a "notificação criada" da 0020; **antes** o administrador receberia "tudo da barbearia"); R10: critério testável (política definida no plano); catálogo de eventos extensível (§7); perguntas novas: autenticação do fluxo também na web e eventos da 0008 | Auditoria do `refine-spec`: contrato sem tipo para a 0020, critério com "ou", fonte dos eventos de disponibilidade indefinida |
