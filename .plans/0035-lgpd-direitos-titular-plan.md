# Plano — Direitos do titular (LGPD)

- **Status:** rascunho
- **Slug:** lgpd-direitos-titular
- **Spec:** `.specs/0035-lgpd-direitos-titular.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência
- **Branch sugerida:** feat/0035-lgpd-direitos-titular
- **Depende de (planos):** `.plans/0003-identidade-login-plan.md`, `.plans/0009-clientes-cadastro-plan.md`, `.plans/0034-app-perfil-cliente-plan.md`; contratos usados também de `.plans/0011-agendamentos-nucleo-plan.md`, `.plans/0023-assinaturas-gestao-plan.md`, `.plans/0033-push-envio-plan.md` (dispositivos de push), `.plans/0022-pagamentos-gateway-plan.md`
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante própria. Herda a da 0033 (Expo/FCM/APNs): a revogação de dispositivos de push usa o contrato da 0033; se ela seguir bloqueada, essa parte só é validada com o adaptador falso. Pendência de documentação (não bloqueante): validação jurídica do prazo, da base legal e dos textos. **Atenção:** o plano toca dados pessoais, retenção e ação irreversível (anonimização); qualquer desvio das decisões abaixo é pendência bloqueante (`RULES.md` §8).

## Contexto
A LGPD é obrigatória desde o início (`COMPLIANCE.md`). O ADR 0014 decidiu anonimizar no pedido de exclusão e manter histórico e financeiro. O responsável decidiu carência de 7 dias e exportação dos dados. O app é o canal do titular. Nada implementado.

## Objetivo
O titular pede, no app, a exclusão da conta (com senha e carência de 7 dias, podendo desistir) e a exportação dos próprios dados; ao fim da carência um job anonimiza conta e cadastros de cliente em todas as barbearias sem quebrar agendamentos, cobranças, pagamentos e comissões.

## Não-objetivos
Perfil e preferências (0034/0032); texto jurídico final (0042) e parecer jurídico; exclusão pelo administrador em nome do cliente; definição de retenção/base legal por finalidade (documentação); processo de incidente; apagar histórico ou financeiro; exportação de dados de terceiros.

## Usuários e permissões
Somente o próprio titular pede e acompanha (outro usuário → 403/404). Barbeiro **não** exclui a conta pelo app: 409, o administrador desativa o profissional. Administrador único de barbearia ativa: 409 (R8). Exportação e anonimização rodam no papel administrativo do banco de forma controlada, sempre por conta/tenant explícitos (R10).

## Fluxos e estados
- Exclusão: Em carência → (7 dias) → Executado; ou Em carência → Cancelado. Falha de execução é repetida sem duplicar efeitos; transacional por barbearia.
- Exportação: Em preparo → Pronta → Expirada (24 h); um pedido ativo por titular (novo pedido devolve o mesmo).
- Bloqueios no pedido (409 com orientação): assinatura Ativa/Suspensa ou cobrança Pendente/Vencida em qualquer barbearia (R11); administrador único (R8); barbeiro (decidido).
- Vazio: tela mostra as duas ações. Carregando: botões bloqueados; "em preparo". Erro: senha incorreta (com limite da 0003 R8), 409, falha de geração (repetida), sem rede.
- Login durante a carência não cancela o pedido sem confirmação (R2).

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O titular pede a exclusão da conta no app, confirmando a senha, após ler o aviso do que será anonimizado e mantido | Must | Given senha correta, When confirma, Then o pedido fica Em carência por 7 dias; Given senha errada, Then recusa, e as tentativas repetidas seguem o limite de tentativas da 0003 (R8) |
| R2 | Durante a carência, o titular vê o prazo e pode cancelar o pedido; o login durante a carência cancela o pedido somente se ele confirmar | Must | Given um pedido Em carência, When o titular cancela, Then a conta segue normal; Given login durante a carência, When o titular não confirma a desistência, Then o pedido permanece Em carência |
| R3 | Ao fim da carência, um job anonimiza a conta (nome, e-mail, senha) e os cadastros de cliente em todas as barbearias (nome, telefone, e-mail, CPF, data de nascimento e demais campos pessoais do mapa de anonimização, inclusive textos livres escritos pelo titular, como as observações dos agendamentos), de forma idempotente | Must | Given o prazo vencido, When o job roda duas vezes, Then os dados são anonimizados uma só vez |
| R4 | A anonimização preserva agendamentos, cobranças, pagamentos e comissões, que passam a referenciar um titular anônimo, sem identificar a pessoa | Must | Given um agendamento passado, When consulta depois, Then os valores permanecem e o cliente aparece como "Titular anonimizado" |
| R5 | A anonimização revoga sessões e dispositivos de push, cancela agendamentos futuros ao iniciar a execução, e desliga as notificações; assinatura e cobranças em aberto não são tratadas aqui, pois o R11 exige que estejam regularizadas antes do pedido | Must | Given agendamento futuro, When a anonimização executa, Then ele fica Cancelado e libera o horário |
| R6 | O titular pede a exportação dos seus dados e recebe um arquivo estruturado com conta, cadastros de cliente, agendamentos, assinaturas e pagamentos próprios | Must | Given o pedido, When concluído, Then o arquivo contém só os dados dele e nenhum de terceiros |
| R7 | Cada pedido, desistência, execução e exportação é registrado (quem, quando, resultado) sem dados pessoais no log | Must | Given uma anonimização, When consulta o registro, Then há o evento sem os valores |
| R8 | Conta com vínculo de administrador único de uma barbearia ativa não conclui a exclusão até transferir a administração (mensagem explicativa) | Must | Given o único administrador, When pede exclusão, Then recebe 409 com a orientação |
| R9 | Tela "Privacidade e dados" com os dois pedidos, estados de cada um (exclusão: Em carência, Executado, Cancelado; exportação: Em preparo, Pronta, Expirada) e linguagem simples; estados vazio, carregando e erro | Should | Given pedido Em carência, When abre a tela, Then vê quantos dias faltam e o botão de desistir |
| R10 | Somente o próprio titular pede e acompanha; dados isolados por barbearia onde se aplica; exportação e anonimização usam o papel administrativo do banco de forma controlada | Must | Given outro usuário, When consulta o pedido alheio, Then recebe 403 ou 404 |
| R11 | O pedido de exclusão é bloqueado (409 com orientação) enquanto o titular tiver, em qualquer barbearia, assinatura Ativa ou Suspensa, ou cobrança em aberto (Pendente ou Vencida); a mensagem indica o que regularizar (cancelar a assinatura e pagar ou resolver as cobranças com a barbearia) e o titular repete o pedido depois; o bloqueio não cancela nem altera nada | Must | Given assinatura Ativa, When pede a exclusão, Then recebe 409 com a orientação de cancelar a assinatura e nenhum pedido é criado; Given assinatura Suspensa, Then recebe 409; Given assinatura Cancelada e uma cobrança Vencida, Then recebe 409 indicando a cobrança; Given uma cobrança Pendente, Then recebe 409; Given assinatura Cancelada, nenhuma cobrança Pendente ou Vencida e sem outro bloqueio, When pede, Then o pedido fica Em carência |

## Contratos de dados
- `pedido_exclusao` (id, conta_id, estado, solicitado_em, carencia_ate, executado_em/cancelado_em), `pedido_exportacao` (id, conta_id, estado, criado_em, expira_em, arquivo), `registro_titular` (evento, conta_id, instante, resultado — sem valores pessoais). Contas globais: `conta_id` sem `tenant_id` quando o pedido é da conta; execução itera as barbearias com RLS por tenant (a decidir no ADR abaixo).
- **Mapa de anonimização** por tabela em `DATA.md` (campo → ação: anonimizar/manter), cobrindo nome, e-mail, senha (hash), telefone, CPF, nascimento, textos livres (observações de agendamento) e demais campos pessoais; registros de histórico/financeiro ficam, apontando para titular anônimo ("Titular anonimizado").
- Exportação: JSON estruturado só com conta, cadastros de cliente, agendamentos, assinaturas e pagamentos do titular; retenção **24 h** (job apaga); acessível só ao titular autenticado; não logado.
- Retenção/base legal por finalidade: A DEFINIR em `COMPLIANCE.md` (pendência de documentação, não de implementação).

## Integrações
Sem serviço externo. Premissa deste plano: o arquivo da exportação fica numa tabela do próprio PostgreSQL (coluna JSON/bytea com `expira_em`), apagada por job de limpeza — evita depender do Supabase Storage ("a conferir") e de dado pessoal fora do banco. Jobs pg-boss (ADR 0008): carência (varredura periódica de pedidos vencidos), anonimização, geração e expiração da exportação; todos **idempotentes** com repetição em falha. Revogação de sessões (0003/0006) e de dispositivos de push (0033) por contratos públicos.

## Decisões e premissas
- Decisões (spec/ADR 0014): carência de 7 dias, anonimização por job, histórico mantido; exclusão bloqueada com assinatura Ativa/Suspensa ou cobrança em aberto (R11); barbeiro bloqueado com 409.
- Premissas (spec, não confirmadas): exportação em JSON, 24 h, um pedido ativo por titular; aviso de que login não cancela sozinho; agendamentos futuros cancelados na execução.
- Premissa conservadora (default da spec): o bloqueio financeiro vale no pedido **e também na execução** — se durante a carência surgir assinatura ou cobrança em aberto, a execução aguarda a regularização com o pedido ainda Em carência e o titular é avisado (notificação dentro do app). Impacto: R3/R11; reversível.
- Premissa conservadora (default da spec): assinatura com cancelamento agendado continua Ativa até o fim do ciclo e, portanto, bloqueia o pedido até lá.
- Premissa: após executado, o login é impossível (e-mail e senha anonimizados); sessões revogadas.
- ADRs a escrever: (1) mapa de anonimização e execução por job cruzando módulos (contrato público de anonimização por módulo, sem importar camadas internas); (2) exportação: formato JSON, armazenamento temporário no banco e expiração de 24 h; (3) execução com papel administrativo e RLS.
- Dúvidas em aberto: validação jurídica (pendência, não bloqueante); nenhuma bloqueante para implementar.

## Abordagem
1. Escrever o mapa de anonimização em `DATA.md` percorrendo todas as tabelas já existentes; cada módulo expõe um contrato público `anonimizarTitular(contaId)` idempotente.
2. Migration das três tabelas com RLS.
3. Domínio do pedido (estados, carência, bloqueios) com TDD; casos de uso `SolicitarExclusao`, `DesistirExclusao`, `SolicitarExportacao`.
4. Endpoints `/v1/titular/exclusao` e `/v1/titular/exportacao` (senha exige o mesmo limite de tentativas da 0003).
5. Jobs: varredura de carência, anonimização por barbearia, geração e limpeza da exportação; registro sem PII.
6. Tela "Privacidade e dados" no app e ativação do atalho no perfil (0034).
7. Atualizar `COMPLIANCE.md`, `API.md`, `DATA.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: pedido de exclusão com senha, carência de 7 dias, idempotência e registro | R1, R7, R10 | Integração: senha correta → Em carência; errada → recusa e limite de tentativas da 0003; repetir pedido é idempotente; outro usuário → 403/404; registro sem PII. E2E API (Playwright) | pendente |
| 2 | Bloqueios do pedido (administrador único, barbeiro, assinatura/cobrança) | R8, R11 | Integração: único administrador → 409; barbeiro → 409; assinatura Ativa/Suspensa → 409; Cancelada + Vencida/Pendente → 409 indicando o que regularizar; sem bloqueio → Em carência; nada é alterado no bloqueio | pendente |
| 3 | Desistência e login durante a carência | R2 | Integração: cancelar mantém a conta intacta; login sem confirmar mantém Em carência; login com confirmação cancela. Componente do aviso (fatia 6) | pendente |
| 4 | Mapa de anonimização e job de execução idempotente | R3, R4, R5, R7 | Integração: prazo vencido → conta e cadastros de todas as barbearias anonimizados; job duas vezes → uma só anonimização; histórico e valores preservados ("Titular anonimizado" na agenda administrativa); varredura de todas as tabelas sem dado pessoal; futuros cancelados e horário liberado; sessões e push revogados; execução aguarda se surgir bloqueio financeiro | pendente |
| 5 | Exportação dos dados do titular | R6, R10 | Integração: arquivo só com dados do titular e nenhum de terceiros; pedido repetido devolve o mesmo; expira em 24 h e é apagado por job; acesso só do titular; arquivo não logado | pendente |
| 6 | Tela "Privacidade e dados" e ativação do atalho no perfil | R9 | Componente: Em carência mostra dias restantes e desistir; estados de exportação (Em preparo, Pronta, Expirada); vazio, carregando, erro. Manual: checklist mobile `QA.md` §5 | pendente |
| 7 | E2E consolidado e documentação | R1–R11 | E2E Playwright (API): pedido, bloqueio por assinatura/cobrança, desistência, execução (relógio injetável avança 7 dias) e exportação; revisão de `COMPLIANCE.md`, `DATA.md`, `API.md` | pendente |

