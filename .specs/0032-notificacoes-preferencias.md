# 0032 — Preferências de notificação

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** notificacoes-preferencias
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0010 (Fase 1) e 0020; `.docs/BUSINESS.md` §4, `COMPLIANCE.md`

## 1. Escopo

### Dentro do escopo

- **Preferências de notificação** por conta e barbearia, organizadas por **categoria**: agendamentos, lembretes, plano e cobrança, comunicados.
- Tela "Preferências de notificação" no app, para cliente e para barbeiro, mostrando só as categorias do papel (nome diferente do da lista de notificações da 0020, para não confundir).
- API de consulta e alteração, usada pelo envio de push (0033) por contrato público do módulo `notificacoes` (ADR 0003).
- Valores padrão para contas novas e existentes.

### Fora do escopo

- Registro de dispositivo e envio de push → 0033.
- Lista de notificações dentro do app e seus tipos → 0020 e 0025 (a lista não é controlada por preferência).
- Preferências de e-mail → backlog (não há e-mail de notificação).
- Tela de perfil do cliente que aponta para esta tela → 0034.
- Comunicados em si → 0036.
- Preferências e notificações do administrador → não há notificações dirigidas a ele (backlog; ver 0037).

## 2. Contexto

O contexto pede "gerenciamento de notificações" no perfil do cliente. Esta spec o entrega para **cliente e barbeiro**, como **ligar e desligar o push por categoria**. A **lista dentro do app não é afetada**: toda notificação continua aparecendo nela, porque é o registro do que aconteceu.

Categorias e tipos que elas cobrem hoje:

- **Agendamentos:** confirmação, alteração, cancelamento, decisão de reagendamento (cliente); novo agendamento, cancelamento, reagendamento e alteração na agenda (barbeiro).
- **Lembretes:** lembrete de 24 horas do atendimento.
- **Plano e cobrança:** vencimento próximo, pagamento pendente, cobrança vencida, suspensão, pagamento confirmado.
- **Comunicados:** avisos da barbearia (0036).

Decisões compartilhadas: dados pessoais fora de logs; RLS; estados vazio, carregando e erro; acessibilidade AA.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente e barbeiro |
| Decisão ou ação que muda | Cada pessoa escolhe o que quer receber por push |
| Resultado esperado | Push respeita a escolha, sem perder o registro na lista do app |
| Métrica de sucesso | Categoria desligada não gera push, mas a notificação aparece na lista |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Cada conta tem, por barbearia, uma preferência de push por categoria (ligada ou desligada), com padrão ligada | Must | Given conta nova, When consulta, Then todas as categorias do papel estão ligadas |
| R2 | As categorias exibidas dependem do papel, conforme os tipos de aviso da 0020 e da 0025: o cliente vê Agendamentos, Lembretes, Plano e cobrança e Comunicados; o barbeiro vê só Agendamentos e Comunicados (não recebe lembrete nem aviso de plano) | Must | Given um barbeiro, When abre a tela, Then vê só "Agendamentos" e "Comunicados" e não vê "Plano e cobrança" nem "Lembretes" |
| R3 | O usuário liga e desliga cada categoria, e a alteração vale imediatamente para os próximos envios | Must | Given "Lembretes" desligada, When a API de consulta é chamada em seguida, Then devolve "desligada"; o efeito no envio (sem push no horário do lembrete) é verificado na 0033, R3 |
| R4 | Desligar uma categoria não remove nem esconde as notificações dela na lista dentro do app | Must | Given "Agendamentos" desligada, When um agendamento é cancelado, Then a notificação aparece na lista |
| R5 | A API de preferências é consultável pelo módulo de envio de push e só altera a preferência do próprio usuário | Must | Given outro usuário, When tenta alterar a preferência alheia, Then recebe 403 |
| R6 | A preferência é por conta e barbearia: trocar de barbearia mostra as preferências daquela barbearia | Must | Given dois vínculos, When troca de barbearia, Then vê as preferências correspondentes |
| R7 | Contas existentes antes desta spec recebem o padrão sem ação do usuário | Must | Given conta antiga, When consulta, Then as categorias aparecem ligadas |
| R8 | Tela com estados carregando e erro, rótulos de acessibilidade e explicação curta de cada categoria; informa quando o sistema operacional bloqueou as notificações do app | Should | Given permissão negada no aparelho, When abre a tela, Then vê o aviso com o caminho para ativar |
| R9 | Dados isolados por barbearia com RLS; nenhum dado pessoal em log | Must | Given duas barbearias, When cada uma consulta, Then só vê as próprias |

