# 0010 — Esqueleto do app mobile com login

> Spec executável. Preencha todas as seções; `TODO` é lacuna, não requisito.
> Use `create-spec` para criar, `refine-spec` para auditar e `implement-me` para executar.

- **Status:** rascunho
- **Slug:** app-esqueleto-login
- **Data:** 2026-12-22
- **Atualizado em:** 2026-12-22
- **Owner:** Bruno Lucildo
- **Relacionados:** `.plans/fase-1-fundacao-breakdown.md`; depende de 0001, 0003 e 0005; ADRs 0010, 0011; `.docs/DESIGN.md`, `DESIGN_SYSTEM.md`, `TESTING.md`, `QA.md` §5

## 1. Escopo

### Dentro do escopo

- Aplicativo único em `apps/mobile` (React Native com Expo, TypeScript, NativeWind e componentes no estilo shadcn), para Android e iOS.
- Telas de **cadastro**, **login** e **sair**, usando o cliente tipado gerado.
- Armazenamento seguro de tokens e renovação transparente da sessão.
- **Entrada na barbearia por código** digitado e escolha da barbearia quando há mais de um vínculo.
- Tela inicial mínima por papel (cliente ou barbeiro) mostrando nome da barbearia e papel, sem funcionalidades de negócio.
- Tema claro e escuro; estados vazio, carregando e erro.
- Testes de componente.

### Fora do escopo

- Agendamento, agenda do barbeiro, planos e perfil completo → Fases 2 e 3.
- Notificações push → Fase 2 (básicas) e Fase 4.
- Recuperação de senha dentro do app → backlog.
- Entrada por link (deep link) → backlog.
- Experiência do administrador no app → backlog.
- Build de lojas, distribuição e EAS → Fase 4 (distribuição A DEFINIR).
- E2E do app nativo: decisão registrada (apenas testes de componente por ora).

## 2. Contexto

O app é único para clientes e barbeiros, com experiência adaptada ao papel do vínculo (`BUSINESS.md` §2). Esta spec valida cedo que o cliente OpenAPI gerado funciona no React Native e que o cabeçalho de barbearia (0005) chega correto nas chamadas. Todo o resto do mobile cresce sobre este esqueleto.

Decisões compartilhadas: o token identifica a conta e a barbearia vai por cabeçalho; dados pessoais nunca em logs; tema escuro e WCAG AA como alvo; identidade visual da marca ainda A DEFINIR (usar tokens neutros do design system).

## 3. Necessidade de negócio

| Item | Descrição |
| --- | --- |
| Usuário/papel afetado | Cliente e barbeiro |
| Decisão ou ação que muda | A pessoa instala o app, cria a conta, entra na barbearia e vê o seu papel |
| Resultado esperado | Fluxo de acesso funcional no celular, pronto para receber as telas das próximas fases |
| Métrica de sucesso | Fluxo cadastro, login, entrada por código e sair executado em Android e iOS (aparelho ou emulador) |

## 4. Requisitos

| ID | Requisito | Prioridade | Critério de aceite |
| --- | --- | --- | --- |
| R1 | O projeto `apps/mobile` roda em Android e iOS e consome o cliente gerado de `packages/` | Must | Given o ambiente de desenvolvimento, When sobe o app, Then abre a tela de login e chama a API por função tipada |
| R2 | Cadastro de conta com nome, e-mail, senha e aceite dos termos | Must | Given dados válidos, When cadastra, Then a conta é criada e a pessoa segue para o login ou entra direto |
| R3 | Login e logout, com tokens guardados em armazenamento seguro do dispositivo | Must | Given login, When fecha e reabre o app, Then a sessão continua; When sai, Then os tokens são removidos |
| R4 | Renovação transparente da sessão; refresh inválido leva ao login | Must | Given token de acesso expirado, When faz uma chamada, Then o app renova e repete; Given refresh recusado, Then vai ao login |
| R5 | Entrada na barbearia por código digitado | Must | Given código válido, When informa, Then passa a ter vínculo de cliente; Given inválido, Then vê mensagem única de "não encontrada" |
| R6 | Escolha da barbearia ativa quando há mais de um vínculo; todas as chamadas enviam a barbearia escolhida | Must | Given dois vínculos, When troca de barbearia, Then as chamadas seguintes usam a nova |
| R7 | Tela inicial mostra nome da barbearia e o papel (cliente ou barbeiro); papéis sem experiência no app mostram mensagem adequada | Must | Given vínculo de administrador, When abre o app, Then vê orientação para usar a web (até a 0037, que passa a entregar a navegação do administrador no app) |
| R8 | Tema claro e escuro, estados vazio, carregando e erro, e acessibilidade nos termos do alvo WCAG AA (rótulos de acessibilidade nos controles, contraste e alvo de toque mínimo de 44 x 44 pt no iOS e 48 x 48 dp no Android) | Should | Given tema escuro no sistema, When abre o app, Then usa o tema escuro; Given um controle interativo, When inspeciona em teste de componente, Then tem rótulo de acessibilidade; Given um botão, When o teste de componente mede a área tocável, Then atende 44 x 44 pt (iOS) e 48 x 48 dp (Android) |
| R9 | Testes de componente cobrem as telas e os estados principais | Must | Given a suíte, When roda, Then passa localmente |
| R10 | Nenhum dado pessoal, senha ou token aparece em log do app | Must | Given o fluxo completo, When inspeciona os logs, Then não há dados pessoais |

## 5. Fluxos e estados

