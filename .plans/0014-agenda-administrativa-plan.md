# Plano — Agenda administrativa (web)

- **Status:** implementado (aguarda PR e revisão)
- **Slug:** agenda-administrativa
- **Spec:** `.specs/0014-agenda-administrativa.md`
- **Data:** 2026-12-22
- **Fase:** 2 — Agendamentos
- **Branch sugerida:** feat/0014-agenda-administrativa
- **Depende de (planos):** 0011-agendamentos-nucleo-plan, 0012-agendamentos-disponibilidade-plan, 0013-agendamentos-tempo-real-plan (e planos 0007, 0008, 0009 da Fase 1 para os detalhes e o bloqueio)
- **Bloqueios:** nenhum. O plano foi validado pelo Advisor (ver a reconciliação abaixo).

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

**Veredito:** aprovado com correções; pode passar a `pronto para implementar` depois de reconciliado. **Nenhum bloqueante pela RULES §8.** Parecer por leitura de código; nenhum teste foi executado.

**Os erros que quebrariam a implementação:**
1. "Sem tabela nova" esconde uma **migration obrigatória de privilégios** (C1).
2. "`profissionais` consulta contrato de `agendamentos`" cria **ciclo de módulos** (C2).
3. A consulta de horários da 0012 **não serve à edição** com itens mantidos (C3).
4. **Não há endpoint** que mostre jornada, intervalos e exceções por tipo, nem quem está livre (C4 e C5).

**Dependência relevante: não é necessária.**

| Opção | Avaliação |
| --- | --- |
| Biblioteca (FullCalendar, react-big-calendar) | Traz estilo próprio. Colunas por profissional no FullCalendar são recurso pago; react-big-calendar exige localizador de datas. Condições a conferir |
| **CSS Grid + `Intl` + `<dialog>` nativo (recomendada)** | Sem pacote novo; segue o ADR 0030 (só `Intl`) e o padrão atual da web |

Também não instalar Tailwind nem shadcn aqui: a web ainda não os usa (`DESIGN.md` §9). Se alguém quiser uma biblioteca, aí sim é parada obrigatória (AGENTS §8).

### Premissas não confirmadas (reversíveis, a registrar no plano)
- **P1.** Cancelados ficam ocultos na agenda e fora da contagem; só aparecem ou contam com o filtro de status explícito.
- **P2.** A semana vai de domingo a sábado (`diaSemana` 0 = domingo).
- **P3. Edição concorrente:** a spec dispensa lock otimista. O `PATCH` leva só o que mudou, trava a linha e revalida; no mesmo campo, vale a última gravação. **Destacar ao responsável:** não há `409` por "outra pessoa editou", só por sobreposição.
- **P4.** `mudouHorario` = o **início** mudou. Trocar serviços e só o fim mudar não conta (R16), senão a 0017 encerraria solicitação indevidamente.
- **P5.** O aviso do R15 vale só para **criar** exceção (texto da spec). Alterar exceção ou jornada não avisa. **Destacar ao responsável.**
- **P6.** Remover um serviço apaga a linha do item; a auditoria guarda só que `servicos` mudou, não qual.
- **P7.** Cliente inativo não impede editar agendamento que já existe.

### Correções ao plano
- **C1. Migration `0017_edicao_agendamento`** (aditiva; `when` maior que 1798055853903; com snapshot, journal e `REVERSAO.md`). Hoje `corteo_app` só altera `status`, `motivo_cancelamento` e `atualizado_em`, e não apaga item (migration 0014).
  - `GRANT UPDATE (profissional_id, inicio, fim, observacoes)` em `agendamento`.
  - `GRANT DELETE` em `agendamento_item`. **Sem** `UPDATE` no item: a cópia de preço continua imutável no banco.
  - O teste "papel da aplicação não altera nem apaga o que é fato" (`agendamentos-persistencia.integration.spec.ts`) precisa mudar: três dos comandos negados passam a ser permitidos. Manter negados `cliente_id`, `origem`, `criado_por_conta_id`, `update` de item e `delete` de agendamento.
  - Complementa o item 6 do ADR 0033 (ainda `proposto`) e decorre do R6: registrar no **ADR 0036 `proposto`**.
