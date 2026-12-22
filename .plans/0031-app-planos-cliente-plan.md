# Plano — Planos no app do cliente

- **Status:** rascunho
- **Slug:** app-planos-cliente
- **Spec:** `.specs/0031-app-planos-cliente.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0031-app-planos-cliente
- **Depende de (planos):** `.plans/0010-app-esqueleto-login-plan.md`, `.plans/0016-app-meus-agendamentos-plan.md`, `.plans/0022-pagamentos-gateway-plan.md`, `.plans/0023-assinaturas-gestao-plan.md`, `.plans/0024-assinaturas-utilizacao-plan.md`, `.plans/0025-inadimplencia-plan.md`
- **Bloqueios herdados da spec:** nenhum próprio. Herda da 0022 a pergunta bloqueante das condições do Mercado Pago; sem resposta, a contratação com cobrança real não é validável (só com o adaptador falso do servidor).

## Contexto
O cliente ainda não tem como conhecer, contratar, pagar, acompanhar e cancelar o plano pelo app. As regras vivem nas specs 0021 a 0025; o app **só exibe** o que a API devolve. Nada implementado.

## Objetivo
No app, o cliente vê os planos, contrata (recebe a cobrança Pix/link e o estado "aguardando pagamento"), acompanha plano atual, saldo, extrato, vencimentos e histórico, cancela e solicita alteração, com atualização ao vivo.

## Não-objetivos
Regras de planos, créditos, cobrança e inadimplência (0021–0025); a opção "usar plano" ao agendar (0024); lista de avisos (0020/0025); push e preferências (Fase 4); pagamento de avulso; processar pagamento ou guardar cartão no app; calcular saldo/valores/datas no app; E2E nativo.

## Usuários e permissões
Somente o cliente autenticado, na barbearia selecionada (`X-Barbearia`); vê só os próprios dados (API devolve 403/404 para alheios). Sem dados de pagamento nem pessoais em log do app.

## Fluxos e estados
- Feliz: planos → escolher → contratar → ver cobrança (Pix copia e cola/link) → pagar fora do app → assinatura Ativa (ao vivo).
- Vazio: sem planos, sem assinatura, sem histórico: mensagem com ação. Carregando: indicador por tela; botões bloqueados com chave de idempotência.
- Erro: plano indisponível, 409 de assinatura duplicada, gateway indisponível (mensagem e nova tentativa), sem rede.
- Parcial: contratação cria assinatura + cobrança juntas (servidor); falha desfaz as duas.
- Retry: repetir contratação com a mesma chave não duplica; repetir cancelamento é idempotente; ao voltar do link externo, reconsulta.

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O cliente vê os planos disponíveis com nome, valor mensal, serviços incluídos com quantidades, regra de créditos e benefícios em texto | Must | Given dois planos disponíveis, When abre "Planos", Then vê os dois com os detalhes |
| R2 | O cliente contrata um plano; o app mostra a cobrança gerada (Pix ou link) e o estado "aguardando pagamento" | Must | Given um plano, When confirma a contratação, Then vê os dados de pagamento e o estado Pendente |
| R3 | Com assinatura Pendente, Ativa ou Suspensa, o app não permite contratar outro plano; orienta a solicitar alteração (Ativa ou Suspensa) ou a pagar ou cancelar a atual (Pendente, conforme pergunta da 0023 §11) | Must | Given assinatura Ativa, When tenta contratar, Then vê a orientação; Given assinatura Pendente, When tenta contratar, Then vê a cobrança em aberto e a opção de cancelar |
| R4 | O app mostra o plano atual, estado, próximo vencimento, saldo por serviço e extrato de utilização | Must | Given uma assinatura Ativa, When abre "Meu plano", Then vê saldo e vencimento corretos |
| R5 | O app mostra a cobrança em aberto com os dados de pagamento e o histórico de pagamentos | Must | Given cobrança Vencida, When abre, Then a vê destacada com como pagar |
| R6 | O cliente cancela a assinatura com confirmação, ciente de que vale no fim do ciclo pago | Must | Given assinatura Ativa, When cancela, Then o app mostra a data em que termina |
| R7 | O cliente solicita a alteração de plano escolhendo o novo plano, e acompanha o estado (pendente, aprovada, recusada) | Must | Given uma solicitação, When abre o plano, Then vê o estado e, se recusada, o motivo |
| R8 | A tela inicial do app mostra o plano atual resumido (nome, saldo e vencimento), ou a chamada para conhecer os planos | Should | Given assinatura Ativa, When abre o app, Then vê o resumo no início |
| R9 | As telas se atualizam ao vivo (pagamento confirmado, suspensão, mudanças), pelo fluxo SSE já usado nas telas do cliente (0016), e reconsultam ao reconectar | Should | Given a tela aberta, When o pagamento é confirmado, Then o estado muda para Ativa |
| R10 | Estados vazio, carregando e erro; tema claro e escuro; rótulos de acessibilidade | Should | Given nenhum plano disponível, When abre "Planos", Then vê o estado vazio |
| R11 | Dados de pagamento e dados pessoais nunca aparecem em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados de pagamento nem pessoais |

## Contratos de dados
Somente consumo do cliente gerado (OpenAPI, ADR 0011): planos (0021), assinatura/solicitação (0023), saldo/extrato (0024), cobranças (0022/0025). Estado local: cache em memória por tela e a chave de idempotência por tentativa de contratação (UUID gerado no app). Nada sensível persistido no aparelho além dos tokens da 0010. Sem retenção própria.

## Integrações
- API Corteo via cliente gerado, com `Idempotency-Key` (nome do cabeçalho conforme a 0022/0023; confirmar) na contratação.
- SSE (mesmo fluxo da 0016; biblioteca de SSE no React Native e autenticação do fluxo ainda A DEFINIR em `API.md` §5; usar o que os planos da 0013/0016 definirem): reconsulta ao reconectar.
- Link/Pix do gateway aberto no navegador/área de transferência do sistema; falha → mensagem e nova tentativa; o app nunca fala com o Mercado Pago.

## Decisões e premissas
- Decisão (spec): cancelamento direto vale no fim do ciclo pago; alteração é solicitada e decidida pelo administrador.
- Premissa (spec): pagamento fora do app; chave de idempotência gerada por tentativa; motivo da recusa é o opcional da 0023 R6 (sem motivo, mostra só "recusada"); cancelamento sem motivo obrigatório.
- Premissa: assinatura Pendente mostra a cobrança em aberto e a opção de cancelar (R3), conforme a pergunta da 0023 §11; ajustar se a 0023 decidir diferente.
- Premissa: Pix/link expirado (pergunta da 0022 §11) mostra "cobrança expirada" e orienta falar com a barbearia até a 0022 decidir. Impacto: R5; reversível.
- Premissa: ferramenta de teste de componente do mobile é a escolhida na 0010 (executor A DEFINIR em TESTING §4); E2E nativo só na 0041.
- ADRs a escrever: nenhum previsto.
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Criar a navegação (aba/menu "Planos" e "Meu plano") sobre a navegação do cliente da 0016.
2. Telas e hooks de dados com o cliente gerado, separados em `features/planos` do app (estrutura de pastas do mobile A DEFINIR em DEVELOPMENT §4).
3. Fluxo de contratação com chave de idempotência por tentativa e tela de cobrança.
4. Telas "Meu plano" (saldo/extrato), cobrança em aberto e histórico, cancelar e solicitar alteração.
5. Resumo do plano na tela inicial e assinatura do SSE com reconsulta.
6. Estados, tema claro/escuro, rótulos de acessibilidade; checklist manual Android/iOS.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: tela "Planos" (lista com detalhes, estados vazio/carregando/erro) | R1, R10 | Componente: dois planos com nome, valor, serviços e quantidades, regra de créditos e benefícios; vazio; erro com retry. Manual: Android/iOS | pendente |
| 2 | Contratar e mostrar a cobrança (Pix/link, "aguardando pagamento"), com idempotência e bloqueio de segunda assinatura | R2, R3, R11 | Componente: confirmação → dados de pagamento e estado Pendente; mesma chave após falha de rede não duplica; assinatura Ativa mostra orientação; Pendente mostra cobrança e cancelar; 409 tratado. Verificação: logs sem dados de pagamento | pendente |
| 3 | "Meu plano": estado, vencimento, saldo por serviço e extrato | R4 | Componente: assinatura Ativa mostra saldo e vencimento vindos da API (sem cálculo local); extrato paginado | pendente |
| 4 | Cobrança em aberto e histórico de pagamentos | R5 | Componente: Vencida destacada com como pagar; histórico paginado; Pix expirado (premissa) | pendente |
| 5 | Cancelar assinatura e solicitar alteração de plano | R6, R7 | Componente: confirmação mostra data de término e assinatura segue ativa; cancelamento repetido idempotente; solicitação com estados pendente/aprovada/recusada e motivo opcional | pendente |
| 6 | Resumo na tela inicial e atualização ao vivo | R8, R9 | Componente: resumo (nome, saldo, vencimento) ou chamada para planos; evento SSE de pagamento confirmado muda para Ativa sem recarregar; reconsulta ao reconectar | pendente |
| 7 | Acabamento: tema, acessibilidade, logs e checklist manual | R10, R11 | Componente: rótulos de acessibilidade, temas; checklist mobile de `QA.md` §5 em Android e iOS (evidência no modelo §7, sem dados de pagamento/pessoais) | pendente |

## Arquivos previstos
- `apps/mobile/**` (telas e hooks de planos, contratação, meu plano, cobrança, resumo da tela inicial) — estrutura A DEFINIR.
- `apps/mobile/**/__tests__/*` — testes de componente.
- `packages/*` (cliente gerado) — apenas regeneração, sem edição manual.
- `.docs/QA.md`: nenhuma alteração, só evidências anexadas ao relatório.

## Testes
- Unitário: formatação de moeda e datas recebidas (sem regra de negócio).
- Integração: contrato — o cliente gerado compila contra o OpenAPI vigente (ferramenta de contrato A DEFINIR em TESTING §6).
- E2E: nativo fora de escopo (decisão registrada; 0041 decide a ferramenta); a contratação ponta a ponta no servidor é coberta por Playwright de API nas 0023/0022.
- Manual: checklist mobile de `QA.md` §5 em Android e iOS (iOS pode ficar como limitação registrada, risco da spec).

## Riscos e rollback
- Risco: abrir link externo e voltar. Mitigação: reconsulta ao voltar e confirmação ao vivo.
- Risco: iOS indisponível para verificação. Mitigação: registrar a limitação, testar Android/simulador.
- Risco: spec grande. Mitigação: fatias independentes; dividir tela de contratação se estourar.
- Como reverter: só app (sem migration): revert do PR e esconder a entrada de navegação; a API permanece intacta.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001); suíte de componente verde.
- [ ] Checklist manual Android e iOS executado, com evidência sem dados pessoais/pagamento (ou limitação registrada).
- [ ] Nenhum cálculo de saldo/valor no app; nenhum dado de pagamento em log.
- [ ] Plano atualizado com evidências.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Condições do Mercado Pago (0022): sem resposta, validação real da cobrança fica pendente | fatias 2 e 4 em produção | Sim (herdada da 0022) | Bruno Lucildo |
| Pix/link expirado: comportamento do app (premissa acima) | R5 | Não | Bruno Lucildo |
