# Plano — Perfil do cliente no app

- **Status:** rascunho
- **Slug:** app-perfil-cliente
- **Spec:** `.specs/0034-app-perfil-cliente.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência
- **Branch sugerida:** feat/0034-app-perfil-cliente
- **Depende de (planos):** `.plans/0009-clientes-cadastro-plan.md`, `.plans/0016-app-meus-agendamentos-plan.md`, `.plans/0032-notificacoes-preferencias-plan.md` (e `.plans/0011-agendamentos-nucleo-plan.md`, `.plans/0010-app-esqueleto-login-plan.md`)
- **Bloqueios herdados da spec:** nenhum. (Mapa: a 0035 depende desta; o atalho "Privacidade e dados" fica oculto até lá.)

## Contexto
O cliente não tem tela para ver ou corrigir os próprios dados nem para consultar o que já foi atendido. A conta global guarda nome/e-mail/senha; o cadastro de cliente por barbearia guarda telefone, CPF e nascimento (0009). "Meus agendamentos" (0016) já cobre próximos e passados; aqui entra o histórico só de **Concluídos**. Nada implementado.

## Objetivo
O cliente vê nome, e-mail, telefone, CPF mascarado e nascimento, edita nome e telefone (refletidos para o administrador), consulta o histórico de atendimentos concluídos paginado e tem atalhos para preferências, troca de barbearia e sair.

## Não-objetivos
Edição de e-mail, CPF e nascimento; troca de senha/e-mail; exclusão e exportação (0035); preferências em si (0032); foto de perfil; histórico de pagamentos/plano (0031); perfil do barbeiro; duplicar "próximos agendamentos" (0016).

## Usuários e permissões
Somente o próprio cliente autenticado, na barbearia selecionada. Endpoints do titular **não** ampliam o acesso ao cadastro administrativo da 0009 (R8 dela). Identificador alheio → 403/404. RLS por `tenant_id`. CPF sempre mascarado (mesma máscara da 0009).

## Fluxos e estados
- Feliz: abrir perfil → editar telefone → salvar → ver histórico.
- Vazio: sem concluídos → estado vazio com ação "Agendar". Carregando: esqueleto; salvar bloqueado no envio.
- Erro: telefone inválido (422), conta sem cadastro de cliente na barbearia (mensagem orientando), sem rede.
- Cancelamento: sair da edição descarta mudanças com aviso se houver alterações.
- Retry: salvar o mesmo valor é idempotente (última gravação vence).

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O perfil mostra nome, e-mail, telefone, CPF mascarado (mesma máscara da 0009) e data de nascimento (se cadastrados) da barbearia selecionada | Must | Given um cliente com CPF, When abre o perfil, Then vê o CPF mascarado |
| R2 | O cliente edita o próprio nome e telefone, com as mesmas regras de validação do cadastro de clientes (0009); a alteração aparece para o administrador | Must | Given telefone válido, When salva, Then o administrador vê o novo valor; Given inválido, Then recebe 422 |
| R3 | O cliente não edita e-mail, CPF nem data de nascimento nesta tela; a tela diz a quem pedir a correção | Must | Given o perfil, When tenta editar CPF, Then o campo é somente leitura com a orientação |
| R4 | O histórico de atendimentos lista os atendimentos Concluídos do cliente na barbearia, do mais recente ao mais antigo, com paginação | Must | Given 25 concluídos, When rola, Then carrega por páginas |
| R5 | Cada item do histórico mostra data, serviços, profissional e valor do momento da criação | Must | Given um item, When abre, Then os valores são os guardados no agendamento |
| R6 | O perfil oferece atalhos para "Preferências de notificação" (0032) e "Privacidade e dados" (0035, ver §11), além de trocar de barbearia e sair | Must | Given o perfil, When toca em "Preferências de notificação", Then abre a tela da 0032; Given o perfil, When toca em "Sair", Then os tokens são removidos e o app volta ao login |
| R7 | O cliente só vê e edita os próprios dados; dados isolados por barbearia com RLS | Must | Given outro cliente, When chama a API de perfil com identificador alheio, Then recebe 403 ou 404 |
| R8 | Alterações de dados pessoais geram registro de auditoria sem os valores alterados em log | Should | Given uma edição, When consulta a auditoria, Then há o registro sem os valores |
| R9 | Estados vazio, carregando e erro; tema claro e escuro; acessibilidade AA | Should | Given nenhum atendimento, When abre o histórico, Then vê o estado vazio com a ação "Agendar" |
| R10 | Nenhum dado pessoal em log do app | Must | Given o fluxo, When inspeciona os logs, Then não há dados pessoais |

## Contratos de dados
- Sem tabela nova prevista. `GET/PATCH /v1/perfil` (nome, telefone; leitura de e-mail, CPF mascarado, nascimento) e `GET /v1/perfil/atendimentos` (paginação por página/tamanho, padrão 20, máx. 100). Fonte de verdade: cadastro de cliente (0009, `clientes`) e conta (`identidade-acesso`); atendimentos vêm de `agendamentos` por contrato público, com valores e profissional do **momento da criação** (snapshot do agendamento).
- PII: nome, e-mail, telefone, CPF, nascimento — nunca em log; auditoria registra a edição **sem os valores**. Retenção: segue o cadastro; anonimização pela 0035.
- Consistência: nome da conta global e do cadastro de cliente atualizados **na mesma transação** (premissa da spec); falha desfaz ambos.

## Integrações
Nenhuma externa. Interna: contratos públicos de `identidade-acesso` (nome da conta) e `agendamentos` (histórico) consumidos pelo caso de uso do perfil em `clientes/application`. Sem timeout/retry próprios.

## Decisões e premissas
- Premissa (spec): edição só de nome e telefone; histórico só Concluídos; nome da conta e do cadastro atualizados juntos; última gravação vence, sem bloqueio otimista.
- Premissa deste plano: validação de nome/telefone **reutiliza o mesmo validador** da 0009 (importado pelo contrato público de `clientes`, não duplicado). Impacto: R2.
- Premissa (sugestão da spec §11): o atalho "Privacidade e dados" fica **oculto** até a 0035 ativá-lo; atalho de preferências leva à tela da 0032. Impacto: R6; reversível.
- Premissa (spec §11, não confirmada): ponto de entrada das preferências para o barbeiro é definido na 0032, não aqui.
- ADRs a escrever: nenhum.
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Caso de uso `ObterPerfil` em `clientes/application`, com máscara de CPF da 0009 e contrato da conta.
2. Caso de uso `AtualizarPerfil` transacional (conta + cadastro), com auditoria sem valores.
3. Caso de uso `ListarHistoricoAtendimentos` com contrato público de `agendamentos` (só Concluídos do próprio cliente, mais recente primeiro).
4. Controller `/v1/perfil` e `/v1/perfil/atendimentos`; atualizar `API.md`.
5. Telas do app: perfil, edição, histórico, atalhos (preferências, trocar barbearia, sair com remoção de tokens).
6. Checklist manual mobile.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: `GET /v1/perfil` e tela de leitura (CPF mascarado, campos somente leitura com orientação) | R1, R3, R7 | Integração: dados da barbearia selecionada, CPF mascarado, id alheio → 403/404, dois tenants isolados; E2E API (Playwright). Componente: tela de leitura e campos bloqueados com a orientação | pendente |
| 2 | Editar nome e telefone com auditoria | R2, R8, R10 | Integração: telefone válido salva e o administrador (0009) vê o novo valor; inválido → 422; nome da conta e do cadastro mudam juntos (falha desfaz ambos); auditoria sem valores; logs sem PII. Componente: aviso ao descartar alterações | pendente |
| 3 | Histórico de atendimentos concluídos (API) | R4, R5, R7 | Integração: 25 concluídos paginam; só Concluídos do próprio cliente; ordem do mais recente; valores do snapshot do agendamento; troca de barbearia muda o resultado | pendente |
| 4 | Tela de histórico no app e estados | R4, R5, R9 | Componente: rolagem carrega por páginas, item mostra data/serviços/profissional/valor, vazio com "Agendar", erro com retry, tema claro/escuro | pendente |
| 5 | Atalhos, trocar barbearia e sair | R6 | Componente: "Preferências de notificação" abre a 0032; "Sair" remove tokens e volta ao login; "Privacidade e dados" oculto (ativado pela 0035). Manual: troca de barbearia com dois vínculos | pendente |
| 6 | Acabamento: acessibilidade, logs e checklist manual | R9, R10 | Componente: rótulos AA; verificação de logs do app sem PII; checklist mobile `QA.md` §5 em Android e iOS, com evidência sem dados pessoais | pendente |

## Arquivos previstos
- `apps/api/src/modules/clientes/{application,presentation}/perfil/*` — casos de uso e `perfil.controller.ts`.
- `apps/api/src/modules/identidade-acesso/**` e `.../agendamentos/**` — somente contratos públicos novos de leitura/atualização, se faltarem.
- `apps/mobile/**` — telas de perfil, edição, histórico; testes de componente.
- `.docs/API.md`.

## Testes
- Unitário: máscara e validação reaproveitadas (cobertas na 0009); regras de edição.
- Integração (PostgreSQL real): RLS, permissões, atomicidade conta + cadastro, paginação.
- E2E: Playwright de API; app só componente (0041 decide a ferramenta nativa).
- Manual: checklist mobile `QA.md` §5.

## Riscos e rollback
- Risco: edição simultânea com o administrador. Mitigação: última gravação vence com auditoria.
- Risco: conta sem cadastro de cliente na barbearia. Mitigação: mensagem orientando.
- Como reverter: sem migration; revert do PR remove rotas e telas.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001); componente verde.
- [ ] RLS e permissões provadas; nenhum dado pessoal em log.
- [ ] Checklist manual executado em Android e iOS (ou limitação registrada).
- [ ] `API.md` atualizado; plano com evidências.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| O que o atalho "Privacidade e dados" faz antes da 0035 (adotado: oculto) | navegação | Não | Bruno Lucildo |