- **C2. Afetados sem ciclo.** `agendamentos` já importa `profissionais`. Inverter: porta abstrata `AgendamentosAfetados` em `profissionais/application/horarios/`, exportada no `index.ts`; implementação em `agendamentos/infrastructure`, fornecida por um módulo `@Global` pequeno que não importa `ProfissionaisModule`, registrado no `app.module.ts`. Ajustar `horarios.integration.spec.ts` e conferir com `pnpm deps:verificar`.
- **C3. `horarios-disponiveis` com `desconsiderarAgendamentoId`:** hoje usa a duração atual e recusa serviço inativo com `422`. Serviço que já é item do agendamento deve usar a **duração e o adicional copiados** e valer mesmo inativo; só os novos exigem ativo e valor vigente. O intervalo da grade vem do cadastro atual, ativo ou não. Vale também para o cliente dono (a 0017 precisa).
- **C4. Endpoint de leitura da agenda.** `disponibilidade-configurada` atende um profissional por vez, sem causa; a lista de agendamentos para em 100 por página. Criar `GET /v1/agendamentos/agenda`.
- **C5. Endpoint de quem está livre** (R8). A 0012 não revela isso de propósito. Criar rota só do administrador.
- **C6. Um só endpoint de edição.** Remover `POST /trocar-profissional`: trocar é `PATCH` com `profissionalId`. Dois caminhos duplicariam regra, evento e auditoria.
- **C7. Nada em `agendamento_historico_status`** na edição: a tabela é só de status. Tirar "→ histórico" do passo 1.
- **C8. Nomes em camelCase:** `agendamentosAfetados`, `mudouHorario`, `mudouProfissional`.
- **C9. Tempo real:** `mapear` sempre emite `disponibilidade.alterada` para toda a barbearia. Em edição só de observações (ou de serviços sem mudar o fim), não emitir. O comentário de `AgendamentoAlterado` ("Mudou de horário ou de profissional") também muda: todo `PATCH` com mudança publica.
- **C10. Tipos:** `evento_dominio.dados` é `Record<string, string>` e não aceita booleanos nem `anterior`; ampliar o tipo, sem migration. Incluir `AgendamentoAlterado` em `EventoDeAgendamento` e `agendamento.alterado` em `AuditoriaAgendamento` e `registro-auditoria.ts`.
- **C11. Mensagens:** o cliente da API descarta o `detail`; `422` sem `erros` vira "Confira os dados informados." e `409` vira texto genérico. Incluir `campo` (`inicio`, `profissionalId`, `servicoIds`) nas recusas de agendamento e tratar `conflito` na tela com o texto do R5.
- **C12. Desatualizados no plano:** caminho real `apps/web/app/(area)/area/agenda/`; os gates existem (QA §3); remover os bloqueios "A DEFINIR (0001)".

### Decisões técnicas

**Edição — `PATCH /v1/agendamentos/{id}` (só administrador)** `{ profissionalId?, servicoIds?, inicio?, observacoes? }`; `profissionalId: "qualquer"` é `400`.
1. **Travas (ADR 0033):** agendamento → profissionais **atual e novo, por id** → serviços **novos**, por id. Travar os dois é necessário: trocas cruzadas (A→B e B→A) poderiam dar deadlock na restrição de exclusão, e o `40P01` hoje viraria `500`.
2. Ler o relógio **depois** das travas. Status fora de Agendado/Confirmado, ou início atual já alcançado: `422`.
3. **Itens:** mantido (mesmo `servicoId`) conserva a linha; removido é apagado; novo entra com posição após a maior. `fim` = `calcularFim` com cópias dos mantidos e valores vigentes dos novos.
4. **O que revalidar:**

