# Plano — Estimativa de comissão e fechamento mensal

- **Status:** rascunho
- **Slug:** comissao-estimativa-fechamento
- **Spec:** `.specs/0030-comissao-estimativa-fechamento.md`
- **Data:** 2026-12-22
- **Fase:** 3 — Planos e financeiro
- **Branch sugerida:** feat/0030-comissao-estimativa-fechamento
- **Depende de (planos):** `.plans/0019-atendimento-status-plan.md`, `.plans/0022-pagamentos-gateway-plan.md`, `.plans/0024-assinaturas-utilizacao-plan.md`, `.plans/0029-comissao-configuracao-plan.md` (e `.plans/0010-app-esqueleto-login-plan.md` para a tela do barbeiro)
- **Bloqueios herdados da spec:** nenhum próprio (a pergunta bloqueante do ajuste por plano foi decidida em 2026-12-22). Herda da 0022 a condição bloqueante do Mercado Pago: a base do rateio (cobranças Pagas) só é exercitada com o adaptador falso/registro manual até a resposta.

## Contexto
O sistema não conhece o pagamento de serviços avulsos (só a assinatura é cobrada). O responsável quer mostrar ao administrador e ao barbeiro a estimativa de comissão do mês e permitir o fechamento mensal (ADR 0013). Nada implementado; depende do evento "atendimento concluído" (0019), das mensalidades confirmadas (0022), dos atendimentos por plano (0024) e dos percentuais (0029).

## Objetivo
Cada atendimento concluído alimenta, por job idempotente, a estimativa do mês do barbeiro (avulso: preço × percentual; plano: rateio da mensalidade); o administrador fecha o mês e atendimentos concluídos depois do fechamento entram como ajuste no mês aberto seguinte, sem alterar o mês fechado.

## Não-objetivos
Configuração de percentuais (0029); pagamento efetivo, folha, recibos e nota fiscal; comissão sobre pagamento de avulso; despesas e caixa (Fase 5); exportação do fechamento (backlog); ponto flutuante; recalcular meses fechados.

## Usuários e permissões
Administrador vê todos os barbeiros e fecha o mês (web). Barbeiro vê **só a própria** estimativa (app); a de outro → 403. Cliente sem acesso. Mês fechado é somente leitura. RLS por `tenant_id`; auditoria do fechamento sem dados pessoais.

## Fluxos e estados
- Feliz: barbeiro conclui → job calcula → estimativa atualiza → fim do mês o administrador fecha.
- Vazio: total zero com explicação; mês sem atendimento por plano mostra "sem rateio".
- Carregando: esqueleto; botão de fechar bloqueado no envio.
- Erro: sem percentual → lançamento "sem comissão definida" (valor 0, não recalculado depois); mês já fechado → 409 (fechar de novo é idempotente); 403.
- Parcial: cada atendimento em transação própria; fechamento atômico para todos os barbeiros do mês.
- Retry: o job repete sem duplicar (idempotência por agendamento).

