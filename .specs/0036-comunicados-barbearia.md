# 0036 — Comunicados e apresentação da barbearia

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** comunicados-barbearia
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0002 (Fase 1), 0020, 0032 e 0033; `.docs/BUSINESS.md` §4

## 1. Escopo

### Dentro do escopo

- **Apresentação da barbearia**: nome, descrição, endereço, horário de funcionamento e contato, editados pelo administrador na web.
- **Comunicados**: título, texto, público (clientes, barbeiros ou todos) e período de exibição, criados e gerenciados pelo administrador na web.
- No app: **início do cliente** com a apresentação e os **destaques** (comunicados vigentes); **avisos para o barbeiro**.
- **Notificação** do novo comunicado ao público, dentro do app e por push (categoria "Comunicados").

### Fora do escopo

- Imagens e capa → backlog (dependem de arquivos e cuidados de LGPD).
- Comunicados segmentados por cliente ou por plano → não pedidos.
- Envio por e-mail ou SMS → fora do que foi pedido.
- Lista geral de notificações e push → 0020 e 0033.
- Mapa e link de rotas → não pedidos.

## 2. Contexto

O contexto pede, no início do app do cliente, "apresentação da barbearia, destaques e comunicados" e, para o barbeiro, "avisos administrativos". O responsável decidiu o formato: **texto com título, público e período de exibição**, sem imagens, e apresentação com **nome, descrição, endereço, horário e contato**.

Comunicado vigente aparece no início do app do público; ao ser **publicado**, gera notificação (lista dentro do app e push, se a preferência de "Comunicados" estiver ligada). A apresentação só aparece depois que o cliente entra e escolhe a barbearia (0010); não há página pública.

Decisões compartilhadas: dados pessoais fora de logs; RLS; auditoria dos cadastros administrativos; estados vazio, carregando e erro; acessibilidade AA.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador (publica), cliente e barbeiro (leem) |
| Decisão ou ação que muda | A barbearia se comunica com clientes e equipe pelo próprio app |
| Resultado esperado | Informações atuais no início do app e avisos que chegam a quem interessa |
| Métrica de sucesso | Um comunicado publicado aparece para o público certo e some após o período |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O administrador edita a apresentação da barbearia: nome, descrição, endereço, horário de funcionamento (texto) e contato (telefone) | Must | Given dados válidos, When salva, Then o app mostra a apresentação atualizada |
| R2 | O administrador cria, edita, publica e arquiva comunicados com título, texto, público (clientes, barbeiros ou todos), início e fim de exibição | Must | Given fim anterior ao início, When salva, Then recebe 422; Given título ou texto acima do limite da premissa da seção 11, When salva, Then recebe 422 |
| R3 | O comunicado só aparece no app dentro do período, para o público escolhido, e deixa de aparecer ao ser arquivado | Must | Given comunicado de barbeiros, When o cliente abre o início, Then não o vê |
| R4 | O início do cliente mostra a apresentação da barbearia e os comunicados vigentes (destaques) em ordem do mais recente | Must | Given dois vigentes, When abre, Then vê os dois, o mais novo primeiro |
| R5 | O barbeiro vê os comunicados vigentes para barbeiros ou todos em uma seção de avisos | Must | Given um comunicado para barbeiros, When o barbeiro abre os avisos, Then o vê |
| R6 | O sistema notifica o público (lista dentro do app e push conforme a preferência "Comunicados"), uma vez por destinatário com vínculo ativo no momento da notificação, na **data de início da exibição**, desde que o comunicado ainda esteja Publicado: se o início já chegou ao publicar, a notificação sai na publicação; se o início é futuro, um job notifica quando a data chega; arquivado antes disso, não notifica; republicar após arquivar notifica de novo | Must | Given a publicação com início agora, When processa duas vezes, Then há uma só notificação por destinatário; Given a publicação com início daqui a 3 dias, When publica, Then ninguém é notificado; When chega a data de início e o comunicado segue Publicado, Then o público é notificado uma só vez, mesmo que o job rode duas vezes; Given o comunicado arquivado antes do início, When chega a data, Then não há notificação; Given um comunicado arquivado e publicado de novo, When processa, Then o público é notificado outra vez |
| R7 | O título e o texto do comunicado são puros, com limite de tamanho (valores na seção 11), e são exibidos sem interpretar marcação (sem HTML) | Must | Given texto com HTML, When exibe, Then aparece literal |
| R8 | Somente administradores criam e alteram; qualquer vínculo ativo lê o que lhe cabe; dados isolados por barbearia com RLS; alterações geram auditoria | Must | Given um cliente, When tenta criar comunicado, Then recebe 403 |
| R9 | A web tem telas de apresentação e de comunicados (lista, filtro por vigência, formulário, pré-visualização) com estados vazio, carregando e erro | Should | Given nenhum comunicado, When abre a lista, Then vê o estado vazio com a ação "Novo comunicado" |
| R10 | O app mostra estados vazio, carregando e erro; sem comunicados, o início mostra só a apresentação | Should | Given nenhum comunicado vigente, When abre o início, Then vê só a apresentação |

