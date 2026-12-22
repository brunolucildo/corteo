# Plano — Agendamento pelo cliente no app

- **Status:** rascunho
- **Slug:** app-agendar-cliente
- **Spec:** `.specs/0015-app-agendar-cliente.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0015-app-agendar-cliente
- **Depende de (planos):** 0010-app-esqueleto-login-plan, 0012-agendamentos-disponibilidade-plan, 0013-agendamentos-tempo-real-plan (e 0011 por transitividade; 0006/0007 para serviços e profissionais)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: gates A DEFINIR (0001); validação do Advisor pendente.

## Contexto
O app tem login e escolha de barbearia (0010), e a API já oferece horários (0012) e criação com idempotência (0011). Falta o primeiro fluxo de negócio do cliente: escolher serviços, profissional, data e horário, ver o resumo e confirmar. A validação final é do servidor; a tela trata o conflito com clareza.

## Objetivo
Um cliente vinculado agenda no app em poucos passos, só com horários livres vindos da API, e o agendamento aparece na agenda administrativa.

## Não-objetivos
Cálculo de horários, escolha automática de profissional e conflito (0012, 0011); lista, detalhe e cancelamento (0016); reagendamento (0017); pagamento e uso de plano (Fase 3); notificações (0020); início com apresentação da barbearia; E2E nativo.

## Usuários e permissões
Só contas com vínculo de **cliente ativo** na barbearia selecionada agendam; cliente desativado vê mensagem e nada é criado. Sem limite de agendamentos futuros dentro dos 7 dias. Cliente vê dos profissionais apenas o nome de exibição.

## Fluxos e estados
- **Caminho feliz:** serviços → profissional → data e horário → resumo → confirmar → tela de sucesso.
- **Vazio:** sem serviços ativos, sem profissionais para a combinação ou sem horários no dia → mensagem com ação (voltar/mudar de dia).
- **Carregando:** indicadores por passo; confirmar bloqueado durante o envio.
- **Erro:** conflito 409, cliente desativado, barbearia inativa, serviço desativado no meio do fluxo, sem rede com tentar de novo.
- **Sucesso parcial:** não se aplica (criação atômica).
- **Cancelamento/retry:** voltar mantém as escolhas; repetir a confirmação após falha de rede não duplica (chave de idempotência por tentativa).

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | O cliente vê os serviços ativos da barbearia (por categoria) e seleciona um ou mais | Must | Given serviços ativos, When abre o fluxo, Then lista por categoria; Given nenhum selecionado, Then não avança |
| R2 | O cliente escolhe um profissional entre os que executam todos os serviços ou "qualquer profissional" | Must | Given dois serviços, When abre as opções, Then vê só profissionais que executam os dois, mais "qualquer" |
| R3 | O cliente escolhe a data dentro de 7 dias e vê os horários disponíveis vindos da API, exibidos no fuso da barbearia (a API só oferece horários com pelo menos 1 hora de antecedência) | Must | Given uma data além de 7 dias, When tenta escolher, Then não é selecionável; Given um dia válido, Then vê os horários da API; Given o aparelho em outro fuso, Then os horários seguem o fuso da barbearia |
| R4 | O resumo mostra serviços, profissional (ou "qualquer"), data, horário, duração total e preço total | Must | Given a escolha completa, When abre o resumo, Then os valores coincidem com a soma dos serviços |
| R5 | Ao confirmar, o app cria o agendamento e mostra o profissional atribuído, o horário e o status Agendado | Must | Given "qualquer", When confirma, Then a tela de sucesso mostra o profissional atribuído |
| R6 | Se o horário ficou indisponível, o app mostra mensagem clara e recarrega os horários mantendo as escolhas | Must | Given conflito 409, When confirma, Then vê "esse horário acabou de ser ocupado" e a lista atualizada |
| R7 | A lista de horários se atualiza ao vivo pelo fluxo da 0013 e reconsulta ao reconectar | Should | Given a tela aberta, When outro cliente ocupa um horário, Then ele some da lista |
| R8 | O cliente pode informar observações opcionais com limite de tamanho | Should | Given observações acima do limite, When confirma, Then é recusado com mensagem |
| R9 | Somente contas com vínculo de cliente ativo agendam; cliente desativado vê mensagem adequada | Must | Given um cliente desativado, When tenta agendar, Then recebe a mensagem e nada é criado |
| R10 | Estados vazio, carregando e erro em cada passo; tema claro e escuro; rótulos de acessibilidade | Should | Given um dia sem horários, When seleciona, Then vê o estado vazio e a sugestão do próximo dia com horários (indicação devolvida pela API, 0012), quando houver |
| R11 | Nenhum dado pessoal nem identificador de pagamento aparece em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados pessoais |

## Contratos de dados
Sem tabela nova nem banco local. Consome pelo cliente gerado: serviços ativos por categoria (0006), profissionais ativos que executam os serviços (0007; filtro por vários serviços a confirmar), `GET /v1/agendamentos/horarios-disponiveis` (0012) e `POST /v1/agendamentos` com `Idempotency-Key` (0011 R13; nome definido no plano da 0011). Estado local do fluxo em memória (escolhas e chave de idempotência da tentativa). Observações ≤ 300 caracteres. **PII:** observações são texto livre pessoal: não logar; nada é persistido no aparelho.

## Integrações
API própria e SSE da 0013 (cliente de `packages/`). Chave de idempotência gerada ao entrar no passo de confirmação e reutilizada nos retries da mesma tentativa; nova chave se as escolhas mudarem. Falha: rede → "Tentar novamente"; 409 → R6; perda do SSE → recarga manual e reconsulta ao reconectar.

## Decisões e premissas
- Decisão (spec): observações do cliente até 300 caracteres; sem limite de agendamentos futuros; o app não processa pagamento de serviço avulso; o fuso exibido é o da barbearia.
- Premissa (spec): a lista de profissionais usa a consulta da 0007 com filtro por vários serviços e mostra só o nome de exibição; se a 0007 não filtrar por vários serviços, interseção feita pelo contrato da 0007 (ajuste pendente do mapa).
- Premissa (reversível): sem foto do profissional (upload no backlog da Fase 1).
- Premissa (reversível): seletor de datas próprio de 8 dias (hoje a hoje+7), sem biblioteca de calendário; impacto: dependência nova se mudar.
- Dúvida em aberto: navegação do cliente (abas) herdada da 0010; definir o grupo de rotas do cliente no ADR do mobile.

## Abordagem
1. Criar o grupo de rotas do cliente e o estado do fluxo (reducer com escolhas, chave de idempotência).
2. Implementar o passo 1 (serviços por categoria) e passo 2 (profissionais ou qualquer) com os hooks do cliente gerado.
3. Implementar o passo 3 (data limitada a 7 dias e lista de horários no fuso da barbearia, estado vazio com próximo dia).
4. Implementar resumo, confirmação com `Idempotency-Key`, tela de sucesso e tratamento de 409 e de cliente desativado.
5. Integrar o SSE da 0013 (remover horário ocupado, reconsultar ao reconectar).
6. Acessibilidade, tema, observações com limite e teste de ausência de PII em log; checklist manual.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: um serviço → "qualquer profissional" → primeiro horário do dia → confirmar → sucesso mostrando o profissional atribuído | R1, R5, R9 | Componente: fluxo feliz com API simulada (cliente gerado mockado); cliente desativado vê a mensagem e nada é criado; validação manual contra a API local (Android) | pendente |
| 2 | Vários serviços e escolha de profissional | R1, R2 | Componente: nenhum selecionado não avança; dois serviços mostram só profissionais que executam os dois + "qualquer"; estados vazios | pendente |
| 3 | Data (≤ 7 dias), horários no fuso da barbearia e estado vazio com próximo dia | R3, R10 | Componente: dia além de 7 não selecionável; fuso do aparelho diferente exibe fuso da barbearia; dia sem horários mostra a sugestão da API | pendente |
| 4 | Resumo e observações | R4, R8 | Componente: soma de duração e preço coincide; observações > 300 recusadas com mensagem | pendente |
| 5 | Conflito, idempotência e retry de rede | R6, R5 | Componente: 409 mostra "esse horário acabou de ser ocupado", recarrega e mantém escolhas; repetir a confirmação reutiliza a chave (uma só criação); botão bloqueado no envio | pendente |
| 6 | Ao vivo | R7 | Componente: evento do SSE remove horário da lista; reconexão reconsulta | pendente |
| 7 | Tema, acessibilidade, logs e fechamento | R10, R11 | Componente: rótulos e tema escuro; log sem PII; checklist manual de `QA.md` §5 em Android e iOS (quando possível); conferência de ponta a ponta: o agendamento aparece na agenda administrativa (0014) | pendente |

## Arquivos previstos
- `apps/mobile/app/(cliente)/agendar/` — telas dos passos (estrutura final conforme o ADR do mobile da 0010)
- `apps/mobile/src/agendamento/` — estado do fluxo, hooks, componentes de horário e resumo
- `apps/mobile/src/**/__tests__/` — testes de componente
- `packages/<cliente-api>` — apenas regenerado, se a API mudar
- `.docs/QA.md` — evidência manual (modelo §7); sem mudança de comandos

## Testes
- Unitário: reducer do fluxo e geração/reuso da chave de idempotência.
- Integração: leve — fluxo contra a API local em ambiente de desenvolvimento (manual/roteiro), sem E2E nativo.
- E2E: nenhum no app (exceção registrada; só componente). A conferência do agendamento na web usa o E2E Playwright da 0014.
- Manual: checklist mobile de `QA.md` §5 (Android e iOS, telas pequenas e grandes, temas, estados).

## Riscos e rollback
- Risco: envio duplicado por rede instável → chave de idempotência e botão bloqueado.
- Risco: lista desatualizada → SSE e validação final do servidor (409 tratado).
- Risco: iOS indisponível → registrar a limitação e testar Android/simulador.
- Rollback: reverter o PR; é só código do app (a API não muda aqui).

## Critério de pronto
- [ ] R1–R11 e os 5 critérios da §6 verificados.
- [ ] Suíte de componente passando; gates de `QA.md` §3 passando (comandos A DEFINIR na 0001).
- [ ] Checklist manual do mobile executado e evidência registrada (sem dados pessoais).
- [ ] Nenhum PII em log do app.
- [ ] Docs: `DESIGN.md` se criar padrão novo; sem ADR novo salvo decisão de navegação/biblioteca.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) pendente | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` "A DEFINIR" até a 0001 | gates | Sim (até a 0001) | Bruno Lucildo |
| Nome do cabeçalho de idempotência (definido no plano da 0011/`API.md`) | contrato | Não | Bruno Lucildo |
| Filtro por vários serviços na consulta de profissionais da 0007 | R2 | Não | Bruno Lucildo |
| Foto do profissional na escolha | design | Não (sem foto por ora) | Bruno Lucildo |
