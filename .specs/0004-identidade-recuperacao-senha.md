# 0004 — Recuperação de senha

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** identidade-recuperacao-senha
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0003; ADR 0006; `.docs/SECURITY.md`, `INTEGRATIONS.md` (Resend)

## 1. Escopo

### Dentro do escopo

- Solicitar a redefinição por e-mail, receber um link com token de uso único e definir uma nova senha.
- Envio de e-mail por uma interface própria, com adaptador de produção (Resend) e adaptador de captura para desenvolvimento e testes.
- Encerramento das sessões ativas após a troca de senha.
- Telas web de "esqueci minha senha" e "definir nova senha".

### Fora do escopo

- Cadastro, login e sessões → 0003.
- Troca de senha por quem já está logado → backlog (não pedida).
- Recuperação de senha dentro do app mobile → backlog.
- Demais e-mails transacionais (agendamento, cobrança) → Fases 2 e 3.
- Domínio de envio verificado e configuração da conta no Resend em produção → backlog (spec de infraestrutura).

## 2. Contexto

A recuperação por e-mail é exigida (`SECURITY.md` §2). O envio usa Resend (decidido), atrás de uma interface para não prender o domínio ao provedor (`INTEGRATIONS.md`). As condições do plano gratuito estão "a conferir" e não são tratadas como fato.

Decisões compartilhadas: dados pessoais nunca em logs (o e-mail não vai em log); mensagens sem enumeração de contas.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Qualquer pessoa com conta |
| Decisão ou ação que muda | Quem esquece a senha recupera o acesso sem ajuda manual |
| Resultado esperado | Redefinição segura, de uso único e com prazo |
| Métrica de sucesso | Fluxo completo coberto por E2E usando o adaptador de captura |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | A solicitação responde sempre com a mesma mensagem, exista ou não a conta | Must | Given e-mail existente ou não, When solicita, Then a mensagem e o status são idênticos e a diferença de tempo fica dentro da tolerância definida na 0003 |
| R2 | O token é aleatório, de uso único, com validade de 1 hora e guardado apenas como hash | Must | Given um token usado ou expirado, When apresentado, Then é recusado |
| R3 | Ao definir a nova senha, a política de senha da 0003 é aplicada e todas as sessões ativas são encerradas | Must | Given a troca concluída, When uma sessão antiga renova, Then é recusada |
| R4 | Um novo pedido invalida os tokens anteriores da mesma conta | Must | Given dois pedidos, When usa o primeiro token, Then é recusado |
| R5 | Solicitações repetidas são limitadas por conta e por origem, pelo mecanismo da 0003, com 3 pedidos por hora por conta | Must | Given excesso de pedidos, When pede de novo, Then recebe limite no formato de erro padrão |
| R6 | O envio passa por uma interface; testes usam adaptador de captura que expõe a mensagem sem envio real | Must | Given o ambiente de teste, When solicita, Then a mensagem fica disponível ao teste e nada é enviado |
| R7 | O e-mail não contém dados além do necessário e o conteúdo não é logado | Must | Given os logs, When inspecionados, Then não há e-mail do usuário, token nem corpo da mensagem |
| R8 | Telas web de solicitação e de nova senha com estados de carregamento, erro e sucesso | Should | Given a web, When percorre o fluxo, Then conclui a redefinição e faz login com a nova senha |

## 5. Fluxos e estados

- **Caminho feliz:** informa o e-mail → recebe o link → define a senha → é levada ao login.
- **Vazio:** não se aplica.
- **Carregando:** envio e confirmação com botões bloqueados durante a requisição.
- **Erro:** token inválido, expirado ou usado → mensagem clara com ação "pedir novo link"; senha fora da política → erro por campo.
- **Sucesso parcial:** falha do provedor de e-mail → o pedido é registrado, a falha é registrada sem dados pessoais e a pessoa pode pedir de novo; a resposta ao usuário continua a mesma.
- **Cancelamento/retry:** o usuário pode pedir novo link a qualquer momento (R4, R5).

## 6. Acceptance Criteria

- [ ] Given uma conta, When pede a redefinição e usa o link, Then troca a senha e consegue logar com ela.
- [ ] Given o mesmo link, When usado de novo, Then é recusado.
- [ ] Given um link expirado, When usado, Then é recusado com orientação para pedir outro.
- [ ] Given a troca, When uma sessão anterior tenta renovar, Then falha.
- [ ] Given um e-mail inexistente, When pede, Then a resposta é igual à de um existente.

## 7. O que fazer

1. Modelar o token de redefinição (hash, validade, uso) e a migration.
2. Implementar domínio e casos de uso de solicitação e de redefinição (TDD).
3. Criar a interface de envio de e-mail, o adaptador Resend e o adaptador de captura.
4. Criar os endpoints e as telas web.
5. Cobrir com testes de integração e E2E.

## 8. O que não fazer

- Não revelar se um e-mail está cadastrado.
- Não guardar o token em claro nem registrá-lo em log.
- Não enviar e-mail real em testes automáticos.
- Não colocar a chave do Resend no repositório.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0003 (conta, sessões, política de senha) | Executar depois da 0003 |
| Dependência | Resend: limites e exigência de domínio do plano gratuito "a conferir" | Adaptador atrás de interface; produção só após conferir as condições |
| Risco | Abuso do endpoint para envio em massa | Limite por conta e por origem (R5) |

## 10. Resultado

- **Comando/verificação:** testes de domínio, integração e E2E com Playwright usando o adaptador de captura.
- **Evidência esperada:** testes verdes cobrindo uso único, expiração e invalidação de sessões.
- **Comportamento observável:** a pessoa redefine a senha pelo link e usa a nova senha.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o link de redefinição vale 1 hora | segurança | — | Bruno Lucildo |
| Remetente e domínio de envio no Resend; condições do plano gratuito | envio real | Não (produção fica para a infraestrutura) | Bruno Lucildo |
| Ferramenta de captura local de e-mail em desenvolvimento | ambiente | Não (adaptador interno no mínimo) | Bruno Lucildo |
| Idioma e texto do e-mail (pt-BR; texto provisório) | comunicação | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | R1, R2 e R5 apontam para os parâmetros e o mecanismo da 0003 | Auditoria do `refine-spec` |
| 2026-12-22 | Decisões do responsável aplicadas (quiz de 2026-12-22); perguntas respondidas marcadas como decididas | Quiz de decisões da Fase 1 |
| 2026-12-22 | Pendências do quiz de 2026-12-22 respondidas | Quiz de pendências da Fase 1 |