| Mudança | Confere |
| --- | --- |
| Só observações | nada de jornada, serviço ou profissional (precisa funcionar sobre uma folga, R15) |
| Serviços novos | ativos e executados pelo profissional |
| Profissional | ativo, executa **todos** (inclusive mantidos), jornada e exceções |
| Início, ou fim maior | profissional ativo, jornada e exceções; início novo no futuro |
| Fim menor, mesmo início e profissional | não confere jornada |

5. `23P01` no `UPDATE` vira `409`, sem consulta prévia; a linha não conflita consigo mesma. Falha desfaz tudo.
6. Sem mudança real: `200`, sem gravar, sem evento e sem auditoria.
7. Mesma transação: `atualizado_em`, `AgendamentoAlterado` (`anterior`, `mudouHorario`, `mudouProfissional`) e auditoria com `detalhes.campos` (só nomes). Publicar após o commit.
8. Isolar a remarcação num serviço de aplicação reutilizável pela 0017 R5.

**Leituras novas (só administrador, `no-store`, declaradas antes de `:id`):**
- `GET /agendamentos/agenda?visao=dia|semana&data=&profissionalId=` → `{ fuso, hoje, de, ate, profissionais: [{ id, nome, ativo, dias: [{ data, faixas, indisponiveis: [{ tipo, inicio, fim }] }] }], agendamentos }`. `tipo`: intervalo, folga, ferias, ausencia, bloqueio; **sem motivo**. Sem `data`, usa hoje no fuso. Inclui profissional inativo que tenha agendamento no período. `ExcecoesNoPeriodo` precisa trazer o `tipo` da ausência; leitura em lote, sem N+1.
- `GET /agendamentos/contagem-por-dia?mes=&profissionalId=&servicoId=&status=` → `{ mes, fuso, hoje, dias: [{ data, total }] }`. Limites de cada dia por `primeiroInstante`, nunca pelo dia em UTC.
- `GET /agendamentos/{id}/profissionais-disponiveis?inicio=&servicoIds=` → `[{ id, nome }]`; padrão = valores atuais; mesmas regras do `PATCH`.

**Afetados (R15):** ler dentro da transação da exceção, com o profissional já travado; sobreposição semiaberta; só Agendado e Confirmado. A resposta de criação traz sempre a lista (vazia = sem aviso): `[{ id, inicio, data, hora }]`, com data e hora locais.

**Web:**
- **Fuso:** toda hora via `Intl` com o `fuso` da resposta, nunca o do navegador.
- **Filtro sem mentir:** com filtro de serviço ou status, agendamento fora do filtro aparece como "Ocupado", sem dados; nunca como livre.
- **Criação:** enviar `Idempotency-Key`, a mesma ao repetir após falha de rede e nova quando o conteúdo mudar. Após `201`, mostrar o profissional atribuído. `409` ou `422` recarrega os horários e mantém o resto do formulário.
- **Edição:** oferecer sempre "Manter horário atual" (pode estar fora da grade).
- **Busca de cliente:** só ativos; o termo nunca vai para a URL. URL só com `visao`, `data`, filtros e `agendamento`.
- **Ao vivo:** `aoEvento` por ref; a exceção do consumidor já é isolada em `eventos.ts`. Reconsultar em **toda** `conexao.aberta`, agrupar eventos (~300 ms) e filtrar por profissional e data (`null` = qualquer). Uma conexão por página. Com `indisponivel`, mostrar aviso e "Atualizar".
- **`useCarga` silencioso:** hoje uma falha apaga os dados da tela. Na agenda, manter a grade e avisar que está desatualizada.
- **Formulário aberto:** evento ao vivo não descarta o que foi digitado; avisa que o agendamento mudou.
- **Acessibilidade:** sem `role="grid"`. Seção por profissional ou dia, lista em ordem cronológica, cada agendamento é um botão com hora, cliente, serviço e status no nome acessível. Livre, ocupado e indisponível por **texto e padrão**, não só cor. `<dialog>` com foco devolvido à origem e Esc confirmando descarte. Em tela estreita, lista.

### Web: o que criar, editar e remover

