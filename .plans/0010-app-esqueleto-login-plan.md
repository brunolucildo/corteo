# Plano — Esqueleto do app mobile com login

- **Status:** implementado (aguarda PR e revisão); checklist em Android executado em 2026-12-23; iOS não verificado; TalkBack sem áudio
- **Slug:** app-esqueleto-login
- **Spec:** `.specs/0010-app-esqueleto-login.md`
- **Data:** 2026-12-22
- **Fase:** 1 — Fundação (última spec da fase; mapa em `.plans/fase-1-fundacao-breakdown.md`)
- **Branch sugerida:** feat/0010-app-esqueleto-login
- **Depende de (planos):** 0001-plataforma-esqueleto-plan, 0003-identidade-login-plan, 0005-identidade-vinculos-papeis-plan (os arquivos desses planos são escritos por outros agentes)
- **Bloqueios herdados da spec:** nenhuma pergunta bloqueante na spec. Bloqueios do plano: comandos dos gates de `QA.md` ainda "A DEFINIR" até a 0001; validação do Advisor pendente (ver Perguntas abertas).

## Situação (2026-12-23)
- Fatias 1 a 7: código, testes e documentos (ADR 0032) prontos.
- **Falta:** executar o checklist §6 no emulador Android e registrar a evidência. O app nunca rodou em emulador, aparelho ou Expo Go.
- **iOS: não verificado (sem macOS); só o bundle foi gerado.**

### Pendências para o PR
- Checklist manual em Android (§6) não executado; iOS não verificado.
- Cliente em modo `corpo`: o tempo limite vale até os cabeçalhos; a leitura do corpo da resposta não tem limite.
- Aviso positivo (conta criada, entrada concluída) usa o estilo de erro; o anúncio do aviso no iOS não foi tratado (`accessibilityLiveRegion` é do Android).
- A tela de login mostra o estado da saúde em texto técnico ("API ok, banco ok").
- `userInterfaceStyle` em build próprio no Android pode exigir `expo-system-ui` (no Expo Go não é preciso); a conferir.
- O `override` de `@react-native/metro-config` é global ao monorepo; rever ao atualizar o SDK.
- Bordas com contraste abaixo de 3:1 (`DESIGN.md`).

## Reconciliação com o Advisor (2026-12-23)
**Prevalece** sobre as seções seguintes (rotas, caminhos, fatias, riscos e perguntas antigas).

### 1. Veredito
**Aprovado com correções; nenhum bloqueante (RULES §8).** Aplicadas as correções da §3, o plano pode ir a `pronto para implementar` e a spec a `pronta`. O status `concluído` depende do checklist manual em Android.

- **A API já serve cliente nativo e não muda** (nem migration, nem contrato). `entrar` aceita `modo: "corpo"` e devolve `tokenRenovacao`; `renovar` e `sair` aceitam `tokenRenovacao` no corpo. Nesse modo não há cookie nem exigência de `Origin`/`X-Corteo-Requisicao` (ADR 0023; já há E2E em `e2e/api/autenticacao.spec.ts:267`). CORS não se aplica a app nativo: sem `Origin`, a API não recusa.
- **O que falta está em `packages/cliente-api`**: `criarClienteApi` só faz modo cookie (`modo: 'cookie'` fixo, `credentials: 'include'`, cabeçalho CSRF, `renovar`/`sair` com `body: {}`). Do jeito atual, o app receberia `403` no login. O plano errou ao prever só "consumido".
- **Não são bloqueantes:** os "bloqueios" do plano estão vencidos (gates existem desde a 0001; bibliotecas aprovadas; este é o parecer). Paleta: neutra, permitida pela spec. iOS sem verificação: aceito pelo responsável.
- **Vira bloqueante se ocorrer:** NativeWind 4 não funcionar com o SDK 58 após 3 ciclos (trocar biblioteca ou SDK é decisão do responsável), ou o emulador não ficar disponível até a fatia 7 (para o fechamento, não as fatias 1 a 6).

**Limite deste parecer:** li código e registro npm; não instalei nem executei nada. O que está "a provar" é tarefa da fatia 1.

