# 0042 — Preparo para as lojas

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-preparo-lojas
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-4-app-experiencia-breakdown.md`; depende de 0035, 0040 e 0041; `.docs/INFRASTRUCTURE.md`, `COMPLIANCE.md`, `BRAND.md`

## 1. Escopo

### Dentro do escopo

- **Builds de produção** do app (Android e iOS) com versionamento e assinatura, e **distribuição interna de teste**.
- Configuração do app para as lojas: nome, identificadores, ícones, tela de abertura, permissões declaradas com justificativa, idiomas.
- **Política de privacidade e termos de uso** em versão final de lançamento (texto do responsável, com a validação jurídica registrada como pendente; ver §11), e acessíveis dentro do app.
- **Material das fichas** das lojas: descrições, capturas de tela sem dados reais, classificação indicativa e declaração de dados coletados.
- **Checklist de submissão** e roteiro de publicação, **sem publicar**.

### Fora do escopo

- **Publicar** nas lojas (decidido: preparar, sem publicar) → decisão futura, depende de contas das lojas.
- Contas de desenvolvedor das lojas e pagamento delas → fora do orçamento gratuito.
- Texto jurídico definitivo → exige validação de profissional jurídico.
- Atualizações automáticas pelo ar e estratégia de versões depois da publicação → backlog.
- Campanha, página de divulgação e métricas de loja → fora do produto.

## 2. Contexto

O responsável decidiu **preparar tudo para as lojas, sem publicar**, porque contas de desenvolvedor das lojas podem ser pagas e ficam fora do orçamento gratuito. Esta spec deixa o app **pronto para ser enviado** no dia em que houver conta, e permite **distribuição interna de teste** enquanto isso. As **condições do serviço de build e distribuição** (cota gratuita, assinatura de iOS) estão "a conferir".

As lojas exigem **política de privacidade** e declaração de dados coletados; o app coleta dados pessoais, usa push e permite exclusão de conta (0035). O texto dos termos desde a Fase 1 é **provisório e versionado**; aqui ele é **substituído por uma versão final**, a ser validada com profissional jurídico.

Decisões compartilhadas: nenhum segredo no repositório (certificados e chaves fora do Git); capturas e textos sem dados pessoais reais; identidade visual conforme `BRAND.md`.

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Responsável pelo projeto |
| Decisão ou ação que muda | O app passa a poder ser enviado às lojas e testado em aparelhos reais sem retrabalho |
| Resultado esperado | Builds de produção assináveis, textos legais e material prontos, checklist completo |
| Métrica de sucesso | Um build de produção é gerado e instalado em um aparelho de teste, e o checklist de submissão não tem item técnico pendente |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | Existe um procedimento documentado e reproduzível para gerar builds de produção de Android e iOS, com versão e número de build incrementados | Must | Given o procedimento, When executado, Then gera os artefatos com a versão correta |
| R2 | O build de produção usa configuração de produção (URL da API, chaves públicas) por variáveis de ambiente, sem segredos no repositório | Must | Given o repositório, When varre, Then não há certificado, chave privada nem token |
| R3 | O app tem nome, identificadores de pacote, ícone, tela de abertura e permissões declaradas com a justificativa de cada uma | Must | Given a configuração, When inspeciona, Then cada permissão tem justificativa e é realmente usada |
| R4 | A política de privacidade e os termos de uso em versão final substituem o texto provisório, são exibidos no cadastro e acessíveis no app, com versão e data | Must | Given o cadastro, When aceita os termos, Then o aceite registra a versão final |
| R5 | A declaração de dados coletados e a classificação indicativa são preparadas conforme o comportamento real do app (conta, agendamentos, push, pagamentos) | Must | Given o texto da declaração, When confere com o app, Then não há coleta não declarada |
| R6 | O material das fichas (descrição curta e longa, capturas, ícone) é produzido com dados fictícios, em pt-BR | Must | Given as capturas, When inspeciona, Then não há dado real de pessoa |
| R7 | A distribuição interna de teste é descrita e funciona em Android e, se as condições permitirem, iOS | Should | Given um aparelho de teste, When instala pelo canal interno, Then o app abre e conecta ao ambiente de demonstração |
| R8 | O checklist de submissão lista todos os requisitos de cada loja (a conferir na documentação oficial na hora) e o estado de cada item | Must | Given o checklist, When consulta, Then cada item tem estado e responsável |
| R9 | O ambiente de produção de demonstração tem a URL da API, o uso de HTTPS (certificado TLS) e as variáveis necessárias documentados em `INFRASTRUCTURE.md`, sem segredos | Must | Given o documento, When lê, Then descreve como apontar o app para o ambiente |
| R10 | A publicação não é executada; a decisão e a conta ficam registradas como pendência do responsável | Must | Given o relatório, When consulta, Then marca "publicação: decisão futura" |

## 5. Fluxos e estados

- **Caminho feliz:** configurar → gerar build de produção → instalar em aparelho de teste → conferir o checklist.
- **Vazio:** não se aplica.
- **Carregando:** não se aplica (processo de build).
- **Erro:** build falha (log analisado), certificado ausente (pendência registrada), exigência de loja não atendida (item do checklist).
- **Sucesso parcial:** Android pronto e iOS dependente de conta: registrado como estado do checklist.
- **Cancelamento/retry:** o procedimento é repetível e não altera o repositório além da versão.

## 6. Acceptance Criteria

- [ ] Given o procedimento, When executado, Then um build de produção é gerado e instalado em um aparelho de teste.
- [ ] Given o repositório, When varre por segredos, Then não encontra certificado, chave nem token.
- [ ] Given o cadastro de uma conta, When aceita os termos, Then o aceite registra a versão final.
- [ ] Given as capturas das fichas, When inspeciona, Then não há dado pessoal real.
- [ ] Given o checklist de submissão, When revisa, Then nenhum item técnico fica sem estado.
- [ ] Given o relatório final, When lê, Then declara que não houve publicação.

## 7. O que fazer

1. **Antes de planejar:** conferir as condições do serviço de build e distribuição e dos requisitos atuais das lojas, e registrar em `INFRASTRUCTURE.md`.
2. Configurar o app para produção (identificadores, ícones, abertura, permissões, variáveis) sem segredos.
3. Substituir os textos provisórios pela versão final dos termos e da política e registrar a versão no aceite (0003).
4. Gerar os builds, distribuí-los internamente e testar em aparelhos reais.
5. Produzir o material das fichas e o checklist de submissão; atualizar `INFRASTRUCTURE.md`, `COMPLIANCE.md` e `QA.md`.

## 8. O que não fazer

- Não publicar nas lojas nem criar contas pagas.
- Não commitar certificados, chaves nem tokens.
- Não declarar coleta diferente da real.
- Não usar dados reais nas capturas.
- Não apresentar o texto como parecer jurídico.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0035 (exclusão exigida pelas lojas), 0040 e 0041 (qualidade) | Executar depois delas |
| Risco | Condições do serviço de build e das lojas mudaram ou não cabem no plano gratuito | Conferir antes do plano; registrar como pendência, sem publicar |
| Risco | iOS exige conta e hardware que podem não existir | Registrar a limitação e entregar Android pronto primeiro |
| Risco | Texto legal sem validação jurídica | Marcar como pendência e validar com profissional |
| Risco | A hospedagem do ambiente de demonstração ainda é A DEFINIR (`ARCHITECTURE.md` §9) e os builds apontam para ele (R7, R9) | Se a hospedagem não existir até o plano, R7 e R9 ficam pendentes e o build usa a URL local de teste, registrado no checklist |

## 10. Resultado

- **Comando/verificação:** procedimento de build documentado, varredura de segredos e checklist de submissão.
- **Evidência esperada:** build de produção instalado em aparelho de teste, checklist completo e varredura limpa.
- **Comportamento observável:** o app roda como build de produção em aparelhos de teste e está pronto para envio às lojas.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Decidido (2026-12-22): preparar tudo para as lojas, sem publicar | escopo | — | Bruno Lucildo |
| Condições do serviço de build e distribuição (cota gratuita, assinatura de iOS) e requisitos atuais das lojas | viabilidade | Não (conferidas antes do plano) | Bruno Lucildo |
| Validação jurídica da política e dos termos finais | conformidade | Não (pendência de documentação) | Bruno Lucildo |
| Decisão e conta para publicar de fato | publicação | Não (fora desta spec) | Bruno Lucildo |
| Premissa: o ambiente de produção de demonstração é o que o app usa nos builds de teste | operação | Não | Bruno Lucildo |
| O que significa "versão final" dos termos e da política (R4) sem parecer jurídico? Sugestão: versão 1.0 de lançamento redigida pelo responsável, com a pendência de validação registrada em `COMPLIANCE.md`, e nova versão ao validar | texto no aceite (0003) | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 4 |
| 2026-12-22 | Escopo: "versão final" separada de "texto jurídico definitivo" (contradição entre dentro e fora do escopo), com pergunta aberta; R9 sem termos vagos (ponto de acesso, certificado de transporte); risco da hospedagem A DEFINIR | Contradição interna; requisito vago; dependência não declarada de infraestrutura |