**Criar**
- `app/(area)/area/agenda/page.tsx`
- `componentes/agenda/`: `pagina-agenda`, `barra-agenda` (visão, datas, filtros), `agenda-dia`, `agenda-semana`, `agenda-mes`, `bloco-agendamento`, `detalhe-agendamento`, `formulario-agendamento` (criar e editar), `busca-cliente`, `escolha-horario`, `cancelar-agendamento`, `bloquear-periodo` (`.tsx`)
- `componentes/agenda/dados-agenda.ts` (+ spec: fuso, posição, faixas sobrepostas, filtros, URL) e `usar-agenda.ts` (carga e ao vivo)
- `componentes/historico-agendamentos.tsx` e `componentes/aviso-afetados.tsx`
- `e2e/web/agenda.spec.ts`, `e2e/web/agenda-ao-vivo.spec.ts` e `e2e/api/agenda.spec.ts`

**Editar**
- `menu-links.tsx`: "Agenda", só administrador
- `guarda-administrador.tsx` e `globals.css`: variante larga (`.principal` tem 36rem) e estilos nos dois temas
- `ao-vivo.tsx`: aceitar `aoEvento`; `usar-carga.ts`: modo silencioso que preserva os dados
- `formulario-excecao.tsx`: `aoSalvar` receber os dados da resposta
- `excecoes-horarios.tsx` e `secao-excecoes.tsx`: exportar os campos de bloqueio e mostrar os afetados também em folga e férias
- `detalhe-cliente.tsx` e `pagina-formulario-profissional.tsx`: histórico com `?historicoPagina=`, usando `GET /agendamentos` com `ordenar=-inicio` (já existe)
- `packages/cliente-api/src/index.ts`: métodos de agendamento (hoje só há `acompanharEventos`), regenerando os tipos
- `e2e/web/auxiliar-barbearias.ts`: fuso configurável (hoje fixo em `UTC`)

**Remover:** nada. Indicador de `/area` e tela de horários continuam.

**App mobile:** nenhuma tela muda.

**Docs:** `API.md`, `DATA.md` §13 (privilégios e evento), `SECURITY.md` (matriz e auditoria), `DESIGN.md` §9, `QA.md`, `AGENTS.md`, `REVERSAO.md`, ADR 0036.

### Fatias

| # | Fatia | Requisitos | Testes | Status |
| - | --- | --- | --- | - |
| 1 | `GET /agenda` e visão do dia (leitura), menu, guarda, estados | R1 dia, R3, R12, R13 | Integração: cada tipo de indisponível, inativo com agendamento, A×B, consultas constantes. Unitário: fuso e horário de verão. E2E: bloqueio visível, dia vazio, barbeiro recusado, navegador em fuso diferente | feita |
| 2 | Criar, com chave de idempotência e `campo` nas recusas | R4, R5 | E2E: criar com "qualquer" e ver o atribuído; ocupado por outra sessão → mensagem e lista recarregada | feita |
| 3 | Detalhe e cancelamento | R7 | E2E: com e sem motivo; horário volta. Integração: cliente e barbeiro não veem o motivo | feita |
| 4 | Migration `0017`, `PATCH`, C3, C5, evento e auditoria | R6, R8, R12, R14, R16 | Unitário: tabela de revalidação, itens, indicadores. Integração: privilégios; mantido inativo e com duração mudada; sobrepor o próprio horário; observações sobre folga; status e início passado → `422`; trocas cruzadas sem deadlock; `409` desfaz tudo; sem mudança não grava; evento e auditoria sem texto; reversão exercitada. E2E API: barbeiro `403` | feita |
| 5 | Telas de edição e troca | R6, R8 | E2E: só observações mantém o preço; editar horário; trocar; troca com conflito recusada com mensagem clara; aviso de descarte | feita |
| 6 | Semana, mês e filtros | R1, R2 | Integração: contagem no limite do dia local e sem Cancelados. E2E: avançar semana, mês abre o dia, profissional + status, fora do filtro como "Ocupado" | feita |
| 7 | Bloqueio e afetados | R9, R15 | Integração: folga com 2 → 2 listados e intactos; borda encostada e Cancelado fora; criação simultânea. E2E: atalho e aviso também em horários. `deps:verificar` | feita |
| 8 | Histórico em cliente e profissional | R10 | E2E: paginado, do mais recente. Integração: A×B | feita |
| 9 | Ao vivo, acessibilidade e documentos | R11, R13 | Unitário: mapeamento de "só observações". E2E: duas sessões; queda e retorno reconsultam; falha silenciosa mantém a grade; formulário aberto preservado; teclado e foco. Checklist QA §5 nos dois temas | feita |

