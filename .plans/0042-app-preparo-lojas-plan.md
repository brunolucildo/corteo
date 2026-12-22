# Plano — Preparo para as lojas (sem publicar)

- **Status:** rascunho
- **Slug:** 0042-app-preparo-lojas
- **Spec:** `.specs/0042-app-preparo-lojas.md`
- **Data:** 2026-12-22
- **Fase:** 4 — Aplicativo e experiência (`.plans/fase-4-app-experiencia-breakdown.md`)
- **Branch sugerida:** feat/0042-app-preparo-lojas (a partir da branch da 0041)
- **Depende de (planos):** `0035-lgpd-direitos-titular`, `0040-app-acessibilidade-polimento`, `0041-app-e2e-homologacao`; consome `0003-identidade-login` (aceite de termos versionado) e `0033-push-envio`
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Condições do serviço de build/distribuição e requisitos das lojas são fatos a conferir antes do plano (não bloqueiam); publicar não faz parte desta spec

## Contexto
O responsável decidiu preparar tudo para as lojas sem publicar (contas de desenvolvedor podem ser pagas, fora do orçamento gratuito). O app coleta dados pessoais, usa push e permite exclusão de conta (0035). O texto dos termos desde a Fase 1 é provisório e versionado; aqui entra a versão final de lançamento, com validação jurídica registrada como pendente. Estado atual: nada implementado; hospedagem ainda `A DEFINIR`.

## Objetivo
Procedimento reproduzível de build de produção (Android e iOS) com versão e número de build, configuração por variáveis sem segredos no repositório, identificadores, ícone, permissões justificadas, política e termos finais no cadastro e no app, material das fichas e checklist de submissão, com a publicação registrada como decisão futura.

## Não-objetivos
- Publicar nas lojas e abrir/pagar contas de desenvolvedor.
- Texto jurídico definitivo (exige profissional jurídico); atualização pelo ar e estratégia de versões pós-publicação.
- Campanha, página de divulgação e métricas de loja.

## Usuários e permissões
- Responsável (Bruno Lucildo) executa builds e decide a publicação; usuários finais veem a política e os termos no cadastro e dentro do app e aceitam a versão final (R4).
- Nenhuma permissão nova; capturas e textos com dados fictícios (R6).
- Segredos (certificados, chaves, tokens) fora do Git (R2, `SECURITY.md` §3).

## Fluxos e estados
- Feliz: configurar → gerar build de produção → instalar em aparelho de teste pelo canal interno → conferir o checklist.
- Erro: build falha (log analisado), certificado ausente (pendência registrada), exigência de loja não atendida (item do checklist).
- Sucesso parcial: Android pronto e iOS dependente de conta, registrado como estado do checklist.
- Retry: o procedimento é repetível e só altera a versão no repositório.

## Requisitos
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

## Contratos de dados
- Configuração do app: nome, identificadores de pacote, ícone, tela de abertura, permissões com justificativa, idiomas; variáveis de ambiente de produção (URL da API, chaves públicas), nomes e propósito sem valores (`INFRASTRUCTURE.md` §5).
- Termos e política: versão e data; o aceite registra a versão final (R4, estrutura da 0003); texto 1.0 redigido pelo responsável, com a pendência de validação jurídica em `COMPLIANCE.md` (sugestão da spec).
- Declaração de dados coletados e classificação indicativa derivadas do comportamento real: conta, agendamentos, push, pagamentos, exclusão. Sem dado pessoal real em capturas.

## Integrações
- Serviço de build e distribuição do Expo e lojas (Google Play e App Store): condições, cota gratuita, assinatura de iOS e requisitos atuais a conferir na documentação oficial na hora; nada assumido.
- Ambiente de demonstração: URL da API, HTTPS (TLS) e variáveis documentados; se a hospedagem seguir `A DEFINIR`, R7 e R9 ficam pendentes e o build usa a URL local de teste, registrado no checklist.
- Falha: certificado ou conta ausentes → item do checklist `pendente` com responsável; nunca contornar com segredo no repositório.

## Decisões e premissas
- Decisão (spec, 2026-12-22): preparar tudo, sem publicar (R10).
- Premissa: o ambiente de demonstração é o usado nos builds de teste.
- Premissa (sugestão da spec): "versão final" = 1.0 de lançamento redigida pelo responsável, com validação jurídica pendente em `COMPLIANCE.md` e nova versão ao validar. Impacto: texto exibido no aceite.
- ADR a escrever (se a estratégia de build/distribuição e de assinatura for estrutural): "Build e distribuição do app", aceito só com aprovação explícita; atualizar `INFRASTRUCTURE.md` §8.
- Dependência nova (serviço/ferramenta de build): justificar problema, alternativa e custo; condições gratuitas a conferir.

## Abordagem
1. Conferir nas fontes oficiais as condições do serviço de build e os requisitos atuais das lojas; registrar no plano o que ficou `a conferir`.
2. Configurar o app (nome, identificadores, ícone, abertura, permissões justificadas) e variáveis por ambiente sem segredos.
3. Documentar e executar o procedimento de build de produção com versionamento incremental (fatia 1).
4. Substituir termos e política provisórios pela versão final e expô-los no cadastro e no app, registrando a versão no aceite.
5. Redigir declaração de dados, classificação indicativa e material das fichas com dados fictícios.
6. Descrever e testar a distribuição interna de teste; documentar o ambiente em `INFRASTRUCTURE.md`.
7. Montar o checklist de submissão por loja e registrar "publicação: decisão futura".