### 2. Premissas (não confirmadas, reversíveis)
1. Após o cadastro, login automático; se falhar, vai ao login com aviso de conta criada.
2. **Só o refresh é persistido** (SecureStore); o acesso fica em memória. É mais restrito que a spec e atende R3.
3. **Sair sempre apaga os tokens locais**, mesmo sem rede (R3 e §6 são literais). Difere da web, que mantém a sessão se o servidor falhar. Nesse caso, avisar: "Você saiu deste aparelho, mas não foi possível encerrar a sessão no servidor."
4. Barbearia ativa: só o id, também no SecureStore (evita AsyncStorage); apagado ao sair ou perder a sessão.
5. Administrador vê a orientação de usar a web, mas pode trocar de barbearia e sair.
6. Resposta de renovação perdida obriga novo login (risco já aceito no ADR 0023).

### 3. Correções ao plano
1. **Cabeçalho, bloqueios e perguntas abertas:** remover os itens vencidos. Branch real: `feat/0010-esqueleto`, sobre a 0009 (PR encadeado).
2. **Incluir `packages/cliente-api` nos arquivos alterados** (§4.1) e rodar o E2E completo, pois a web usa o mesmo cliente.
3. **R6 não seria provado como está:** o app só usaria `/autenticacao/*` e `/vinculos`, rotas **sem** `X-Barbearia`. Ao abrir a tela inicial, chamar `listarServicos(barbeariaId, { tamanho: 1 })`, leitura liberada aos três papéis, só para confirmar o acesso, **sem exibir serviços**. `403` → recarregar vínculos e avisar. Registrar como premissa.
4. **Termos:** as versões estão em `apps/web/sessao/documentos.ts` e a API recusa versão desatualizada. Mover as duas constantes para `packages/cliente-api` e reexportar na web, sem duplicar. No app, telas próprias com o mesmo texto provisório; dois aceites separados, desmarcados.
5. **`verificar:contrato`:** `TESTING.md` §130 manda repetir a prova para o mobile. Estender `scripts/verificar-contrato.mjs` ao typecheck de `@corteo/mobile`. O script renomeia `componentes` (saúde), então o app precisa usar esse campo tipado, ou o script altera também um campo que o app use (ex.: `barbeariaNome`).
6. **Documentação que ainda diz "mobile na Fase 4":** `AGENTS.md`, `ARCHITECTURE.md`, `QA.md` §4, `DEVELOPMENT.md` e nota no ADR 0018. O quiz de 2026-12-22 pôs o esqueleto na Fase 1; corrigir na mesma mudança. Atualizar também `TESTING`, `SECURITY`, `API`, `DESIGN`, `DESIGN_SYSTEM`, `COMPLIANCE` (token no aparelho).
7. **ADR:** `0032-app-mobile-navegacao-armazenamento-testes.md`, `proposto`.
8. **Commits e PR:** RULES §2.3 proíbe atribuição de IA; prevalece sobre instrução genérica da ferramenta.

### 4. Decisões técnicas

#### 4.1 Cliente da API
- `criarClienteApi(baseUrl, opcoes?)`; sem opções, comportamento da web **idêntico**. Opção nativa: `{ modo: 'corpo', armazenamento: { ler, gravar, apagar }, cabecalhos?, tempoLimiteMs? }`. O pacote não importa Expo; o app injeta o SecureStore.
- Modo corpo: `credentials: 'omit'` explícito (o fetch do Expo usa `include` por padrão), sem cabeçalho CSRF. Aproveitar a promessa única de `renovar()`; `navigator.locks` já tem alternativa quando ausente.
- **Ordem na renovação:** gravar o refresh novo **antes** de liberar as chamadas em espera. Só apagar em `401`; rede ou 5xx preserva o token e mostra "Tentar novamente". Se a gravação falhar, manter o novo em memória; nunca reapresentar o antigo (reuso encerra a sessão).
- **Corrida sair × renovar:** `sair` espera a renovação em andamento e impede que ela regrave o token depois da remoção.
- Tempo limite com `AbortController`: 10 s em geral, 30 s em `renovar`. **Nunca repetir `renovar` automaticamente**; retry só em `GET`.
- `User-Agent` fixo `Corteo (Android)` ou `Corteo (iOS)`: sem ele, a lista de sessões tende a mostrar "Dispositivo desconhecido" (`domain/agente.ts`).
- **Compatibilidade (lida no código):** `openapi-fetch` 0.17 chama `fetch(Request)`; o fetch global do Expo 58 aceita `Request` e trata o corpo do polyfill. Não há API de DOM no pacote e o import de tipos some na compilação. A provar em execução: POST com corpo JSON e `204`.

