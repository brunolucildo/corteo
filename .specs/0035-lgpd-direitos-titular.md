# 0035 — Direitos do titular (LGPD)

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** lgpd-direitos-titular
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0003, 0009 e 0034 (Fase 1 e 4); ADRs 0008 e 0014; `.docs/COMPLIANCE.md`, `SECURITY.md`

## 1. Escopo

### Dentro do escopo

- **Pedido de exclusão** da conta pelo titular, no app, com confirmação por senha e **carência de 7 dias** para desistir.
- **Anonimização** por job ao fim da carência: dados pessoais da conta e dos cadastros de cliente são anonimizados; o histórico de agendamentos e o financeiro permanecem sem identificar a pessoa.
- **Exportação dos dados do titular** (cópia em formato legível por máquina), pedida no app.
- Registro do pedido, da desistência e da execução; revogação de sessões na anonimização.
- Tela "Privacidade e dados" no app, ligada ao perfil (0034).

### Fora do escopo

- Perfil e preferências → 0034 e 0032.
- Política de privacidade e termos finais (texto jurídico) → 0042 (preparo das lojas) e validação jurídica.
- Exclusão feita pelo administrador em nome do cliente → backlog.
- Retenção e base legal por finalidade (documentadas em `COMPLIANCE.md`) → pendência de documentação, sem tela.
- Notificação do incidente de segurança → processo, não funcionalidade.

## 2. Contexto

A LGPD é obrigatória desde o início. O ADR 0014 decidiu **anonimizar** no pedido de exclusão e **manter** o histórico e o financeiro. O pedido de exclusão e anonimização estava no backlog da Fase 1 (0003 e 0009); ele entra agora porque o app é o canal natural do titular.

O responsável decidiu uma **carência de 7 dias**: o pedido não anonimiza na hora, o titular pode desistir entrando de novo, e um job executa ao fim do prazo. A **exportação** entrega ao titular uma cópia dos seus dados. O **prazo e a base legal por finalidade** (`COMPLIANCE.md`) devem ser validados com profissional jurídico.

Decisões compartilhadas: dados pessoais fora de logs; auditoria; eventos por tabela e job; RLS; texto de aviso claro, em pt-BR.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Titular de dados (cliente e demais papéis com conta) |
| Decisão ou ação que muda | A pessoa controla seus dados: pede cópia e pede exclusão |
| Resultado esperado | Anonimização correta, sem quebrar o histórico, com chance de desistir |
| Métrica de sucesso | Após a carência, nenhum dado identificável da pessoa permanece, e o histórico financeiro segue consistente |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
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

## 5. Fluxos e estados

- **Exclusão:** Em carência → (7 dias) → Executado; ou Em carência → Cancelado (desistência). Falha de execução é repetida sem duplicar efeitos.
- **Caminho feliz da exportação:** pedir → job gera o arquivo → o titular baixa ou compartilha pelo app.
- **Vazio:** sem pedidos, a tela mostra as duas ações.
- **Carregando:** botões bloqueados durante o envio; geração da exportação mostra "em preparo".
- **Erro:** senha incorreta, administrador único (409), assinatura ativa ou suspensa ou cobrança em aberto (409, R11), falha de geração (repetida), sem rede.
- **Sucesso parcial:** a anonimização é transacional por barbearia; se uma falhar, o job repete as demais sem duplicar.
- **Cancelamento/retry:** repetir pedido de exclusão com um já Em carência é idempotente; novo pedido de exportação com outro em preparo ou ainda válido devolve o mesmo pedido.

## 6. Acceptance Criteria

- [ ] Given um pedido de exclusão, When passam 7 dias, Then a conta e os cadastros de cliente estão anonimizados e o histórico permanece sem identificar a pessoa.
- [ ] Given um pedido Em carência, When o titular desiste, Then a conta segue intacta.
- [ ] Given a anonimização, When consulta a pessoa antiga na agenda administrativa, Then aparece "Titular anonimizado".
- [ ] Given a exportação, When concluída, Then o arquivo contém somente dados do titular.
- [ ] Given o único administrador de uma barbearia, When pede exclusão, Then é orientado a transferir a administração.
- [ ] Given assinatura Ativa ou cobrança em aberto, When o titular pede a exclusão, Then recebe 409 com a orientação e, regularizado o que bloqueava, o pedido é aceito.
- [ ] Given o E2E (Playwright, API) e testes de componente no app, When rodam, Then cobrem pedido, bloqueio por assinatura ou cobrança, desistência, execução e exportação.

## 7. O que fazer