## Fatias de implementação
Cada fatia é vertical (requisito → código → teste → verificação) e é a unidade que `implement-me` executa e marca. A fatia 1 prova o caminho mais fino.

| # | Fatia | Requisitos | Testes (incluindo E2E, quando houver fluxo; Playwright, salvo exceção da seção 2, regra 4) | Status (pendente / em andamento / concluída / bloqueada) |
| - | ----- | ---------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| 1 | Caminho fino: procedimento documentado de build de produção do Android com versão incrementada e configuração por variáveis (sem segredos) | R1, R2 | Verificação: build gera o artefato com a versão certa; varredura do repositório sem certificado, chave ou token; componente: nenhum | pendente |
| 2 | Identidade e permissões do app: nome, identificadores, ícone, tela de abertura, permissões com justificativa; build iOS no que as condições permitirem | R3, R1 | Verificação: cada permissão declarada é usada e justificada; checklist manual de abertura do app instalado | pendente |
| 3 | Termos e política finais no cadastro e no app, com versão e data | R4 | Componente: tela de termos e aceite registra a versão final; integração: aceite persiste a versão (0003); manual: acessível dentro do app | pendente |
| 4 | Declaração de dados coletados e classificação indicativa conforme o comportamento real | R5 | Verificação cruzada: cada dado declarado existe no app e nenhum dado coletado ficou sem declarar (conta, agendamentos, push, pagamentos) | pendente |
| 5 | Material das fichas das lojas com dados fictícios | R6 | Verificação: capturas e textos sem dado real; descrição curta e longa em pt-BR | pendente |
| 6 | Distribuição interna de teste e documentação do ambiente (URL, TLS, variáveis) | R7, R9 | Manual: instalar pelo canal interno em aparelho de teste, abrir e conectar ao ambiente de demonstração (se existir); `INFRASTRUCTURE.md` atualizado sem segredos | pendente |
| 7 | Checklist de submissão por loja e registro da decisão de não publicar | R8, R10 | Verificação: cada item com estado e responsável; relatório marca "publicação: decisão futura" | pendente |

## Arquivos previstos
- `apps/mobile/app.json`/configuração do Expo e arquivos de build (nomes `A DEFINIR`, sem segredos) — identificadores, permissões, versão
- `apps/mobile/src/` — telas de termos e política, aceite versionado
- `apps/api/src/modules/identidade-acesso/` — apenas se o aceite versionado da 0003 exigir ajuste
- `.docs/INFRASTRUCTURE.md` (§5, §8), `.docs/COMPLIANCE.md`, `.docs/BRAND.md` (se necessário)
- Pasta de QA/loja (a definir na fatia 1) — fichas, checklist de submissão, relatório
- `.adrs/NNNN-build-e-distribuicao-do-app.md` (se estrutural)
- `.plans/0042-app-preparo-lojas-plan.md`

## Testes
- Unitário: não se aplica (sem regra de domínio nova).
- Integração: aceite de termos persiste a versão final (PostgreSQL real), se houver ajuste na API.
- E2E: Playwright não se aplica; E2E mobile da 0041 roda contra o build de teste, se viável.
- Manual: build e instalação em aparelho; varredura de segredos; checklist de submissão e conferência declaração × comportamento.

## Riscos e rollback
- Risco: condições do serviço de build ou das lojas mudaram → conferir antes e registrar pendência; sem publicar.
- Risco: iOS exige conta e hardware → entregar Android primeiro, registrar a limitação.
- Risco: texto legal sem validação jurídica → pendência explícita em `COMPLIANCE.md`.
- Risco: hospedagem `A DEFINIR` → R7 e R9 pendentes, URL local no build, registrado.
- Risco: segredo vazado → varredura e `.gitignore`; segredos só no serviço de build.
- Rollback: mudanças de configuração e documentação, revertidas pelo PR; a versão do app é só incrementada; sem migration; nada é publicado.

## Critério de pronto
- [ ] Critérios de aceite da spec (seção 6) verificados
- [ ] Todas as fatias `concluída` com evidência
- [ ] Gates obrigatórios de `QA.md` passando (gate 1 lint e formatação; gate 2 lint, tipos e build; gate 3 E2E Playwright; comandos A DEFINIR na 0001)
- [ ] Termos e política finais com versão e data; pendência de validação jurídica registrada
- [ ] Checklist de submissão completo; relatório "publicação: decisão futura"
- [ ] Nenhum segredo no repositório; nenhum A DEFINIR bloqueante aberto

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) e aprovação do responsável para passar a `pronto para implementar` | status do plano | Sim, para iniciar o código | Advisor (Opus) e Bruno Lucildo |
| Comandos dos gates 1 a 3 de `QA.md` ainda `A DEFINIR`; a 0001 os cria | não há como rodar gates antes | Sim, para a primeira fatia (RULES §8) | Bruno Lucildo (via 0001) |
| Condições do serviço de build/distribuição e requisitos atuais das lojas | viabilidade | Não (conferir antes de iniciar) | Bruno Lucildo |
| Validação jurídica de termos e política | conformidade | Não (pendência de documentação) | Bruno Lucildo |
| Hospedagem do ambiente de demonstração `A DEFINIR` | R7 e R9 | Não (R7 e R9 ficam pendentes) | Bruno Lucildo |
