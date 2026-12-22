# 0038 — Administrador no app: pendências e financeiro básico

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-admin-pendencias
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0017, 0023, 0026 e 0037; `.docs/BUSINESS.md` §6.4

## 1. Escopo

### Dentro do escopo

- Tela "Pendências" do administrador no app, com:
  - **solicitações de reagendamento** pendentes: aprovar ou recusar;
  - **solicitações de alteração de plano** pendentes: aprovar ou recusar;
  - **inadimplentes**: lista com valor em aberto, vencimento e dias em atraso;
  - **registro de pagamento manual** de mensalidade.
- Contador de pendências na navegação e atualização ao vivo.

### Fora do escopo

- Regras de reagendamento, alteração de plano, cobrança e inadimplência → 0017, 0023, 0022 e 0025.
- Relatórios, filtros avançados e histórico completo de cobranças → web (0026 e 0027).
- Agenda e dashboard no app → 0037.
- Suspender, cancelar ou reativar assinaturas pelo app → web (0023).
- Notificações dirigidas ao administrador → backlog.

## 2. Contexto

O administrador pode agir pelo app nas **decisões que dependem dele**: aprovar ou recusar os pedidos dos clientes e regularizar quem está em atraso. As regras já existem nas specs de origem: aprovar um reagendamento revalida o novo horário (0017), alterar o plano vale no próximo ciclo (0023), e o registro manual segue a 0022 e a tela da 0026.

Ações **irreversíveis ou de dinheiro** exigem **confirmação explícita** e geram auditoria. O app não calcula nada: mostra o que a API devolve e envia a decisão.

Decisões compartilhadas: dados pessoais fora de logs; CPF não aparece (mascarado ou ausente); RLS; estados vazio, carregando e erro; testes de componente no mobile.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O administrador resolve pendências sem esperar chegar ao computador |
| Resultado esperado | Decisões rápidas, seguras e rastreáveis |
| Métrica de sucesso | Uma solicitação aprovada pelo app muda o agendamento, visto na web |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | A tela "Pendências" lista as solicitações de reagendamento e de alteração de plano pendentes, em uma ordem única e estável (premissa da seção 11), com o contador na navegação | Must | Given 3 pendentes, When abre o app, Then o contador mostra 3 e a lista segue a ordem da premissa; Given uma solicitação de reagendamento que ficou Encerrada (0017 R13), When abre ou reconsulta, Then ela sai da lista e do contador |
| R2 | O administrador aprova ou recusa uma solicitação de reagendamento, com motivo opcional na recusa, e vê o resultado (inclusive o conflito 409 da aprovação) | Must | Given o novo horário ocupado, When aprova, Then vê "horário indisponível" e a solicitação permanece pendente; Given uma solicitação Encerrada por outra sessão, When aprova ou recusa, Then recebe 409, vê que foi encerrada e a lista é reconsultada |
| R3 | O administrador aprova ou recusa uma solicitação de alteração de plano, com motivo opcional na recusa | Must | Given uma solicitação, When aprova, Then o app mostra que a troca vale no próximo ciclo |
| R4 | A lista de inadimplentes mostra cliente (nome), valor em aberto, vencimento mais antigo e dias em atraso, sem CPF | Must | Given dois inadimplentes, When abre, Then os vê com valor e dias de atraso |
| R5 | O administrador registra pagamento manual de uma cobrança em aberto informando forma e data, com confirmação explícita | Must | Given cobrança Vencida, When registra, Then fica Paga e o cliente sai da lista |
| R6 | Toda decisão e registro geram auditoria sem dados pessoais; repetir a mesma ação é idempotente | Must | Given duas aprovações iguais, When ocorrem, Then há um único efeito e um único registro |
| R7 | Somente administradores veem e usam estas telas e endpoints | Must | Given um barbeiro, When chama o endpoint, Then recebe 403 |
| R8 | As listas e o contador se atualizam ao vivo e reconsultam ao reconectar | Should | Given a tela aberta, When um cliente solicita reagendamento, Then a lista e o contador atualizam |
| R9 | Dados isolados por barbearia com RLS; estados vazio, carregando e erro; acessibilidade AA; nenhum dado pessoal em log do app | Must | Given nenhuma pendência, When abre, Then vê o estado vazio |

