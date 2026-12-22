# 0028 — Dashboard administrativo

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** dashboard-administrativo
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-3-planos-financeiro-breakdown.md`; depende de 0014, 0026 e 0027; `.docs/DESIGN.md`

## 1. Escopo

### Dentro do escopo

- Tela inicial do administrador na web com **indicadores**, cada um navegando para a listagem correspondente:
  - agendamentos do dia e próximos agendamentos;
  - atendimentos concluídos;
  - cancelamentos e ausências;
  - clientes cadastrados e profissionais ativos;
  - assinaturas ativas e inadimplentes;
  - faturamento mensal, receita recorrente mensal e valores pendentes de recebimento.
- Atualização ao vivo dos indicadores de agenda.

### Fora do escopo

- Relatórios detalhados e filtros de período → 0027.
- Listagens de cobranças e inadimplentes → 0026; agenda → 0014.
- Dashboard do barbeiro e do cliente → não pedidos (o app tem as telas das Fases 1 e 2).
- Gráficos avançados e painéis personalizáveis → Fase 5 (painéis avançados).
- Metas e comparações com outras barbearias → não pedidas.

## 2. Contexto

O dashboard foi adiado da Fase 2 porque metade dos indicadores depende de planos e pagamentos. Agora ele **reúne** números que as outras specs já calculam: não cria regra de negócio nova. Cada indicador reutiliza a mesma consulta da tela de origem, para que o número do dashboard e o da listagem nunca divirjam.

Decisões compartilhadas: dinheiro em centavos; fuso da barbearia; SSE da agenda (0013, usado pela 0014) para atualizar a agenda; somente administrador; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Administrador |
| Decisão ou ação que muda | O administrador vê, ao abrir o sistema, como está o dia e o mês |
| Resultado esperado | Panorama correto e navegável, sem precisar abrir várias telas |
| Métrica de sucesso | Cada número do dashboard coincide com a listagem para a qual ele leva |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Mostra os agendamentos do dia e os próximos (próximas horas) com atalho para a agenda do dia | Must | Given agendamentos hoje, When abre, Then a contagem e a lista curta batem com a agenda |
| R2 | Mostra atendimentos concluídos, cancelamentos e "Cliente ausente" do dia e do mês (data do atendimento, fuso da barbearia) | Must | Given um cancelamento hoje, When abre, Then a contagem de cancelamentos o inclui |
| R3 | Mostra clientes cadastrados e profissionais ativos, com atalho para as listagens | Must | Given um profissional desativado, When abre, Then ele não entra na contagem de ativos |
| R4 | Mostra assinaturas ativas e inadimplentes, com atalho para as listagens; "inadimplentes" usa a mesma definição e a mesma consulta da lista de inadimplentes da 0026 (clientes com cobrança Vencida além da tolerância) | Must | Given um cliente com cobrança Vencida além da tolerância, When abre, Then entra em inadimplentes e o total é o da lista da 0026; Given uma assinatura suspensa por atraso, Then o cliente dela está entre os inadimplentes (a suspensão por atraso só ocorre após a tolerância) |
| R5 | Mostra faturamento mensal, receita recorrente mensal e valores pendentes de recebimento do mês atual | Must | Given pagamentos do mês, When abre, Then os valores coincidem com os da 0027 |
| R6 | Cada indicador leva à listagem ou ao relatório correspondente já filtrado | Must | Given o indicador "vencidas", When clica, Then abre a lista de cobranças vencidas |
| R7 | Os indicadores de agenda se atualizam ao vivo pelo fluxo SSE da agenda (herdado da 0014) | Should | Given o dashboard aberto, When um agendamento é criado, Then a contagem do dia atualiza |
| R8 | Somente administradores acessam; dados isolados por barbearia | Must | Given um barbeiro, When abre o endereço do dashboard, Then recebe 403 |
| R9 | Cada bloco carrega de forma independente e falha sem derrubar os demais; estados vazio, carregando e erro | Should | Given falha em um bloco, When abre, Then os outros aparecem e o bloco mostra "Tentar novamente" |
| R10 | Responsivo e acessível (AA): valores com rótulo textual, não só cor | Should | Given leitor de tela, When navega, Then cada indicador tem nome e valor |

## 5. Fluxos e estados

- **Caminho feliz:** o administrador entra → vê o panorama → clica num indicador → chega à lista correspondente.
- **Vazio:** barbearia nova mostra zeros e atalhos para os primeiros cadastros.
- **Carregando:** esqueletos por bloco.
- **Erro:** falha por bloco com nova tentativa; perda do fluxo ao vivo mostra aviso discreto.
- **Sucesso parcial:** blocos independentes.
- **Cancelamento/retry:** recarga manual e reconsulta ao reconectar.

## 6. Acceptance Criteria

- [ ] Given dados conhecidos, When o administrador abre o dashboard, Then cada indicador mostra o número esperado.
- [ ] Given um indicador, When clica, Then a listagem aberta tem o mesmo total.
- [ ] Given o dashboard aberto, When um agendamento é criado por outra sessão, Then a contagem do dia atualiza.
- [ ] Given um barbeiro, When tenta acessar, Then é recusado.
- [ ] Given dois tenants, When cada um abre, Then vê só os próprios números.
- [ ] Given o E2E (Playwright), When roda, Then cobre os indicadores, a navegação e o ao vivo.

## 7. O que fazer

1. Criar o endpoint agregador por bloco (`/v1/dashboard/...`), reutilizando as consultas das specs de origem.
2. Criar a tela inicial na web com os blocos, os atalhos e o ao vivo.
3. Garantir o estado vazio de barbearia nova com atalhos.
4. Escrever testes de integração (números contra as listagens) e E2E; atualizar `API.md`.

## 8. O que não fazer

- Não criar regra de negócio nova nem consulta paralela diferente das de origem.
- Não incluir gráficos avançados nem personalização.
- Não mostrar dados pessoais.
- Não criar painel para barbeiro ou cliente.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0014 (agenda), 0026 (recebimentos) e 0027 (relatórios) | Executar depois delas |
| Risco | Números divergentes entre dashboard e listagens | Reutilizar as mesmas consultas e testar a igualdade |
| Risco | Muitas consultas na abertura | Blocos independentes e índices existentes; medir antes de otimizar |

## 10. Resultado

- **Comando/verificação:** testes de integração e E2E Playwright (web e API).
- **Evidência esperada:** testes verdes comparando indicadores e listagens.
- **Comportamento observável:** o administrador vê o panorama ao entrar e navega para os detalhes.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Premissa: "próximos agendamentos" são os das próximas 3 horas | experiência | Não | Bruno Lucildo |
| Premissa: o mês do dashboard é o mês corrente, sem seletor de período | escopo | Não | Bruno Lucildo |
| Direção visual e tokens (A DEFINIR em `DESIGN.md`) | aparência | Não | Bruno Lucildo |
| Decidido (2026-12-22): inadimplente é o cliente com cobrança Vencida **além da tolerância** (`BUSINESS.md` §3); a cobrança Vencida dentro da tolerância aparece como "vencida" e não entra nas listas e totais de inadimplentes | listas, totais e dashboard | — | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 3 |
| 2026-12-22 | R4: critério de aceite alinhado à definição de inadimplente da 0026 (antes só "suspensa por atraso", que divergia da lista de destino); R2: base de data e vocabulário "Cliente ausente"; R7: fonte do ao vivo herdada da 0014 (a 0013 não vira dependência nova); pergunta sobre inadimplente | Contradição com a 0026 (número do dashboard divergiria da listagem), vocabulário e dependências só do mapa |
| 2026-12-22 | Definição de inadimplente decidida (além da tolerância, como no BUSINESS.md); requisitos de lista e totais a alinhar ao ler esta decisão | Decisão do responsável no quiz de perguntas bloqueantes |
| 2026-12-22 | R4: inadimplente = Vencida além da tolerância | Decisão do responsável no quiz de perguntas bloqueantes |
