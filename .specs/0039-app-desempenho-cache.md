# 0039 — Desempenho e cache do app

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-desempenho-cache
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0016, 0018, 0031, 0034 e 0037; `.docs/QA.md`, `DESIGN.md`, `OBSERVABILITY.md`

## 1. Escopo

### Dentro do escopo

- **Medição** do desempenho do app (tempo de abertura, rolagem de listas, tempo de resposta das telas principais) com **metas** e relatório de antes e depois.
- Otimizações guiadas pela medição nas telas principais.
- **Cache e uso offline leve**: ao perder a rede, mostrar o **último dado carregado** das telas de leitura, indicando a hora dessa informação.
- Limpeza do cache no logout e na anonimização (LGPD).

### Fora do escopo

- Funcionar offline para **escrever** (agendar, cancelar, pagar) → não adotado.
- Sincronização em segundo plano e fila de ações → não pedidas.
- Acessibilidade e polimento visual → 0040.
- Otimização da API e do banco → só se a medição mostrar gargalo (vira spec própria).
- Monitoramento de desempenho em produção → backlog.

## 2. Contexto

O responsável escolheu para "otimizações de experiência": **desempenho medido** e **cache e uso offline leve** (além de acessibilidade e polimento, na 0040). A regra é **medir antes de otimizar**: as metas numéricas ficam no plano, a partir de uma primeira medição.

O cache vale só para **leitura** das telas principais (próximos agendamentos, agenda do barbeiro, meu plano, agenda e dashboard do administrador, notificações). Ele guarda **dados pessoais no aparelho**, então precisa ser apagado no logout e tratado com cuidado de privacidade.

Decisões compartilhadas: nenhum dado pessoal em log; RLS e permissões no servidor continuam sendo a fonte; testes de componente no mobile; estados vazio, carregando e erro.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente, barbeiro e administrador |
| Decisão ou ação que muda | O app abre rápido e continua útil com internet instável |
| Resultado esperado | Metas de desempenho atingidas e telas de leitura disponíveis sem rede |
| Métrica de sucesso | Metas definidas no plano atingidas em aparelho de referência, comprovadas por medição |

## 4. Requisitos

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

## 5. Fluxos e estados

- **Caminho feliz:** o app abre dentro da meta; sem rede mostra o último dado e a hora; ao reconectar, atualiza.
- **Vazio:** sem cache e sem rede, mensagem "sem conexão" com "Tentar de novo".
- **Carregando:** esqueletos; reconsulta silenciosa quando há cache.
- **Erro:** cache corrompido (descartado e recarregado), rede instável, dado vencido.
- **Sucesso parcial:** parte das telas com cache e parte sem; cada uma trata o seu estado.
- **Cancelamento/retry:** recarregar manualmente; logout limpa tudo.

## 6. Acceptance Criteria

- [ ] Given o procedimento de medição, When executado antes e depois, Then o relatório mostra as metas atingidas.
- [ ] Given a rede desligada, When o usuário abre as telas de leitura principais, Then vê o último dado e a hora.
- [ ] Given sem rede, When tenta uma ação de escrita, Then é recusada com mensagem.
- [ ] Given o logout, When troca de conta, Then o cache anterior não aparece.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile inclui modo avião.

## 7. O que fazer

1. Definir o procedimento e medir a linha de base em aparelho de referência (Android e iOS quando possível).
2. Registrar as metas no plano e em `QA.md`.
3. Implementar a camada de cache de leitura por conta e barbearia, com validade e limpeza.
4. Otimizar o que a medição apontar (listas, imagens, carregamento inicial, consultas).
5. Escrever testes de componente (estados sem rede, limpeza), refazer a medição e executar o checklist manual.

## 8. O que não fazer

- Não otimizar sem medir.
- Não permitir escrita offline.
- Não guardar senha, token nem dados de pagamento no cache.
- Não manter dados de uma conta após a saída.
- Não registrar dados pessoais em log.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0016, 0018, 0031, 0034 e 0037 (telas a medir) | Executar depois delas |
| Risco | Dado velho mostrado como atual | Indicação de hora e reconsulta com rede |
| Risco | Vazamento de dado pessoal pelo cache | Isolamento por conta, limpeza no logout e revisão em `SECURITY.md` |
| Risco | Aparelho de referência indisponível | Registrar a limitação e medir no que houver |

## 10. Resultado

- **Comando/verificação:** procedimento de medição com relatório de antes e depois, testes de componente e checklist manual do mobile (`QA.md` §5, com modo avião).
- **Evidência esperada:** relatório com as metas e testes verdes.
- **Comportamento observável:** o app abre e rola dentro das metas e mostra o último dado sem rede.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): entram desempenho medido e cache e uso offline leve | escopo | — | Bruno Lucildo |
| Metas numéricas e aparelho de referência | critério de pronto | Não (definidos no plano, a partir da linha de base) | Bruno Lucildo |
| Premissa: telas de leitura com cache são próximos agendamentos, agenda do barbeiro, meu plano, notificações, agenda e dashboard do administrador | escopo | Não | Bruno Lucildo |
| Premissa: validade máxima do cache de 24 horas | privacidade | Não | Bruno Lucildo |
| O cache guarda dados pessoais no aparelho (nomes de clientes na agenda do administrador, agendamentos): deve ficar em armazenamento criptografado da plataforma ou basta o isolamento do app? Sugestão: armazenamento criptografado para os dados da agenda do administrador e dos agendamentos | privacidade e `SECURITY.md` | Não (decidido no plano, com ADR) | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | R7 com o gatilho da anonimização no aparelho; R8 com critério da validade vencida; R9 define "dados de pagamento" (sem conflito com o cache de "meu plano"); pergunta sobre criptografia do cache | Critérios ausentes; termo ambíguo; dado pessoal no aparelho |
