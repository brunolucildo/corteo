# 0032 — App mobile: navegação, armazenamento, testes e cliente em modo corpo

- **Status:** proposto
- **Data:** 2026-12-23

## Contexto
A spec 0010 cria `apps/mobile` (Android e iOS, cliente e barbeiro) com cadastro, login, entrada por código e início por papel. A API já atende cliente não-web (`modo: "corpo"`, ADR 0023); faltava o cliente tipado. O pnpm usa `node_modules` isolado, então o app precisa declarar tudo o que importa. Não há SDK Android na máquina onde o código foi escrito nem macOS.

## Decisão
1. **Base:** Expo SDK 58, React Native 0.88, NativeWind 4 com Tailwind 3 (a v4 exige Tailwind 3; a v5 ainda era RC). Desenvolvimento pelo Expo Go; sem build de loja (Fase 4).
2. **Navegação:** Expo Router, com `Stack.Protected` pelo estado da sessão. Sem rotas tipadas (dependem de arquivo gerado ausente no CI). Nada de e-mail, senha, código ou token em parâmetro de rota.
3. **Armazenamento:** `expo-secure-store` com `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, só para o refresh e o id da barbearia escolhida (evita AsyncStorage). O token de acesso fica em memória.
4. **Testes:** Jest com `jest-expo` e React Native Testing Library. Sem E2E nativo (exceção de `RULES.md` §2.4). O Jest não processa o CSS do NativeWind: o teste de tema compila o CSS com a CLI do Tailwind, e o alvo de toque é conferido pelo `minHeight` em `style`.
5. **Cliente da API:** `criarClienteApi(baseUrl, opcoes?)`. Sem opções, a web se comporta como antes. Com `{ modo: 'corpo', armazenamento, cabecalhos?, tempoLimiteMs? }`: sem cookie (`credentials: 'omit'`) nem cabeçalho de CSRF; o refresh novo é gravado antes de liberar quem espera; só `401` apaga (rede e 5xx preservam); `401` mesmo após renovar apaga o refresh; sair espera a renovação em andamento e sempre apaga os tokens locais; tempo limite de 10 s (30 s na renovação), repetição só de `GET`, nunca da renovação. O pacote não importa Expo: o app injeta o cofre.
6. **Endereço da API:** `EXPO_PUBLIC_API_URL` em `apps/mobile/.env`; em desenvolvimento, padrão `http://10.0.2.2:3000` (Android) e `http://localhost:3000` (iOS); fora dele, obrigatório.
7. **Termos:** as versões dos documentos passam a viver em `packages/cliente-api`; a web as reexporta.

### Dependências (versões instaladas em 2026-12-23)

| Pacote | Versão no manifesto | Motivo |
| --- | --- | --- |
| `expo` | ~58.1.4 | plataforma |
| `react-native` / `react` | 0.88.2 / 19.3.0 (exatas) | conjunto do SDK 58 |
| `expo-router`, `expo-secure-store` | ~58.1.1, ~58.0.4 | navegação e cofre |
| `nativewind` / `tailwindcss` (dev) | 4.2.7 / 3.4.19 | estilo |
| `jest`, `jest-expo`, `@testing-library/react-native` (dev) | ~30.5.2, ~58.0.17, ^14.1.1 | testes |
| `react-native-reanimated`, `react-native-worklets`, `react-native-css-interop` | 4.7.1, 0.13.3, 0.2.7 | acompanhantes do NativeWind (o último é importado pelo código transformado) |
| `react-native-screens`, `react-native-safe-area-context`, `expo-linking`, `expo-constants`, `expo-status-bar` | ~4.31.0, ~5.11.1, ~58.0.17, ~58.0.16, ~58.0.6 | acompanhantes do Expo Router e do modelo Expo |
| `babel-preset-expo` (dev) | ~58.0.30 | exigido pelo `babel.config.js` com pnpm isolado (já é dependência do `expo`) |
| `test-renderer`, `@react-native/jest-preset`, `@jest/globals`, `@types/react` (dev) | ^1.0.0, 0.88.2, ^30.4.0, ~19.3.4 | peers e tipos |
| `vitest` (dev, em `packages/cliente-api`) | ^5.1.2 | testes do cliente (já usado no repositório) |

`pnpm-workspace.yaml`: `overrides` fixa `@react-native/metro-config` em 0.88.2 (o peer automático trazia 0.89.1) e `allowBuilds` marca `@parcel/watcher: false` (binários vêm de pacotes opcionais).

## Alternativas consideradas

| Alternativa | Prós | Contras | Por que não |
| --- | --- | --- | --- |
| `StyleSheet` sem NativeWind | menos dependências | não reaproveita tokens do Tailwind | decisão anterior pelo NativeWind (`DESIGN_SYSTEM.md`) |
| React Navigation direto | mais controle | mais código para rotas protegidas | o Expo Router é o padrão do Expo |
| Persistir também o token de acesso | menos renovações ao abrir | mais superfície no aparelho | o acesso dura 15 min e se renova |
| Segundo cliente HTTP no app | isolado da web | duplica renovação e erros | um só cliente, com opção de modo |
| `node-linker=hoisted` | menos problemas de resolução | afeta todo o monorepo | o isolado funcionou |

## Consequências
- Positivas: um só contrato tipado (mudar o OpenAPI quebra web e app, `verificar:contrato`); a API não mudou.
- Negativas: `expo`, `expo-router`, `expo-linking` e `jest-expo` ficaram um patch abaixo do recomendado pela idade mínima de release do pnpm (`expo install --check` aponta); aviso de peer `react-dom` 19.3.1 com `react` 19.3.0; o `build` (`expo export`) prova o bundle, não a execução.
- Pendências: execução em emulador ou aparelho (checklist do plano 0010); iOS não verificado; no iOS, o Keychain pode sobreviver à desinstalação (não verificado); resposta de renovação perdida obriga novo login (risco do ADR 0023).