## Arquivos previstos
- `apps/api/src/modules/identidade-acesso/{domain,application,infrastructure,presentation}/titular/*` — pedidos, jobs, controllers.
- `apps/api/src/modules/{clientes,agendamentos,assinaturas,pagamentos,financeiro,notificacoes}/application/anonimizar-titular.*` — contratos públicos de anonimização.
- `apps/api/drizzle/*` — migration com RLS.
- `apps/mobile/**` — tela "Privacidade e dados"; `apps/api/test/lgpd/*` (varredura); `apps/api/e2e/lgpd.spec.ts` (Playwright API).
- `.docs/COMPLIANCE.md`, `.docs/DATA.md`, `.docs/API.md`, `.adrs/*`.

## Testes
- Unitário (TDD): estados do pedido, carência (relógio injetável), regras de bloqueio.
- Integração (PostgreSQL real): varredura das tabelas, idempotência, RLS, preservação financeira.
- E2E: Playwright de API; app só componente.
- Manual: checklist mobile `QA.md` §5; texto de aviso revisado (não é parecer jurídico).

## Riscos e rollback
- Risco: dado pessoal esquecido. Mitigação: mapa em `DATA.md` e varredura automática; todo módulo novo precisa entrar no mapa.
- Risco: administrador anonimizado deixa a barbearia sem gestão. Mitigação: R8.
- Risco: prazos e base legal sem validação jurídica. Mitigação: pendência declarada.
- Risco: anonimização é **irreversível**. Mitigação: carência, bloqueios, testes em dados fictícios, execução só após confirmação dos testes de varredura; nunca rodar contra dados reais em teste.
- Como reverter: antes da execução, desligar o job de varredura e cancelar pedidos; migrations reversíveis. **Depois de executada, a anonimização não se reverte** (por desenho); reverter o código não restaura dados.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] Varredura prova ausência de dado pessoal após a execução e histórico consistente.
- [ ] Exportação só do titular, apagada em 24 h, sem log do arquivo.
- [ ] `COMPLIANCE.md`, `DATA.md` (mapa), `API.md` e ADRs atualizados; pendência jurídica registrada.
- [ ] Plano com evidências; nenhum dado real em teste.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Validação jurídica do prazo, da base legal e dos textos | conformidade | Não (pendência de documentação) | Bruno Lucildo |
| Bloqueio também na execução (adotado o default da spec) | R3 e R11 | Não | Bruno Lucildo |
| Assinatura com cancelamento agendado bloqueia o pedido até o fim do ciclo (adotado o default da spec) | R11 e 0023 R8 | Não | Bruno Lucildo |
| Armazenamento temporário da exportação no PostgreSQL (premissa) em vez de Supabase Storage | privacidade e dependência | Não | Bruno Lucildo |