#### 4.2 Versões (npm, 2026-12-23; Node 24.20 e TypeScript 6.0.3 compatíveis)

| Pacote | Versão | Situação |
| --- | --- | --- |
| `expo` / `react-native` / `react` | ~58.1 / 0.88.2 / **19.3.0 exato** | aprovado |
| `expo-router`, `expo-secure-store` | ~58.1, ~58.0.4 | aprovado |
| `nativewind` + `tailwindcss` | 4.2.7 + **3.4.19** | aprovado; a v4 exige Tailwind 3 e a v5 ainda é RC |
| `jest`, `jest-expo`, `@testing-library/react-native` | ~30.5.2, ~58.0, ^14.1 | aprovado |
| `react-native-reanimated`, `react-native-worklets` | 4.7.1, 0.13.3 | **extra**: exigidos pelo NativeWind |
| `react-native-screens`, `react-native-safe-area-context`, `expo-linking`, `expo-constants`, `expo-status-bar` | ~4.31.0, ~5.11.1, ~58.0 | **extra**: base do Expo Router (a status bar é do modelo Expo) |
| `test-renderer`, `@react-native/jest-preset`, `@jest/globals`, `@types/react` | ^1, 0.88.2, ^30, ~19.3 | **extra**, só dev: peers e tipos |

- Os extras são peers ou acompanhantes dos aprovados, não escolhas novas; listar no ADR e no relatório. Não usar `latest` avulso: RN 0.89, Reanimated 4.9 e Worklets 0.15 estão fora do conjunto do SDK 58. Conferir com `expo install --check`.
- `expo` 58.1.5, `expo-router` 58.1.2 e `jest-expo` 58.0.18 saíram em 2026-12-22 ~20h UTC. Se a idade mínima do pnpm barrar, usar 58.1.4 / 58.1.1 / 58.0.17 ou esperar; evitar novas exceções.
- React 19.3.0 no app e ^19.3.1 na web coexistem; não igualar à força.

#### 4.3 Monorepo, gates e CI
- `apps/*` já está no workspace: `pnpm-workspace.yaml` só muda se algum script de build pedir decisão em `allowBuilds`. Começar com o `node_modules` isolado do pnpm; **não** mudar para `hoisted` (afeta tudo). Se `react-native-css-interop` não resolver, declará-lo como dependência direta.
- Scripts de `@corteo/mobile`: `start`, `android`, `lint`, `typecheck`, `test` (`jest`) e `build` = `expo export --platform android --platform ios`. O export dispensa SDK Android e macOS e prova Metro + `cliente-api` no gate 2; não prova execução em iOS.
- Os scripts raiz são recursivos: lint, tipos e build entram no job `gate`; `pnpm test` entra no `complementar`, **fora do gate** (decisão G4). O YAML do CI não precisa mudar; conferir o tempo (limite de 30 min). `deps:verificar` só cobre a API.
- Ignorar `.expo/`, `expo-env.d.ts`, `android/` e `ios/` em ESLint, Prettier e Git. Raiz é ESM: configs CommonJS em `.cjs`; `require` viola a regra do lint, então usar `.mjs`/`.ts` onde a ferramenta aceitar ou exceção só para esses arquivos.
- `tsconfig` estende a base com ajustes como os da web (`Bundler`, `jsx`, sem decorators, `types` próprios). Não ligar rotas tipadas: dependem de arquivo gerado ausente no CI.

