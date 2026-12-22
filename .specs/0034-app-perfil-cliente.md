# 0034 — Perfil do cliente no app

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-perfil-cliente
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0009 (Fase 1), 0016 e 0032; `.docs/BUSINESS.md` §4.1, `COMPLIANCE.md`

## 1. Escopo

### Dentro do escopo

- Tela **Perfil** do cliente no app:
  - dados pessoais e informações de contato;
  - edição do nome e do telefone;
  - **histórico de atendimentos** concluídos;
  - atalho para as **preferências de notificação** (0032) e para a **privacidade** (0035).
- Troca de barbearia e sair da conta, reunidos no perfil.

### Fora do escopo

- Edição de CPF e data de nascimento pelo próprio cliente → o administrador mantém (0009).
- Troca de e-mail e de senha dentro da conta → backlog.
- Preferências de notificação (tela e regras) → 0032.
- Pedido de exclusão e exportação de dados → 0035.
- Foto de perfil → backlog (depende de arquivos).
- Histórico de pagamentos e do plano → 0031.
- Perfil do barbeiro → não pedido.

## 2. Contexto

O contexto pede, para o cliente, "dados pessoais, informações de contato, histórico de atendimentos, preferências e gerenciamento de notificações". O **histórico de agendamentos** (próximos e passados) já existe em "Meus agendamentos" (0016); aqui o **histórico de atendimentos** mostra só o que **foi realizado** (Concluído), por barbearia.

A conta global guarda nome, e-mail e senha; o cadastro de **cliente** por barbearia guarda telefone, CPF e data de nascimento (0009). O app **mostra** CPF mascarado e a data de nascimento sem permitir edição por ora, porque o administrador é a fonte desses dados.

Decisões compartilhadas: dados pessoais nunca em log; CPF mascarado; RLS; estados vazio, carregando e erro; acessibilidade AA.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente |
| Decisão ou ação que muda | O cliente vê e corrige os seus dados e consulta o que já fez na barbearia |
| Resultado esperado | Perfil confiável, com dados editáveis mínimos e acesso a privacidade e notificações |
| Métrica de sucesso | O cliente altera o telefone e o administrador vê o novo valor na web |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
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

## 5. Fluxos e estados

- **Caminho feliz:** abrir o perfil → editar o telefone → salvar → ver o histórico.
- **Vazio:** sem atendimentos concluídos, estado vazio com atalho para agendar.
- **Carregando:** esqueleto; botão de salvar bloqueado durante o envio.
- **Erro:** telefone inválido (422), conta sem cadastro de cliente na barbearia (mensagem orientando), sem rede.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** sair da edição descarta mudanças, com aviso se houver alterações.

## 6. Acceptance Criteria

- [ ] Given um cliente, When altera o telefone, Then o administrador vê o novo número na web.
- [ ] Given o perfil, When exibe o CPF, Then ele está mascarado e não editável.
- [ ] Given atendimentos concluídos, When abre o histórico, Then lista só os Concluídos do próprio cliente.
- [ ] Given dois vínculos, When troca de barbearia, Then o perfil e o histórico mudam.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile é executado.

## 7. O que fazer

1. Criar os endpoints do perfil (`/v1/perfil`) e do histórico de atendimentos do cliente, reaproveitando as listagens da 0011 e do cliente da 0009; são endpoints do próprio titular e não ampliam o acesso ao cadastro administrativo de clientes (0009, R8); atualizar `API.md`.
2. Criar as telas de perfil, edição e histórico, e os atalhos.
3. Garantir permissões, auditoria e máscara de CPF.
4. Escrever testes de integração (permissões, RLS), de componente e executar o checklist manual.

## 8. O que não fazer

- Não permitir edição de e-mail, CPF ou data de nascimento.
- Não implementar exclusão de conta nem exportação (0035).
- Não duplicar a lista de próximos agendamentos (0016).
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0009 (cadastro do cliente), 0016 (navegação e listas do cliente) e 0032 | Executar depois delas |
| Risco | Cliente edita um dado que o administrador também edita ao mesmo tempo | Última gravação vence, com auditoria; sem bloqueio otimista por ora |
| Risco | Conta sem cadastro de cliente na barbearia | Mensagem orientando a falar com a barbearia |

## 10. Resultado

- **Comando/verificação:** testes de integração, de componente e checklist manual do mobile (`QA.md` §5).
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o cliente vê e corrige nome e telefone, e consulta seus atendimentos concluídos.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Premissa: o cliente edita só nome e telefone; e-mail, CPF e nascimento só o administrador (e-mail e senha: backlog) | escopo | Não | Bruno Lucildo |
| Premissa: o nome da conta global e o do cadastro de cliente da barbearia são atualizados juntos | consistência | Não | Bruno Lucildo |
| Premissa: o histórico de atendimentos mostra só os Concluídos | listas | Não | Bruno Lucildo |
| O destino "Privacidade e dados" é entregue pela 0035, que roda depois e depende desta. O que o atalho faz até lá? Sugestão: a 0034 deixa o item oculto e a 0035 o ativa | navegação do perfil | Não | Bruno Lucildo |
| Ponto de entrada das preferências de notificação para o barbeiro (sem perfil do barbeiro): ver 0032, §11 | navegação | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R1 e R2 com referência às regras da 0009 (máscara e validação); critério de "Sair" no R6; atalho renomeado "Preferências de notificação" (vocabulário da 0032); endpoints do titular não ampliam o acesso da 0009; perguntas abertas sobre o destino do atalho "Privacidade e dados" antes da 0035 e sobre o barbeiro | Validação indefinida; R6 sem critério para parte dos atalhos; dependência da 0035, que depende desta spec |
