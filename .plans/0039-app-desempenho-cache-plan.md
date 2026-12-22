# Plano — Desempenho e cache do app

- **Status:** rascunho
- **Slug:** 0039-app-desempenho-cache
- **Spec:** `.specs/0039-app-desempenho-cache.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência (`.plans/fase-4-app-experiencia-breakdown.md`)
- **Branch sugerida:** feat/0039-app-desempenho-cache (a partir da branch da 0038)
- **Depende de (planos):** `0016-app-meus-agendamentos`, `0018-app-agenda-barbeiro`, `0031-app-planos-cliente`, `0034-app-perfil-cliente`, `0037-app-admin-agenda`; consome `0035-lgpd-direitos-titular` (anonimização) e `0010-app-esqueleto-login` (armazenamento seguro)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec; metas numéricas e aparelho de referência são definidos neste plano a partir da linha de base

## Contexto
O app terá muitas telas de leitura depois das Fases 1 a 4. O responsável escolheu desempenho medido e cache e uso offline leve (somente leitura). A regra é medir antes de otimizar. O cache guarda dados pessoais no aparelho (agendamentos, nomes de clientes na agenda do administrador), logo precisa de isolamento, validade e limpeza. Estado atual: nada implementado.

## Objetivo
Procedimento reproduzível de medição com linha de base, metas registradas em `QA.md`, otimizações guiadas pela medição, e camada de cache de leitura por conta e barbearia que mostra o último dado com a hora quando sem rede, é apagada no logout, na troca de conta e na anonimização.

## Não-objetivos
- Escrita offline, fila de ações e sincronização em segundo plano.
- Otimização de API e banco (só se a medição mostrar gargalo; vira spec própria).
- Acessibilidade e polimento (0040); monitoramento de desempenho em produção (backlog).
- Guardar senha, token ou dados de pagamento no cache.

## Usuários e permissões
- Cliente, barbeiro e administrador usam as telas de leitura com cache; permissões e RLS no servidor continuam sendo a fonte da verdade.
- Cache isolado por conta e barbearia (R7); validade máxima 24 h (premissa); com conexão, sempre reconsulta (R8).
- Dado pessoal no aparelho: criptografia da plataforma para agenda do administrador e agendamentos (sugestão da spec, a decidir neste plano com ADR).

## Fluxos e estados
- Feliz: abre dentro da meta; sem rede mostra o último dado e "dados de HH:MM, sem conexão"; ao reconectar, atualiza.
- Vazio: sem cache e sem rede → "sem conexão" com "Tentar de novo". Carregando: esqueletos; reconsulta silenciosa com cache.
- Erro: cache corrompido (descartado e recarregado), dado vencido (não exibido), rede instável; escrita sem rede recusada com mensagem, sem fila (R6).
- Limpeza: logout, troca de conta e sessão revogada pela anonimização (detectada ao tentar renovar).

## Requisitos
| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Existe um procedimento reproduzível de medição (aparelho de referência, cenários e métricas) e um relatório de linha de base | Must | Given o procedimento, When executado, Then gera os números de linha de base |
| R2 | As metas de desempenho (abertura, abertura das telas principais e fluidez de listas) são definidas no plano a partir da linha de base e registradas em `QA.md` | Must | Given as metas, When consulta `QA.md`, Then estão escritas com o método de medição |
| R3 | As otimizações necessárias para atingir as metas são aplicadas e a medição final mostra a comparação | Must | Given a medição final, When compara com a base, Then as metas foram atingidas ou o desvio está justificado |
| R4 | As listas longas rolam sem travar e carregam por páginas | Must | Given uma lista de 100 itens, When rola, Then não há quedas perceptíveis conforme a meta |
| R5 | Ao falhar a rede, as telas de leitura mostram o último dado carregado com a indicação "dados de HH:MM, sem conexão" | Must | Given a rede cortada, When abre "Próximos", Then vê o último dado com a indicação |
| R6 | Ações de escrita sem rede são recusadas com mensagem clara, sem fila silenciosa | Must | Given sem rede, When tenta cancelar, Then vê a mensagem e nada é enviado |
| R7 | O cache é isolado por conta e barbearia e é apagado ao sair da conta, ao trocar de conta e quando o titular é anonimizado (no aparelho, ao detectar a sessão revogada pela anonimização) | Must | Given logout, When abre outra conta, Then não há dado da anterior; Given sessão revogada pela anonimização, When o app tenta renovar, Then o cache é apagado |
| R8 | O cache tem validade máxima (premissa da seção 11) e nunca é usado como verdade quando há rede: com conexão, os dados são reconsultados | Must | Given conexão, When abre a tela, Then mostra o dado do servidor; Given cache mais antigo que a validade e sem rede, When abre a tela, Then não o exibe e mostra "sem conexão" |
| R9 | Nenhum dado de pagamento (código Pix, linha digitável, dados do pagador), senha ou token fica no cache de dados; credenciais seguem o armazenamento seguro da 0010; valores e vencimentos exibidos em "meu plano" podem ser guardados | Must | Given o cache, When inspeciona, Then não há senha, token, código Pix, linha digitável nem dados do pagador |
| R10 | Estados de "sem conexão", carregando e erro consistentes nas telas; acessibilidade AA preservada | Should | Given a perda de conexão, When a tela está aberta, Then um aviso discreto aparece e some ao reconectar |

## Contratos de dados
- Dado local: entradas de cache chaveadas por conta + barbearia + recurso, com carimbo de hora e versão de esquema; telas com cache: próximos agendamentos, agenda do barbeiro, meu plano (valores e vencimentos), notificações, agenda e dashboard do administrador.
- Proibido no cache: senha, token, código Pix, linha digitável, dados do pagador (R9); credenciais seguem o armazenamento seguro da 0010.
- Retenção: máximo 24 h; apagado nas situações de R7. Sem alteração de banco nem de API.

## Integrações
- Cliente gerado da API `/v1` e SSE (0013) para invalidação; sem integração externa nova.
- Falha: sem rede → leitura do cache dentro da validade, escrita recusada; 401 por sessão revogada → limpeza total do cache; cache ilegível → descartado.
- Medição em aparelho de referência (Android e iOS quando houver); se indisponível, registrar a limitação.

## Decisões e premissas
- Decisão (spec): entram desempenho medido e cache e uso offline leve; sem escrita offline.
- Premissa: validade de 24 h e a lista de telas com cache (reversíveis; impacto: privacidade e escopo).
- Premissa: metas numéricas e aparelho de referência definidos na fatia 1, a partir da linha de base (não inventadas aqui), e registrados em `QA.md`.
- ADR a escrever: "Cache de leitura do app e armazenamento no aparelho" (biblioteca de cache/persistência, criptografia, validade, isolamento); só `aceito` com aprovação do responsável.
- Dependência nova provável (biblioteca de cache/armazenamento criptografado): justificar problema, alternativa e custo antes de instalar (`RULES.md` §7); decisão de produto/privacidade, tratar como pergunta.

## Abordagem
1. Definir o procedimento de medição (aparelho, cenários, métricas: abertura, abertura das telas principais, fluidez das listas) e executar a linha de base (fatia 1).
2. Fixar metas no plano e em `QA.md` a partir da linha de base.
3. Implementar a camada de cache de leitura (chave por conta e barbearia, carimbo, validade, descarte de corrompido) com armazenamento escolhido no ADR.
4. Aplicar o cache nas telas de leitura e o banner discreto de "sem conexão" com hora; recusar escrita sem rede.
5. Implementar a limpeza (logout, troca de conta, sessão revogada pela anonimização).
6. Otimizar o que a medição apontou (listas paginadas, carregamento inicial, consultas) e refazer a medição.
7. Executar o checklist manual com modo avião e registrar o relatório antes/depois.

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: procedimento de medição e relatório de linha de base em uma tela (abertura + lista de "Próximos"), metas propostas | R1, R2 | Verificação: procedimento executado duas vezes gera números comparáveis; componente: nenhum; `QA.md` com metas e método | pendente |
| 2 | Camada de cache de leitura isolada por conta e barbearia, com validade, e cache em "Próximos agendamentos" com aviso "dados de HH:MM, sem conexão" | R5, R7 (chave), R8, R9, R10 | Componente: sem rede mostra último dado e hora, com rede reconsulta, cache vencido não aparece, corrompido é descartado, ausência de segredos no cache | pendente |
| 3 | Limpeza do cache: logout, troca de conta e sessão revogada pela anonimização | R7 | Componente: logout e troca de conta sem dado da anterior; sessão revogada na renovação apaga o cache; integração: a API devolve 401 após anonimização (0035) | pendente |
| 4 | Cache nas demais telas de leitura (agenda do barbeiro, meu plano, notificações, agenda e dashboard do administrador) e recusa de escrita sem rede | R5, R6, R9 | Componente: cada tela sem rede; ação de escrita recusada sem envio; "meu plano" não guarda Pix/linha digitável/pagador | pendente |
| 5 | Listas longas: paginação e rolagem fluida | R4 | Componente: lista de 100 itens por páginas; medição de fluidez contra a meta | pendente |
| 6 | Otimizações guiadas pela medição e medição final antes/depois | R3, R2 | Verificação: relatório compara com a base; metas atingidas ou desvio justificado | pendente |
| 7 | Acabamento: estados consistentes, AA, checklist manual com modo avião | R10, R7 | Checklist manual (`QA.md` §5, modo avião) em Android e iOS; sem dado pessoal na evidência | pendente |

## Arquivos previstos
- `apps/mobile/src/` — camada de cache, banner de conexão, integração nas telas de leitura (pastas `A DEFINIR`)
- `.docs/QA.md` — metas de desempenho e método de medição
- `.docs/SECURITY.md` — cache no aparelho (revisão de privacidade)
- `.adrs/NNNN-cache-de-leitura-do-app.md` — número sequencial livre na escrita
- `.plans/0039-app-desempenho-cache-plan.md` e relatório de medição em local de QA definido na fatia 1

## Testes
- Unitário: lógica de validade, chave e descarte do cache (função pura).
- Integração: verificação, contra a API de teste, de que a sessão revogada pela anonimização devolve 401 (usada para limpar o cache); sem mudança de banco.
- E2E: sem E2E nativo (0041); Playwright não se aplica a esta spec.
- Manual: medição antes/depois em aparelho de referência; checklist manual com modo avião, logout e troca de conta.

## Riscos e rollback
- Risco: dado velho mostrado como atual → hora visível e reconsulta com rede.
- Risco: vazamento pelo cache → isolamento por conta/barbearia, armazenamento criptografado, limpeza, revisão em `SECURITY.md`.
- Risco: aparelho de referência indisponível → registrar a limitação e medir no que houver.
- Risco: metas irreais → fixadas só depois da linha de base.
- Rollback: o cache é uma camada atrás de uma interface; desligá-la (flag no app) faz as telas voltarem a consultar sempre a API; sem migration.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] Metas e método registrados em `QA.md`; relatório antes/depois sem dado pessoal
- [ ] ADR de cache escrito (aceito só com aprovação explícita) e `SECURITY.md` revisado
- [ ] Checklist manual com modo avião executado; nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Cache em armazenamento criptografado da plataforma ou basta o isolamento do app? (sugestão da spec: criptografado para agenda do administrador e agendamentos) | privacidade, dependência nova | Não (decidido neste plano com ADR; dependência nova exige confirmação) | Bruno Lucildo |
| Metas numéricas e aparelho de referência | critério de pronto | Não (definidos na fatia 1) | Bruno Lucildo |