#### 4.4 Endereço da API
- `EXPO_PUBLIC_API_URL` em `apps/mobile/.env` (o Expo não lê o `.env` da raiz), com `.env.example` versionado. Em desenvolvimento, padrão `http://10.0.2.2:3000` no Android e `http://localhost:3000` no iOS; fora dele, variável ausente é erro claro. A API já escuta em todas as interfaces.
- HTTP simples só em desenvolvimento, pelo Expo Go. Build de loja exige HTTPS (Fase 4). Variável `EXPO_PUBLIC_*` é pública: nunca pôr segredo.

#### 4.5 Interface e segurança
- **Alvo de toque:** o `rem` padrão do NativeWind no nativo é 14, então `h-12` dá **42**, abaixo do mínimo. Usar constante de 48 em `style` (`minHeight`/`minWidth`) nos componentes base: atende às duas plataformas e é testável, pois o Jest não calcula layout nem processa o CSS do NativeWind.
- Tokens num único arquivo TS, usado pelo Tailwind e pelos testes, reaproveitando as cores neutras de `apps/web/app/globals.css` (claro e escuro); teste unitário de contraste (4,5:1 em texto).
- Rotas protegidas pelo estado da sessão no Expo Router. Nunca pôr e-mail, senha, código ou token em parâmetro de rota.
- SecureStore com `WHEN_UNLOCKED_THIS_DEVICE_ONLY`. No iOS o Keychain pode sobreviver à desinstalação: registrar como não verificado.
- Nenhum `console.*` em `apps/mobile` (regra `no-console` no ESLint) e nenhum corpo de erro bruto na tela.

### 5. Fatias

| # | Fatia | Req. | Testes |
| - | ----- | ---- | ------ |
| 1 | App sobe com Router, NativeWind e Jest; tela de login chama `obterSaude`; scripts, ignores e `verificar:contrato` | R1, R9 | Componente: login renderiza, estados da saúde; `build` exporta Android e iOS; gates 1 e 2; `verificar:contrato`; abrir no emulador, se já instalado |
| 2 | Modo `corpo` no `cliente-api`; login, restaurar, renovar, sair | R3, R4, R10 | Unitário (fetch falso): sem cookie nem CSRF; N chamadas = 1 renovação; grava antes de liberar; `401` apaga, rede preserva; sair × renovar; sair sem rede apaga. Componente: login válido, inválido, `429`, remontar mantém. **E2E Playwright completo** (web sem regressão) |
| 3 | Cadastro, termos e login automático | R2, R10 | Componente: erros por campo, `409`, aceites desmarcados e obrigatórios, versões enviadas, sucesso parcial, dados mantidos após falha de rede |
| 4 | Entrada por código e vazio | R5 | Componente: válido, `404` com mensagem única, `409` recarrega vínculos, `429`, vazio |
| 5 | Escolha da barbearia e confirmação de acesso | R6 | Unitário: `X-Barbearia` muda após a troca; componente: um vínculo é automático, dois pedem escolha, id guardado inválido, `403` recarrega |
| 6 | Início por papel | R7 | Componente: cliente, barbeiro, administrador → web, trocar e sair |
| 7 | Tema, acessibilidade, log, docs, ADR e checklist | R8, R9, R10 | Componente: claro e escuro, rótulos, alvo ≥ 48; contraste; espião de `console` no fluxo completo sem e-mail, senha ou token; checklist §6 |

E2E nativo fica fora (exceção em RULES §2.4).

### 6. Checklist manual no emulador
**Situação: não executado.** **Preparo** (`DEVELOPMENT.md` §0.0): instalar o Android Studio com SDK, Platform-Tools e um AVD com Google Play; definir `ANDROID_HOME` (ex.: `D:\Android\Sdk`) e pôr `platform-tools` no `PATH`; `adb devices` deve listar o emulador. O Expo Go do SDK 58 é instalado pelo próprio Expo CLI; não é preciso compilar o app.