## Requisitos
| ID  | Requisito | Prioridade (Must/Should/Could/Won't) | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Ao concluir um atendimento avulso, cada item gera comissão igual ao preço do item (snapshot do agendamento) × percentual efetivo vigente, arredondado half-up em centavos | Must | Given corte de R$ 50,00 e 40%, When conclui, Then a comissão é R$ 20,00; Given R$ 33,33 e 40%, Then R$ 13,33 |
| R2 | O percentual usado é copiado no momento da conclusão; alterações posteriores (0029) não mudam a comissão já calculada | Must | Given percentual alterado depois, When consulta o atendimento, Then o valor calculado permanece; Given barbeiro sem percentual na conclusão, When consulta, Then o lançamento fica "sem comissão definida" (valor zero) e não é recalculado quando o percentual for definido |
| R3 | Atendimentos por plano não geram comissão individual e entram na contagem do rateio do mês do barbeiro | Must | Given um atendimento por plano, When conclui, Then não há comissão individual e a contagem do barbeiro aumenta em um |
| R4 | A mensalidade a ratear do mês é a soma das cobranças Pagas com confirmação no mês; é dividida entre os barbeiros em proporção aos atendimentos por plano concluídos; cada parte × percentual base do barbeiro, half-up | Must | Given R$ 300,00, barbeiro A com 2 atendimentos e B com 1, A e B com 40%, When calcula, Then A recebe R$ 80,00 e B, R$ 40,00 |
| R5 | Sem atendimentos por plano no mês, a mensalidade não é rateada e a tela mostra que não há rateio | Must | Given mês sem atendimento por plano, When consulta, Then o rateio é zero e há a explicação |
| R6 | A estimativa do mês por barbeiro mostra avulso, rateio, ajustes e total, com detalhe por atendimento | Must | Given um mês com atendimentos, When abre o detalhe, Then cada linha tem serviço, valor, percentual e comissão |
| R7 | O cálculo é idempotente por agendamento: o mesmo evento processado duas vezes gera uma única comissão | Must | Given o evento repetido, When o job processa, Then não há duplicidade |
| R8 | O administrador fecha o mês marcando "pago"; o fechamento congela os valores por barbeiro e registra autor e instante | Must | Given mês aberto, When o administrador fecha, Then o mês fica Pago e os valores não mudam mais |
| R9 | Atendimento concluído após o fechamento do seu mês (o mês da data do atendimento, no fuso da barbearia) gera um ajuste no mês aberto seguinte, identificado como ajuste de mês anterior | Must | Given mês fechado, When um atendimento daquele mês conclui depois, Then o ajuste aparece no mês seguinte |
| R10 | O administrador vê todos os barbeiros; o barbeiro vê apenas a própria estimativa no app; mês fechado é somente leitura | Must | Given o barbeiro A, When consulta a estimativa do B, Then recebe 403 |
| R11 | Dados isolados por barbearia com RLS; o fechamento gera auditoria sem dados pessoais | Must | Given duas barbearias, When cada uma consulta, Then não vê a outra |
| R12 | Telas na web (administrador) e no app (barbeiro) com estados vazio, carregando e erro; a tela do barbeiro avisa que é uma estimativa | Should | Given mês sem atendimentos, When abre, Then vê o estado vazio e o aviso de estimativa |

## Contratos de dados
- `comissao_lancamento` (tenant_id, agendamento_id único, item/serviço, profissional_id, tipo avulso|plano|ajuste, mes_referencia, preco_centavos, percentual_centesimos copiado, comissao_centavos, situação "calculada|sem comissão definida", mes_origem para ajuste). `comissao_rateio` (tenant_id, mes, pool_centavos, atendimentos_total, valor_por_atendimento, por barbeiro: contagem, parte, comissão, diferença de centavos). `comissao_fechamento` (tenant_id, mes único, fechado_por, fechado_em, valores congelados por barbeiro, incluindo o valor por atendimento por plano).
- Fonte de verdade: lançamentos e rateio; leitura de cobranças Pagas (pool) e atendimentos por plano **só por contratos públicos** de `pagamentos` e `assinaturas`. Dinheiro em centavos inteiros; arredondamento **half-up por parte**. Mês do atendimento = data do atendimento no fuso da barbearia; mês da mensalidade = confirmação do pagamento.
- PII: nenhuma (ids). Retenção: histórico financeiro não é apagado (ADR 0014: anonimização do titular não altera estes registros).

## Integrações
Interna: evento "atendimento concluído" (0019) na tabela de eventos transacional, consumido por job pg-boss (ADR 0008), com repetição em falha e consumidor idempotente (chave = agendamento). Sem integração externa. Falha do job nunca desfaz a conclusão do atendimento (ARCHITECTURE §5.4).

## Decisões e premissas
- Decisões (spec/ADR 0013): rateio sobre mensalidades confirmadas no mês; sem atendimento por plano nada a ratear; half-up em cada parte; ajuste no mês aberto seguinte; ajuste de atendimento por plano usa o valor por atendimento **congelado no fechamento do mês original**.
- Premissa (spec): um pool por barbearia por mês, rateado entre todos os barbeiros; no rateio vale o percentual base (exceção só no avulso); fechamento é um marcador por mês para a barbearia.
- Premissa conservadora (pergunta não bloqueante da spec): só meses **já encerrados** (no fuso) podem ser fechados; mês corrente → 409. Impacto: R8; reversível.
- Premissa: se o mês de origem tem pool mas nenhum atendimento por plano, o valor congelado por atendimento é 0 e o ajuste por plano daquele mês vale 0 (a tela explica). Impacto: R5/R9; confirmar com o responsável na validação.
- Premissa: o valor por atendimento = pool ÷ total de atendimentos por plano, truncado/half-up em centavos conforme a matriz de testes; a divisão exata fica no ADR abaixo.
- ADRs a escrever (números a atribuir): (1) cálculo de comissão: pool, valor por atendimento congelado e ajuste (complementa a 0013); (2) idempotência do consumidor do evento de conclusão, se a 0020 ainda não a tiver registrado.
- Dúvida em aberto: nenhuma bloqueante.

## Abordagem
1. Migration Drizzle das três tabelas com RLS (SQL à mão), unicidade por agendamento/item e por mês.
2. Domínio puro (TDD) em `financeiro/domain/comissao`: `Dinheiro` em centavos, arredondamento half-up, cálculo avulso, rateio, ajuste, janela de mês no fuso.
3. Contratos públicos de leitura em `pagamentos` (cobranças Pagas por mês de confirmação) e `assinaturas` (atendimentos por plano por barbeiro/mês), consumidos por `application`.
4. Job consumidor do evento; casos de uso de estimativa do mês e de fechamento; endpoints `/v1/comissoes/estimativas` e `/v1/comissoes/fechamentos`.
5. Tela web do administrador e tela do app para o barbeiro (com aviso de estimativa).
6. Atualizar `BUSINESS.md` §6.5, `DATA.md` (arredondamento deixa de ser A DEFINIR) e `API.md`.

## Fatias de implementação
| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: avulso de ponta a ponta (migration, domínio half-up, job consumidor idempotente, consulta mínima da estimativa do barbeiro) | R1, R2, R7, R11 | Unitário: R$ 50,00×40%=20,00; 33,33×40%=13,33; bordas half-up. Integração: evento duplicado → 1 lançamento; percentual alterado depois não muda o valor; sem percentual → "sem comissão definida"; RLS com dois tenants | pendente |
| 2 | Atendimentos por plano e rateio da mensalidade | R3, R4, R5 | Unitário: R$ 300,00, A=2, B=1, 40% → 80,00 e 40,00; diferença de centavos exibida. Integração: sem atendimento por plano → rateio 0 com explicação; pool só de cobranças confirmadas no mês (borda de virada de mês) | pendente |
| 3 | Estimativa do mês com detalhe por atendimento e permissões | R6, R10 | Integração: soma das linhas = total do mês; barbeiro A lê só o seu (B → 403); admin lê todos. E2E API (Playwright) da estimativa | pendente |
| 4 | Fechamento mensal atômico | R8, R10, R11 | Integração: fecha → valores congelados, autor/instante, auditoria sem PII; refechar é idempotente; mês não encerrado → 409; mês fechado somente leitura | pendente |
| 5 | Ajuste de mês anterior (avulso e por plano) | R9 | Unitário: valor por atendimento congelado. Integração: atendimento concluído após o fechamento → lançamento "ajuste" no mês aberto seguinte, mês fechado inalterado; virada de mês no fuso | pendente |
| 6 | Tela web do administrador (estimativa, detalhe, fechar) | R12, R6, R8 | E2E Playwright (web e API): cálculo, rateio, fechamento, ajuste, estados vazio/erro | pendente |
| 7 | Tela do barbeiro no app (própria estimativa, aviso) | R12, R10 | Componente (mobile; E2E nativo só após 0041): estados vazio/carregando/erro, aviso de estimativa. Manual: checklist mobile `QA.md` §5 | pendente |
| 8 | Documentação das regras | R1–R12 | Revisão: `BUSINESS.md` §6.5, `DATA.md`, `API.md`, ADRs | pendente |

## Arquivos previstos
- `apps/api/src/modules/financeiro/{domain,application,infrastructure,presentation}/comissao/*` — cálculo, job, fechamento, controllers.
- `apps/api/src/modules/pagamentos/**`, `.../assinaturas/**` — apenas contratos públicos de leitura novos.
- `apps/api/drizzle/*` — migration com RLS.
- `apps/web/**` e `apps/mobile/**` — telas; `apps/web/e2e/comissao-fechamento.spec.ts`.
- `.docs/BUSINESS.md`, `.docs/DATA.md`, `.docs/API.md`, `.adrs/*`.

## Testes
- Unitário (TDD): matriz de arredondamento, rateio, ajuste.
- Integração (PostgreSQL real): job, idempotência, RLS, fechamento, virada de mês.
- E2E (Playwright, web e API); componente no app.
- Manual: checklist Web e mobile de `QA.md` §5.

## Riscos e rollback
- Risco: soma das partes difere em centavos. Mitigação: mostrar a diferença no detalhe.
- Risco: mensalidade confirmada depois do fechamento. Regra fixa: entra no mês da confirmação; teste de borda.
- Risco: spec grande (dois papéis). Mitigação: fatias 6 e 7 separadas; se estourar, dividir a tela do barbeiro.
- Como reverter: migration reversível; desligar o job (pg-boss) e remover rotas; lançamentos de meses **fechados** não se apagam (se já em uso, reverter só o código novo e manter as tabelas).

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados com os exemplos numéricos.
- [ ] Gates 1 a 3 de `QA.md` passando (comandos A DEFINIR na 0001).
- [ ] Idempotência e RLS provadas; mês fechado nunca muda.
- [ ] Nenhum float no cálculo; nenhum dado pessoal em log.
- [ ] `BUSINESS.md` §6.5, `DATA.md`, `API.md` e ADRs atualizados; plano com evidências.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; plano em `rascunho` | status | Sim, para sair de rascunho | Responsável / Advisor |
| Comandos dos gates de `QA.md` ainda A DEFINIR (a 0001 os cria) | gates | Sim, até a 0001 | Bruno Lucildo |
| Pode fechar o mês corrente? (adotado: não; só meses encerrados) | R8 | Não | Bruno Lucildo |
| Pool sem atendimento por plano no mês original: ajuste por plano vale 0? | R9 | Não | Bruno Lucildo |