## 5. Fluxos e estados

- **Estados do comunicado:** Rascunho → Publicado → Arquivado; "vigente" é Publicado dentro do período.
- **Caminho feliz:** o administrador escreve → publica → o público é notificado na data de início (na hora, se o início já chegou) → o comunicado aparece no início até o fim do período.
- **Vazio:** sem comunicados, estados vazios na web e no app.
- **Carregando:** esqueletos; botão de publicar bloqueado durante o envio.
- **Erro:** validação (422), sem permissão (403), falha de rede.
- **Sucesso parcial:** a publicação e o evento de notificação são gravados na mesma transação (consumo por job); com início futuro, a notificação é programada para a data de início e confirma o estado Publicado antes de enviar.
- **Cancelamento/retry:** publicar duas vezes é idempotente; arquivar é reversível voltando a rascunho.

## 6. Acceptance Criteria

- [ ] Given um comunicado para clientes dentro do período, When o cliente abre o início, Then o vê e recebe a notificação.
- [ ] Given um comunicado publicado com início futuro, When chega a data de início, Then o público é notificado uma só vez, e não antes.
- [ ] Given o fim do período, When passa, Then o comunicado some do app sem ação manual.
- [ ] Given um comunicado de barbeiros, When o cliente consulta, Then não o recebe.
- [ ] Given um texto com HTML, When exibe, Then aparece sem interpretação.
- [ ] Given dois tenants, When cada um lista, Then não vê o outro.
- [ ] Given o E2E (Playwright, web e API) e testes de componente no app, When rodam, Then cobrem criar, publicar, vigência e público.

## 7. O que fazer

1. Modelar `apresentacao_barbearia` (ou ampliar o cadastro da barbearia) e `comunicado`, com `tenant_id`, RLS e migrations.
2. Implementar domínio, casos de uso e endpoints (`/v1/barbearia/apresentacao`, `/v1/comunicados`), com auditoria e o evento de publicação, e o job (pg-boss) que notifica na data de início dos comunicados com início futuro.
3. Criar as telas da web e as seções do início do cliente e dos avisos do barbeiro no app.
4. Ligar a publicação às notificações (0020) e ao push (0033), na categoria "Comunicados".
5. Escrever testes unitários, de integração, de componente e E2E; atualizar `API.md` e `DATA.md`.

## 8. O que não fazer

- Não incluir imagens nem editor rico.
- Não permitir HTML no texto.
- Não segmentar por cliente ou plano.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0002 (barbearia), 0020 (notificações), 0032 e 0033 (preferências e push) | Executar depois delas |
| Risco | Comunicado enviado ao público errado | Pré-visualização e confirmação antes de publicar |
| Risco | Spec com web e app | Mantida por compartilhar o contrato; o `refine-spec` pode separar a parte do app |

## 10. Resultado

- **Comando/verificação:** testes de integração, de componente (app) e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes cobrindo público, vigência e notificação única.
- **Comportamento observável:** o administrador publica na web e o público vê no início do app e recebe o aviso.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): comunicados com título, texto, público e período; apresentação com nome, descrição, endereço, horário e contato; sem imagens | escopo | — | Bruno Lucildo |
| Premissa: título até 80 e texto até 1000 caracteres | cadastro | Não | Bruno Lucildo |
| Decidido (2026-12-22): comunicado com início futuro notifica na data de início, se ainda Publicado; republicar após arquivar notifica de novo (R6) | experiência | — | Bruno Lucildo |
| Premissa: quem entra na barbearia depois da notificação vê o comunicado vigente no início, mas não recebe notificação | experiência | Não | Bruno Lucildo |
| Pergunta (default sugerido: se o início for alterado antes de a notificação sair, ela é reprogramada para a nova data; depois de enviada, editar não notifica de novo): edição do comunicado Publicado | R6 | Não | Bruno Lucildo |
| O "nome" da apresentação é o nome da barbearia da 0002 (campo único, hoje criado só pela linha de comando) ou um campo próprio de exibição? Sugestão: campo único, editável pelo administrador | modelo de dados | Não | Bruno Lucildo |
| Premissa: o horário de funcionamento é texto livre, não derivado da jornada dos profissionais | modelo | Não | Bruno Lucildo |
| Premissa: comunicado Publicado sem fim de exibição fica vigente até ser arquivado | regra | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R6: notificação na data de início (se ainda Publicado), na publicação quando o início já chegou, e de novo ao republicar após arquivar, com critérios; §5, critério de aceite e §7 (job de início); pergunta de §11 decidida e pergunta nova sobre edição | Decisão do responsável no quiz das perguntas abertas |
| 2026-12-22 | R2 com critério do limite de tamanho e R7 com referência aos valores da seção 11 (limite antes sem número no requisito); R6 limitado a vínculos ativos; perguntas novas (momento da notificação e republicação, destinatários que entram depois, nome da barbearia) | Requisito não testável sem o limite; ambiguidade de destinatários e de momento da notificação; duplicidade possível com o cadastro da 0002 |