1. `pnpm db:up`, `db:papeis`, `db:migrate`; criar duas barbearias (`barbearia:criar`); subir API e web; `pnpm --filter @corteo/mobile run android`.
2. No navegador do emulador, abrir `http://10.0.2.2:3000/v1/saude`. Se falhar: `adb reverse tcp:3000 tcp:3000` e `EXPO_PUBLIC_API_URL=http://localhost:3000`.
3. Cadastro com dados fictícios: sem aceite, senha fraca, e-mail repetido, válido → entra e vê "Informe o código da sua barbearia".
4. Código inválido (mensagem única); código válido → nome da barbearia e papel "cliente".
5. Fechar o app à força e reabrir → continua logado.
6. Segundo código → trocar de barbearia → os dados mudam.
7. Papéis: `vinculo:criar-administrador` em conta **ainda sem vínculo** naquela barbearia → orientação para a web; pela web, mudar um vínculo para barbeiro → **fechar e reabrir o app** → mostra o papel (o app não recarrega os vínculos sozinho).
8. Renovação: esperar mais de 15 min e agir → segue sem login. Encerrar a sessão pela web → próxima ação leva ao login.
9. Modo avião: erro com "Tentar novamente", sem perder o digitado nem a sessão; sair sem rede → login e aviso.
10. Tema escuro e claro; TalkBack nos controles; fonte ampliada; um AVD pequeno e um grande; teclado aberto no login, cadastro e código sem cobrir o campo nem o botão.
11. `adb logcat` durante o fluxo: sem e-mail, senha ou token. Sair, reabrir → login.
12. Registrar no modelo de `QA.md` §7, sem dados pessoais, com "**iOS: não verificado (sem macOS); só o bundle foi gerado**".

## Contexto
O app mobile único (clientes e barbeiros) ainda não existe. Esta spec cria `apps/mobile` com cadastro, login, entrada na barbearia por código e tela inicial por papel, e valida cedo que o cliente OpenAPI gerado (0001) funciona no React Native e que o cabeçalho `X-Barbearia` (0005) chega correto. Todas as telas das Fases 2 a 4 crescem sobre este esqueleto.

## Objetivo
Uma pessoa instala o app (Android e iOS, aparelho ou emulador), cria a conta, entra, informa o código da barbearia, vê o nome da barbearia e o seu papel e sai; a sessão sobrevive ao fechamento do app.

## Não-objetivos
Agendamento, agenda do barbeiro, planos, perfil e push; recuperação de senha no app; deep link; experiência do administrador no app (0037); build de lojas e EAS (Fase 4); identidade visual própria da marca; E2E nativo (só testes de componente).

## Usuários e permissões
Cliente e barbeiro (experiência no app). Administrador: vê orientação para usar a web (R7) até a 0037, que a substitui. A conta é global; o papel vem do vínculo; todas as chamadas de negócio enviam `X-Barbearia` da barbearia ativa (ADR 0005). Tokens só no armazenamento seguro do dispositivo.

## Fluxos e estados
- **Caminho feliz:** cadastrar → logar → informar o código → tela inicial da barbearia → sair.
- **Vazio:** conta sem vínculo vê "Informe o código da sua barbearia".
- **Carregando:** indicadores nas ações; botões bloqueados durante o envio.
- **Erro:** validação por campo, credenciais inválidas, código "não encontrada" (mensagem única), sem rede com "Tentar novamente", sessão expirada → login.
- **Sucesso parcial:** conta criada mas falha antes do login → login normal.
- **Cancelamento/retry:** voltar sem perder o digitado; repetir ações após falha de rede.

## Requisitos
| ID  | Requisito | Prioridade | Critério de aceite |
| --- | --------- | ---------- | ------------------ |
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

## Contratos de dados
Sem tabelas novas (o app não tem banco local). Consome: cadastro e login (0003), `POST` de entrada por código e consulta dos próprios vínculos (0005 R5 e R13), tudo pelo cliente gerado. Estado local: par de tokens (armazenamento seguro), barbearia ativa (preferência não sensível), tema. **PII:** nome e e-mail só em memória de tela; senha nunca persistida; retenção local = até o logout.