## 5. Fluxos e estados

- **Caminho feliz:** abrir "Preferências de notificação" → desligar uma categoria → o push dessa categoria deixa de chegar.
- **Vazio:** não se aplica (sempre há categorias do papel).
- **Carregando:** esqueleto da lista; interruptor bloqueado durante o envio.
- **Erro:** falha ao salvar (reverte o interruptor e mostra mensagem), sem rede.
- **Sucesso parcial:** cada interruptor é independente.
- **Cancelamento/retry:** repetir a mesma alteração é idempotente.

## 6. Acceptance Criteria

- [ ] Given uma conta nova, When consulta as preferências, Then todas as categorias do papel estão ligadas.
- [ ] Given a categoria "Lembretes" desligada, When a API de envio consulta, Then recebe "desligada".
- [ ] Given uma categoria desligada, When a notificação é gerada, Then ela aparece na lista do app.
- [ ] Given dois usuários, When um altera a preferência, Then a do outro não muda.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile é executado.
- [ ] Given o teste de integração da API, When roda, Then cobre papéis, isolamento e padrão.

## 7. O que fazer

1. Modelar `preferencia_notificacao` (conta, barbearia, categoria, ligada), com `tenant_id`, RLS e migration com padrão retroativo.
2. Implementar o domínio, a API (`/v1/preferencias-notificacao`) e atualizar `API.md`.
3. Criar a tela "Preferências de notificação" no app (cliente e barbeiro).
4. Escrever testes de integração (papéis, RLS, padrão) e de componente.

## 8. O que não fazer

- Não enviar push nem registrar dispositivo (0033).
- Não permitir desligar a lista dentro do app.
- Não criar preferências por tipo individual (decidido: por categoria).
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0010 (app) e 0020 (tipos de notificação) | Executar depois delas e da Fase 3 |
| Risco | Novo tipo de notificação sem categoria | Mapa fixo de tipo para categoria, com teste que falha se um tipo ficar sem categoria |
| Risco | Spec pequena | Mantida: é pré-requisito do push e tem papel e tela próprios |

## 10. Resultado

- **Comando/verificação:** testes de integração, de componente e checklist manual do mobile (`QA.md` §5).
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** cada pessoa liga e desliga o push por categoria no app.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o push respeita as preferências do usuário por tipo de aviso existente | regra | — | Bruno Lucildo |
| Premissa: quatro categorias (agendamentos, lembretes, plano e cobrança, comunicados), por categoria e não por tipo | granularidade | Não | Bruno Lucildo |
| Premissa: padrão ligado em todas as categorias | experiência | Não | Bruno Lucildo |
| Premissa: a lista dentro do app não é controlada por preferência | regra | Não | Bruno Lucildo |
| Ponto de entrada da tela para o barbeiro (o perfil da 0034 é só do cliente e o perfil do barbeiro não foi pedido). Sugestão: item "Preferências de notificação" acessível pela tela de notificações da 0020; a confirmar | navegação do barbeiro | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R2 com a matriz papel × categoria (barbeiro sem Lembretes e sem Plano e cobrança, conforme 0020 e 0025); critério do R3 separado entre a consulta (0032) e o efeito no envio (0033); consulta pelo envio por contrato público; tela renomeada "Preferências de notificação" (evita confusão com a lista da 0020); administrador fora do escopo; pergunta aberta sobre o ponto de entrada do barbeiro | Critério do R3 só verificável após a 0033; ambiguidade de categorias por papel; vocabulário; lacuna de navegação |