**Riscos:** a spec é grande; se a fatia 6 passar do limite de ciclos, devolver ao `breakdown-specs`. Integração e `deps:verificar` ficam **fora do gate de merge**: conferir o job `complementar` antes de mesclar. A branch parte do conteúdo da 0013 (PR #22, ainda aberto): PR encadeado.

## Contexto
O administrador precisa enxergar e operar toda a agenda pela web sem planilhas. O núcleo (0011), a disponibilidade (0012) e o tempo real (0013) estão prontos; falta a tela e os endpoints administrativos de edição, troca de profissional, aviso de bloqueio sobre agendamentos e contagem mensal. O conflito de horário continua decidido pelo banco.

## Objetivo
O administrador cria, edita, cancela e troca o profissional de agendamentos nas visões dia, semana e mês (geral ou por profissional), vê o histórico no cliente e no profissional, e outra sessão vê as mudanças ao vivo.

## Não-objetivos
Modelo e cancelamento na API (0011); horários disponíveis (0012); decisão de reagendamento (0017); mudança de status do atendimento (0019); dashboard, exportação e relatórios; agenda do barbeiro (0018).

## Usuários e permissões
Somente administradores acessam as telas e os endpoints administrativos (barbeiro 403). Administrador sem limite de 7 dias; cria a qualquer data futura, nunca no passado; edita Agendado ou Confirmado até o início. Isolamento por RLS.

## Fluxos e estados
- **Caminho feliz:** abrir a agenda → visão e filtros → criar, editar ou cancelar → ver a mudança refletida.
- **Vazio:** dia/semana sem agendamentos → estado vazio com "Novo agendamento".
- **Carregando:** esqueleto da grade; botões bloqueados no envio.
- **Erro:** 409 conflito, 422 regra, perda do ao vivo, rede com "Tentar novamente".
- **Sucesso parcial:** edição que troca profissional e horário falha por inteiro se qualquer parte conflitar.
- **Cancelamento/retry:** fechar o formulário descarta, com aviso se houver alterações não salvas.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
| R1 | A agenda tem visões dia, semana e mês, com navegação entre datas, no fuso da barbearia | Must | Given a visão semanal, When avança uma semana, Then mostra os agendamentos da semana seguinte |
| R2 | A agenda pode ser geral ou de um profissional, com filtros por profissional, serviço e status | Must | Given o filtro por profissional e status, When aplica, Then mostra só os que atendem aos dois |
| R3 | A agenda exibe jornada, intervalos, folgas, férias, ausências e bloqueios do profissional, diferenciando ocupado, livre e indisponível | Must | Given um bloqueio, When abre o dia, Then ele aparece como indisponível |
| R4 | O administrador cria agendamento escolhendo cliente cadastrado (0009), serviços, profissional ou "qualquer" e um horário entre os disponíveis | Must | Given os campos válidos, When confirma, Then o agendamento é criado com status Agendado e aparece na agenda |
| R5 | Conflito de horário recusado pelo servidor aparece com mensagem clara e a lista de horários é recarregada | Must | Given um horário ocupado por outra sessão, When confirma, Then vê "horário indisponível" e a lista atualizada |
| R6 | O administrador edita serviços, profissional, horário e observações de agendamentos Agendado ou Confirmado até o horário de início; itens novos usam os valores vigentes e itens mantidos conservam o valor original; o novo horário segue as regras de criação (jornada, exceções, conflito, nunca no passado) e a consulta de horários desconsidera o próprio agendamento (0012 R11) | Must | Given um item mantido e um novo, When salva, Then o primeiro mantém o preço original e o segundo usa o atual; Given um novo horário que se sobrepõe ao próprio horário atual e está livre, Then é aceito; Given um Em atendimento ou Concluído, When tenta editar, Then recebe 422 |
| R7 | O administrador cancela um agendamento antes do atendimento, com motivo opcional (texto curto, visível só ao administrador; não é exibido ao cliente nem enviado na notificação), e o horário é liberado | Must | Given um Agendado, When cancela, Then o status vira Cancelado e o horário volta a ser oferecido; Given um motivo informado, When o administrador abre o detalhe, Then o vê; Given o cancelamento sem motivo, Then é aceito |
| R8 | O administrador troca o profissional de um agendamento escolhendo entre os livres que executam os serviços | Must | Given um profissional livre, When troca, Then o agendamento muda de profissional sem conflito |
| R9 | Atalho para criar um bloqueio de período na agenda, usando a regra e os endpoints da 0008 | Should | Given a agenda do dia, When cria o bloqueio, Then ele aparece e remove os horários oferecidos; Given um bloqueio que cobre agendamentos existentes, When cria, Then a tela exibe o aviso do R15 listando quais são e os agendamentos permanecem inalterados |
| R10 | O detalhe do cliente (0009) e o do profissional (0007) mostram histórico de agendamentos e atendimentos com paginação | Must | Given um cliente com agendamentos, When abre o detalhe, Then vê o histórico paginado e ordenado do mais recente |
| R11 | A agenda se atualiza ao vivo pelo fluxo da 0013, com reconsulta ao reconectar | Must | Given duas sessões, When uma cria um agendamento, Then a outra o vê sem recarregar |
| R12 | Somente administradores acessam as telas e os endpoints de criação, edição e cancelamento administrativos | Must | Given um barbeiro, When chama a edição, Then recebe 403 |
| R13 | Estados vazio, carregando e erro em todas as telas; acessibilidade AA (foco visível, rótulos, teclado) | Should | Given um dia sem agendamentos, When abre, Then vê o estado vazio com ação de criar |
| R14 | Edição e troca de profissional publicam o evento "agendamento alterado" (só identificadores, gravado na tabela de eventos da 0011 na mesma transação) e geram auditoria sem dados pessoais, como a criação e o cancelamento | Must | Given uma troca de profissional, When a transação confirma, Then há o evento e o registro de auditoria sem valores pessoais; Given a transação desfeita, Then nenhum evento existe |
| R15 | Criar bloqueio, folga, férias ou ausência (endpoints da 0008, estendidos aqui) que cubra agendamentos Agendado ou Confirmado do profissional apenas **avisa**: a resposta lista os agendamentos afetados (identificador e início); o registro é criado mesmo assim e nenhum agendamento é cancelado, movido ou impedido | Must | Given uma folga que cobre dois agendamentos Agendado, When o administrador a cria, Then a folga é criada, a resposta lista os dois e ambos continuam Agendado; Given um bloqueio sem agendamentos no período, Then a resposta não traz aviso; Given um agendamento Cancelado no período, Then ele não consta na lista |
| R16 | O evento "agendamento alterado" (R14) indica se houve mudança de horário ou de profissional (indicadores, sem valores pessoais), para que a 0017 encerre a solicitação de reagendamento pendente (0017 R13, que executa o encerramento; o cancelamento já é coberto pelo evento da 0011); editar só serviços ou observações não indica mudança de horário nem de profissional | Must | Given uma edição que troca o horário, When a transação confirma, Then o evento indica mudança de horário; Given uma troca de profissional, Then o evento indica mudança de profissional; Given uma edição só das observações, Then o evento não indica mudança de horário nem de profissional |

## Contratos de dados
Sem tabela nova; usa `agendamento`, `agendamento_item`, `agendamento_historico_status`, `evento_dominio` (0011). Endpoints novos/estendidos (prefixo `/v1`): `PATCH /agendamentos/{id}` (edição e troca de profissional, C6), `GET /agendamentos/contagem-por-dia?mes=`, resposta de bloqueio/folga/férias/ausência da 0008 com `agendamentos_afetados[{id, inicio}]`. Evento `agendamento.alterado` com `mudou_horario` e `mudou_profissional` (booleanos). **PII:** listagens administrativas trazem nome do cliente; nunca em log, evento ou auditoria.

## Integrações
Fluxo SSE da 0013 (reconsulta ao reconectar); consulta de horários da 0012 com `desconsiderar_agendamento`; endpoints da 0008. Sem sistema externo. Falha: perda do ao vivo → aviso e recarga manual; 409/422 → mensagens e reconsulta.

## Decisões e premissas
- Decisão (spec): edita Agendado/Confirmado até o início; cria em data futura; visão mensal com contagem por dia; bloqueio sobre agendamentos só avisa; motivo de cancelamento invisível ao cliente; cancelar/trocar profissional/horário encerra a solicitação (executado pela 0017).
- Premissa (reversível, default da spec): a agenda oculta Cancelados por padrão (filtro de status os mostra) e a contagem do mês não os conta.
- Premissa (spec): editar só serviços/observações não encerra a solicitação pendente.
- Premissa (reversível): a grade da agenda é um componente próprio (sem biblioteca de calendário); impacto: dependência nova se mudar — confirmar antes.
- Premissa (reversível): edição com lock otimista não é usada (spec); conflito concorrente vira 409 + reconsulta.
- Dúvida em aberto: direção visual/tokens (A DEFINIR em `DESIGN.md`) — design system neutro; não bloqueante.

## Abordagem
1. Estender a API do módulo `agendamentos`: edição, troca de profissional (mesma transação: validar → atualizar itens/horário → histórico → evento `alterado` com indicadores → auditoria).
2. Estender a 0008 com `agendamentos_afetados` por contrato público de `agendamentos` (consulta por profissional e período, só Agendado/Confirmado).
3. Criar o endpoint de contagem por dia.
4. Montar as telas: grade do dia (caminho fino), formulário de criação, painel de detalhe com editar/cancelar/trocar.
5. Acrescentar semana, mês, filtros, bloqueio (atalho) e histórico nos detalhes de cliente e profissional.
6. Integrar o SSE da 0013 e fechar estados, acessibilidade e E2E.

## Fatias de implementação
Substituídas pela tabela "Fatias" da reconciliação, que traz o status.

## Arquivos previstos
- `apps/api/src/modules/agendamentos/{domain,application,infrastructure,presentation}/` — edição, troca, contagem
- `apps/api/src/modules/profissionais/` — resposta de bloqueio/folga/férias/ausência com afetados (contrato público de `agendamentos`)
- `apps/web/src/app/(admin)/agenda/` — telas (caminho conforme a 0001) e componentes da grade
- `apps/web` — abas de histórico nos detalhes de cliente (0009) e profissional (0007)
- `e2e/web/` e `e2e/api/` — Playwright
- `.docs/API.md`, `.docs/SECURITY.md` §6 (auditoria da edição/troca), `.docs/DESIGN.md` se surgir padrão

## Testes
- Unitário: regras de edição (valores mantidos/vigentes, estados editáveis), indicadores do evento.
- Integração: PostgreSQL real — edição, troca, afetados, contagem, RLS, auditoria.
- E2E: Playwright web e API — criar, editar, cancelar, trocar profissional, filtros, bloqueio, ao vivo.
- Manual: checklist web de `QA.md` §5 (responsividade, teclado, contraste, temas, console).

## Riscos e rollback
- Risco: tela grande demais → entregar dia e criação primeiro (fatia 1); se a fatia 2 estourar, devolver ao `breakdown-specs`.
- Risco: edição concorrente → 409 e reconsulta.
- Risco: 12 Must e 3 áreas (API, web, 0008) → fatias verticais e PR único revisável por fatia.
- Rollback: reverter o PR; os endpoints novos são aditivos e a extensão da 0008 só acrescenta campo à resposta.

## Execução (2026-12-23)

### Resultados
`pnpm lint`, `format:check`, `typecheck`, `build`, `deps:verificar`, `verificar:contrato`: passaram. `pnpm test`: 1039. `pnpm test:integration`: 515. `pnpm test:e2e`: 234.

### Correções antes do commit
Bloqueio com filtro em profissional inativo; hora e data na edição ("manter" separado de "não escolhida"); Tab preso no diálogo e reserva de foco no título; foco ao editar e cancelar; erro de observações ligado ao campo; "(não disponível)" só depois de carregar; aviso de desatualizado sem dados na tela; duas mudanças seguidas na barra. Cada uma tem teste (E2E em `agenda-lacunas.spec.ts`), exceto a ligação do erro de observações e o rótulo durante a carga.

### Desvios do plano (web)
- Componentes além dos listados: `componentes/dialogo.tsx` e `componentes/agenda/linha-do-tempo.tsx` (colunas compartilhadas por dia e semana).
- Histórico: a lista de agendamentos não traz o fuso; a tela o lê de `contagem-por-dia`.
- O histórico do profissional fica na edição (`/area/profissionais/[id]`), que ganhou `Suspense` na rota.
- Semana geral é lista por dia, sem horários livres (aparecem ao escolher um profissional) e sem os intervalos.
- `useCarga` ganhou a opção `preservar`, usada só pela agenda e pelo detalhe.

### Verificação visual e checklist (`QA.md` §5)
Capturas por Playwright (chromium) em 1280 e 375 px, temas claro e escuro: dia, semana geral e de um profissional, mês, detalhe e edição; sem erros no console e, após a correção, sem rolagem horizontal da página. Teclado (Enter, Esc, confirmação de descarte e retorno do foco) coberto por E2E.

### Não provado
- Leitor de tela, contraste medido, zoom/fonte ampliada e outros navegadores (Firefox, Safari, móveis).
- Horário de verão só no unitário de conversão; a grade não foi exercitada num dia de transição.
- Telas com muitos profissionais ou muitos agendamentos (desempenho e rolagem).
- Conferência manual por pessoa.

### Pendências técnicas
- Semana de um profissional: com sobreposição, a coluna estreita trunca a hora no bloco.
- Sem teste para o `aria-describedby` do erro de observações nem para o rótulo do profissional durante a carga.
- Histórico faz uma chamada a mais (`contagem-por-dia`) só para obter o fuso.
- A lista de "Não provado" acima.

### Pendências para o responsável
- P3: sem `409` por "outra pessoa editou"; no mesmo campo vale a última gravação.
- P5: o aviso de afetados vale só ao criar a exceção; alterar exceção ou jornada não avisa.
- Premissas de interface (grade própria, um status por vez no filtro) em `DESIGN.md` §9.
- ADR 0036 `proposto`.
- A branch parte do conteúdo da 0013 (PR #22): PR encadeado; conferir o job `complementar`.

## Critério de pronto
- [x] R1–R16 cobertos por testes (ver lacunas em "Não provado").
- [x] Gates de `QA.md` §3 passando, com E2E cobrindo criar, editar, cancelar, trocar e ao vivo.
- [x] `API.md` atualizado; auditoria registrada em `SECURITY.md`.
- [ ] Checklist web de `QA.md` §5 conferido por uma pessoa (ver acima o que foi automatizado).
- [x] Sem PII em log, evento ou auditoria.

## Pendências adicionais da revisão final

- O aviso de sucesso fica atrás do diálogo modal (região inerte) e
  provavelmente não é anunciado por leitor de tela.
- Na consulta de horários, os `422` de profissional indisponível ou que não
  executa o serviço seguem sem `campo`, e a web mostra a mensagem genérica.