## Integrações
API própria via cliente gerado (`packages/`), timeout curto com retry só em leitura idempotente; renovação do token com fila única (várias chamadas simultâneas aguardam o mesmo refresh). Falha: sem rede → estado de erro com "Tentar novamente"; refresh recusado → limpa tokens e vai ao login. Sem integração de terceiros nesta spec.

## Decisões e premissas
- Decisão (spec): tokens no armazenamento seguro da plataforma; escolhas de navegação, armazenamento seguro e runner de testes de componente entram em ADR.
- Decisão (mapa): identidade visual neutra (tokens do design system); cliente gerado compartilhado em `packages/`.
- Premissa (reversível): após o cadastro, o app faz login automático com as credenciais digitadas (R2 admite as duas formas); impacto: só a navegação inicial.
- Premissa (reversível): bibliotecas candidatas Expo Router, `expo-secure-store`, Jest com `@testing-library/react-native`; impacto: dependências do mobile; confirmar antes de adicionar (spec §11).
- Dúvida em aberto: como verificar o iOS sem macOS (serviço de build e custos a conferir) — não bloqueante.
- Dúvida em aberto: paleta com contraste conferido (A DEFINIR em `DESIGN.md`) — não bloqueante.

## Abordagem
1. Criar o workspace `apps/mobile` (Expo, TypeScript, NativeWind) e ligá-lo ao pnpm workspace e ao cliente gerado.
2. Implementar o cliente HTTP do app: injeção do `Authorization` e do `X-Barbearia`, renovação com fila única e tratamento de `problem+json`.
3. Implementar o armazenamento seguro de tokens e a máquina de estados de sessão (sem sessão, autenticado sem vínculo, autenticado com barbearia ativa).
4. Montar as telas de cadastro, login, código, escolha de barbearia e início por papel, com tokens neutros de tema claro e escuro.
5. Escrever os testes de componente por tela e estado, o teste de área tocável e o de ausência de dados pessoais em log.
6. Executar o checklist manual de `QA.md` §5 (mobile) e registrar a evidência; atualizar `QA.md` e `DEVELOPMENT.md` com os comandos do mobile; escrever o ADR.

## Fatias de implementação
| # | Fatia | Requisitos | Testes | Status |
| - | ----- | ---------- | ------ | ------ |
| 1 | Caminho mais fino: `apps/mobile` sobe, abre o login e chama uma função tipada do cliente gerado (ex.: saúde da API), com o runner de componente configurado | R1, R9 | Componente: a tela de login renderiza; integração leve: a função tipada é chamada com a base URL configurada; gate de tipos e lint (comandos A DEFINIR na 0001) | concluída |
| 2 | Sessão: login, logout, armazenamento seguro, renovação transparente | R3, R4, R10 | Componente: login válido/ inválido, sair remove tokens, sessão persiste ao remontar; unitário: fila única de refresh, refresh recusado → login; teste de log sem PII | concluída |
| 3 | Cadastro com aceite dos termos e login automático | R2, R10 | Componente: validação por campo, termos obrigatórios, sucesso parcial → login normal | concluída |
| 4 | Entrada por código e vazio "sem vínculo" | R5 | Componente: código válido cria vínculo e segue; inválido mostra mensagem única; estado vazio | concluída |
| 5 | Escolha da barbearia ativa e cabeçalho em todas as chamadas | R6 | Unitário: o cliente HTTP envia `X-Barbearia` da barbearia ativa; componente: trocar muda os dados exibidos | concluída |
| 6 | Início por papel (cliente, barbeiro, administrador→web) | R7 | Componente: nome da barbearia e papel; mensagem do administrador | concluída |
| 7 | Tema, estados, acessibilidade e fechamento (checklist manual, docs, ADR) | R8, R9, R10 | Componente: tema escuro, rótulos, área tocável 44 pt/48 dp; manual: checklist `QA.md` §5 em Android e iOS (quando possível); E2E nativo fora do escopo | concluída (checklist manual pendente) |