## 5. Fluxos e estados

- **Caminho feliz:** abrir "Pendências" → abrir uma solicitação → aprovar ou recusar → ver o resultado.
- **Vazio:** sem pendências e sem inadimplentes, estados vazios separados.
- **Carregando:** esqueletos; botões bloqueados durante o envio.
- **Erro:** conflito na aprovação (409), solicitação já decidida por outra sessão (409), cobrança já paga (409), sem permissão (403), sem rede ou tempo esgotado: o app não presume o resultado, reconsulta o estado e só repete a ação com a mesma chave de idempotência.
- **Sucesso parcial:** não se aplica.
- **Cancelamento/retry:** decisões e registros repetidos são idempotentes; confirmação antes de enviar.

## 6. Acceptance Criteria

- [ ] Given uma solicitação de reagendamento, When o administrador aprova pelo app, Then o agendamento muda de horário e o antigo é liberado.
- [ ] Given o novo horário ocupado, When aprova, Then a aprovação falha com mensagem clara e nada muda.
- [ ] Given uma cobrança vencida, When registra o pagamento pelo app, Then o cliente sai da lista de inadimplentes.
- [ ] Given um barbeiro, When chama os endpoints, Then é recusado.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile é executado.

## 7. O que fazer

1. Criar a tela "Pendências" e o contador na navegação do administrador (0037).
2. Consumir os endpoints de solicitações (0017 e 0023), inadimplentes (0026) e registro manual (0022), com chave de idempotência e confirmação.
3. Integrar o fluxo ao vivo da 0013.
4. Garantir permissões, auditoria e ausência de dados sensíveis.
5. Escrever testes de componente e de integração (papéis, conflitos) e executar o checklist manual.

## 8. O que não fazer

- Não reimplementar as regras de aprovação ou de cobrança.
- Não incluir CPF nem outros dados sensíveis.
- Não permitir suspender ou cancelar assinaturas.
- Não incluir E2E nativo além do definido na 0041.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0017, 0023, 0026 e 0037 | Executar depois delas |
| Risco | Registrar pagamento no cliente errado | Confirmação que repete nome e valor |
| Risco | Decisão concorrente com a web | Respostas 409 tratadas e reconsulta |

## 10. Resultado

- **Comando/verificação:** testes de componente, de integração de papéis e checklist manual do mobile com evidência.
- **Evidência esperada:** testes verdes e evidência manual sem dados pessoais.
- **Comportamento observável:** o administrador decide solicitações e regulariza inadimplentes pelo app.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): o administrador aprova ou recusa solicitações e vê inadimplentes com registro manual pelo app | escopo | — | Bruno Lucildo |
| Decidido (2026-12-22): a solicitação de reagendamento cujo agendamento foi cancelado ou teve horário ou profissional alterados é Encerrada automaticamente (0017 R13) e sai da lista e do contador | lista e contador | — | Bruno Lucildo |
| Decidido (2026-12-22): a lista de inadimplentes segue a definição "além da tolerância" (0025 e 0026 R4) e inclui clientes de assinatura já Cancelada que mantêm cobrança Vencida além da tolerância | lista | — | Bruno Lucildo |
| Premissa: as formas de pagamento manual são as mesmas da web (0022) | consistência | Não | Bruno Lucildo |
| Premissa: o contador conta solicitações pendentes, não inadimplentes | experiência | Não | Bruno Lucildo |
| Premissa (a confirmar): as solicitações aparecem da mais antiga para a mais recente, pela data do pedido (o texto original dizia "horário original ou data do pedido") | experiência | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R1 e R2: critérios para a solicitação Encerrada (sai da lista e do contador; decisão sobre ela recebe 409); R4 sem mudança de texto: a lista de inadimplentes passa a incluir cobrança Vencida de assinatura cancelada (0026 R10); §11 com as duas decisões | Decisão do responsável no quiz das perguntas abertas |
| 2026-12-22 | R1 sem a alternativa "ou" na ordenação (virou premissa a confirmar); caminho de falha por rede e tempo esgotado com mesma chave de idempotência | Critério ambíguo; integração sem tratamento de timeout |