- **Caminho feliz:** cadastrar → logar → informar o código → ver a tela inicial da barbearia → sair.
- **Vazio:** conta sem vínculo vê "Informe o código da sua barbearia".
- **Carregando:** indicadores nas ações; botões bloqueados durante o envio.
- **Erro:** validação por campo, credenciais inválidas, código não encontrado, sem rede (com "Tentar novamente"), sessão expirada.
- **Sucesso parcial:** conta criada, mas falha antes do login → a pessoa faz login normalmente.
- **Cancelamento/retry:** voltar sem perder o que foi digitado; repetir ações com falha de rede.

## 6. Acceptance Criteria

- [ ] Given um aparelho ou emulador, When cadastra, loga, informa o código e vê a tela inicial, Then o nome da barbearia e o papel aparecem.
- [ ] Given o app fechado e reaberto, When há sessão válida, Then entra sem pedir login.
- [ ] Given o botão sair, When toca, Then os tokens são removidos e o app volta ao login.
- [ ] Given dois vínculos, When troca de barbearia, Then os dados exibidos mudam.
- [ ] Given tema escuro, When abre o app, Then as telas respeitam o tema.
- [ ] Given a suíte de componente, When roda, Then passa; o checklist manual do mobile (`QA.md` §5) é executado e registrado como evidência.

## 7. O que fazer

1. Criar `apps/mobile` no monorepo com Expo, TypeScript e NativeWind, e integrar o cliente gerado.
2. Implementar a navegação, o armazenamento seguro de tokens e a renovação da sessão.
3. Criar as telas de cadastro, login, código da barbearia, escolha de barbearia e tela inicial.
4. Aplicar tokens do design system (neutros, tema claro e escuro) e os componentes base.
5. Escrever os testes de componente e executar o checklist manual em Android e iOS.
6. Registrar as escolhas (armazenamento seguro, navegação, runner de testes de componente) em ADR e atualizar `QA.md` e `DEVELOPMENT.md` com os comandos do mobile.

## 8. O que não fazer

- Não implementar agendamento, planos, perfil ou push.
- Não guardar token fora do armazenamento seguro do dispositivo.
- Não criar identidade visual própria da marca (A DEFINIR); usar o design system neutro.
- Não incluir E2E nativo; manter só testes de componente.
- Não configurar publicação nas lojas.

## 9. Riscos e dependências

| Tipo | Descrição | Mitigação |
| --- | --- | --- |
| Dependência | 0003 (login e sessões), 0005 (código da barbearia e cabeçalho) e o cliente gerado da 0001 | Executar depois delas |
| Risco | Cliente OpenAPI gerado incompatível com o React Native | Validar cedo; se falhar, devolver ao `breakdown-specs` e registrar ADR |
| Risco | Ambiente iOS indisponível (exige macOS ou serviço de build) | Distribuição A DEFINIR; registrar a limitação e testar em Android e em simulador quando possível |
| Risco | Armazenamento de token fraco | Usar o recurso de armazenamento seguro da plataforma e testar a remoção no logout |

## 10. Resultado

- **Comando/verificação:** suíte de testes de componente e execução do checklist manual de mobile (`QA.md` §5) em Android e iOS.
- **Evidência esperada:** testes verdes e evidência manual registrada no modelo de `QA.md` §7, sem dados pessoais.
- **Comportamento observável:** a pessoa entra no app, escolhe a barbearia e vê o seu papel.

## 11. Perguntas abertas e premissas

| Pergunta/Premissa | Impacto | Bloqueante? | Quem decide |
| --- | --- | --- | --- |
| Bibliotecas de navegação, armazenamento seguro e testes de componente | dependências do mobile (ADR) | Não (confirmar antes de adicionar) | Bruno Lucildo |
| Como rodar no iOS sem macOS (ex.: serviço de build) e custos do plano gratuito, a conferir | verificação em iOS | Não | Bruno Lucildo |
| "App básico" do MVP: quais telas e se inclui push | escopo das Fases 2 e 3 | Não (esta spec não depende da resposta) | Bruno Lucildo |
| Tokens visuais e identidade da marca | aparência | Não (design system neutro) | Bruno Lucildo |
| Decidido (2026-12-22): tamanho mínimo do alvo de toque de 44 x 44 pt no iOS e 48 x 48 dp no Android; entra no R8 desta spec e é auditado no app inteiro na 0040 R5 | acessibilidade do app | — | Bruno Lucildo |
| Paleta com contraste conferido (A DEFINIR em `DESIGN.md`) | acessibilidade do app | Não | Bruno Lucildo |

## 12. Refinamento

| Data | O que mudou | Motivo |
| --- | --- | --- |
| 2026-12-22 | Criada em rascunho | `breakdown-specs` da Fase 1 |
| 2026-12-22 | Dependência da 0001 explicitada em "Relacionados" | Verificação de consistência com o mapa |
| 2026-12-22 | R8 sem termo vago (alvo de toque removido do requisito e levado a pergunta aberta) | Auditoria do `refine-spec` |
| 2026-12-22 | R8: alvo de toque mínimo (44 x 44 pt iOS, 48 x 48 dp Android) volta ao requisito, agora com valor, e ao critério (teste de componente); §11: decisão separada da paleta, que segue A DEFINIR; auditoria do app inteiro na 0040 R5 | Decisão do responsável no quiz das perguntas abertas |
| 2026-12-22 | R7: registrado que a 0037 substitui a orientação "usar a web" pela navegação do administrador | Decisão do responsável: atualizar a 0010 e não manter o conflito com a 0037 |