## Arquivos previstos
- `apps/mobile/` (`app/` rotas, `src/api`, `src/sessao`, `src/telas`, `src/tema`, config Expo e NativeWind) — o app
- `packages/<cliente-api>` — consumido; ajuste só se o cliente gerado falhar no React Native (então ADR e devolução ao `breakdown-specs`)
- `pnpm-workspace.yaml`, `package.json` raiz — incluir o workspace
- `.docs/QA.md`, `.docs/DEVELOPMENT.md`, `.docs/DESIGN.md` (se precisar) — comandos e escolhas do mobile
- `.adrs/NNNN-app-mobile-navegacao-armazenamento-testes.md` — escolhas do mobile

## Testes
- Unitário: cliente HTTP (cabeçalhos, refresh com fila única), máquina de sessão.
- Integração: chamada tipada contra a API local (login real em ambiente de desenvolvimento) — sem E2E.
- E2E: nenhum (exceção registrada: só teste de componente; E2E mobile na Fase 4). O E2E Playwright da web/API não muda nesta spec.
- Manual: checklist mobile de `QA.md` §5 (Android, iOS quando possível, temas, estados) com evidência no modelo de `QA.md` §7.

## Riscos e rollback
- Risco: cliente OpenAPI incompatível com o React Native → validar na fatia 1; se falhar, ADR e devolver ao `breakdown-specs`.
- Risco: iOS indisponível (sem macOS) → registrar a limitação, testar Android e simulador quando possível.
- Risco: token fora do armazenamento seguro → teste de remoção no logout e revisão da fatia 2.
- Rollback: a spec só adiciona `apps/mobile` (e dependências do mobile); reverter o PR remove o app sem tocar a API nem a web.

## Critério de pronto
- [ ] Critérios de aceite R1–R10 e os 6 critérios da §6 da spec verificados.
- [x] Suíte de componente passando; gates de `QA.md` §3 (lint/formatação, lint+tipos+build, E2E) passando com os comandos da 0001.
- [x] Checklist manual em Android executado (evidência abaixo). iOS não verificado (sem macOS).
- [x] `QA.md` e `DEVELOPMENT.md` com os comandos do mobile; ADR do mobile criado.
- [x] Nenhum dado pessoal, senha ou token em log.
- [x] Nenhuma pergunta bloqueante aberta; status do plano promovido pelo responsável/Advisor.

## Perguntas abertas
| Pergunta | Impacto | Bloqueante? | Quem decide |
| -------- | ------- | ----------- | ----------- |
| Validação do plano pelo Advisor (Opus) ainda pendente; status só passa a `pronto para implementar` com ela | liberar código | Sim (para implementar) | Bruno Lucildo / Advisor |
| Comandos dos gates de `QA.md` estão "A DEFINIR" até a 0001 criá-los | gates e CI | Sim (para implementar, até a 0001) | Bruno Lucildo |
| Bibliotecas de navegação, armazenamento seguro e testes de componente (dependências do mobile) | ADR e `package.json` | Não (confirmar antes de adicionar) | Bruno Lucildo |
| Como rodar no iOS sem macOS e custos do plano gratuito (a conferir no provedor) | verificação em iOS | Não | Bruno Lucildo |
| Paleta com contraste conferido | acessibilidade | Não | Bruno Lucildo |

## Evidência do checklist em Android (2026-12-23)

- Ambiente: local; Windows 11; emulador Android 17 (API 37, 1080x2400); Expo Go 58.0.7; commit 19c210e.
- Passou: cadastro e erros, código, troca de barbearia, papéis, renovação após 15 min, sessão encerrada pela web, modo avião, sair sem rede, tema claro e escuro, fonte 2,0, logcat sem e-mail, senha ou token do app.
- Ressalvas: o app só alcançou a API depois da permissão de rede local (abaixo); TalkBack em parte e sem áudio; telas pequena e grande simuladas por `wm size`; no cadastro, o botão "Criar conta" fica atrás do teclado até rolar; estado de carregando não observado; iOS não verificado.
- **Android 17 com Expo Go:** sem a permissão, o app mostra "Sem conexão com o servidor", embora o navegador do emulador abra a API. Contorno verificado: `adb shell pm grant host.exp.exponent android.permission.ACCESS_LOCAL_NETWORK`. Build próprio precisa declarar a permissão (Fase 4).