1. Modelar o pedido de exclusão, o de exportação e o registro, com RLS e migrations; definir o que é "dado pessoal" por tabela (mapa de anonimização) em `DATA.md`.
2. Implementar o domínio e os jobs (carência, anonimização, exportação) com TDD, de forma idempotente.
3. Implementar endpoints (`/v1/titular/exclusao`, `/v1/titular/exportacao`) e a tela do app.
4. Escrever testes unitários, de integração (anonimização completa, histórico preservado, RLS) e E2E; atualizar `COMPLIANCE.md` e `API.md`.

## 8. O que não fazer

- Não apagar registros de histórico ou financeiros (anonimizar, não excluir).
- Não anonimizar antes do fim da carência.
- Não incluir dados de outras pessoas na exportação.
- Não manter o arquivo de exportação além de 24 horas nem servi-lo a outra conta; não logá-lo.
- Não registrar dados pessoais em log nem na auditoria.
- Não tratar o texto de aviso como parecer jurídico.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0003 e 0009 (contas e clientes), 0034 (perfil) | Executar depois delas e da Fase 3; usa também contratos já entregues antes pela ordem do mapa: agendamentos (0011), assinaturas (0023) e dispositivos de push (0033) |
| Risco | Dado pessoal esquecido em uma tabela | Mapa de anonimização em `DATA.md` e teste que percorre as tabelas |
| Risco | Prazos e base legal sem validação jurídica | Marcar como pendência e validar com profissional |
| Risco | Anonimizar um administrador deixa a barbearia sem gestão | Bloqueio do administrador único (R8) |

## 10. Resultado

- **Comando/verificação:** testes unitários, de integração (varredura das tabelas) e E2E de API com Playwright, mais componente e checklist manual do mobile.
- **Evidência esperada:** testes verdes e uma varredura que prova a ausência de dado pessoal após a execução.
- **Comportamento observável:** o titular pede a cópia dos dados e a exclusão no app, com chance de desistir em 7 dias.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): carência de 7 dias com anonimização por job; histórico mantido sem identificar | regra | — | Bruno Lucildo |
| Validação jurídica do prazo, da base legal e dos textos | conformidade | Não (pendência de documentação) | Bruno Lucildo |
| Premissa: agendamentos futuros são cancelados ao executar (a assinatura e as cobranças em aberto já foram regularizadas pelo R11) | regra | Não | Bruno Lucildo |
| Premissa: a exportação é um arquivo JSON gerado sob demanda e compartilhado pelo app, disponível por 24 horas | formato | Não | Bruno Lucildo |
| Premissa: o aviso de que o login durante a carência não cancela o pedido sozinho | experiência | Não | Bruno Lucildo |
| Decidido (2026-12-22): a exclusão é bloqueada (409 com orientação) enquanto houver assinatura Ativa ou Suspensa ou cobrança em aberto (Pendente ou Vencida); o titular cancela a assinatura e regulariza as cobranças antes de pedir (R11); a anonimização não cancela assinatura nem cobranças | regra financeira e LGPD | — | Bruno Lucildo |
| Pergunta (default sugerido: o bloqueio vale só no pedido; se durante a carência surgir assinatura ou cobrança em aberto, a execução aguarda a regularização com o pedido ainda Em carência e o titular é avisado): bloqueio também na execução | R3 e R11 | Não | Bruno Lucildo |
| Pergunta (default sugerido: o cancelamento direto do cliente, que vale no fim do ciclo pago, mantém a assinatura Ativa e portanto bloqueia o pedido até o fim do ciclo; para sair antes, o administrador cancela com efeito imediato): assinatura com cancelamento já agendado | R11 e 0023 R8 | Não | Bruno Lucildo |
| Decidido (2026-12-22): o barbeiro não exclui a conta pelo app; a exclusão fica bloqueada com 409 e o administrador desativa o profissional | LGPD e agenda | — | Bruno Lucildo |
| Premissa: um pedido de exportação ativo por titular; o arquivo fica acessível só ao titular autenticado por 24 horas e é apagado por job | privacidade | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | Estados do pedido de exclusão renomeados (Em carência, Executado, Cancelado) para não colidir com o status "Agendado" do agendamento; R1 com limite de tentativas da 0003; R2 com critério do login sem confirmação; R3 com e-mail do cliente e textos livres (0009 não tem "observações"); R9 com estados da exportação; exportação idempotente e sem retenção além de 24 horas; perguntas novas (cobranças em aberto, conta de barbeiro) | Vocabulário; Must sem critério; campo inexistente e dado pessoal esquecido; força bruta na confirmação por senha; lacunas de LGPD |
| 2026-12-22 | Exclusão de conta de barbeiro decidida: bloqueada com 409 | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | **R11 novo (Must)**: exclusão bloqueada (409) com assinatura Ativa ou Suspensa ou cobrança Pendente ou Vencida; R5 sem o cancelamento da assinatura; §5, critério e §11 (pergunta financeira decidida; 2 perguntas novas sobre a execução e o cancelamento direto) | Decisão do responsável no quiz das perguntas abertas |
