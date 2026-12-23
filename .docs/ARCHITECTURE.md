# ARCHITECTURE — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo.
> **Status:** alvo, com o esqueleto (spec 0001) e o núcleo de barbearia e isolamento por tenant (spec 0002) implementados, além dos módulos `identidade-acesso` (specs 0003 a 0005), `servicos` (spec 0006), `profissionais` (spec 0007), `clientes` (spec 0009) e `agendamentos` (núcleo, spec 0011); os outros quatro não existem
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Visão

Plataforma SaaS multi-tenant para barbearias, composta por **web administrativa**, **app mobile único** (cliente e barbeiro) e **API**, todos em TypeScript, organizados em um monorepo, com backend em **monólito modular**.

## 2. Escopo deste documento

Tudo aqui é **alvo**, exceto o que a seção 4 marca como implementado. Hoje, em `apps/api/src/modules/`, existem só `identidade-acesso`, `servicos`, `profissionais`, `clientes` e `agendamentos`; do mobile, só o esqueleto de acesso (`apps/mobile`, spec 0010, ADR 0032).

## 3. Stack

| Camada | Tecnologia | Versão | Observação |
| --- | --- | --- | --- |
| Linguagem | TypeScript | 6.0.3 (premissa, ADR 0016) | em web, mobile e backend |
| Runtime | Node.js | 24.20.0 (premissa) | `engines`: `>=24` |
| Web | Next.js, React, Tailwind CSS, shadcn/ui | Next 16 e React 19 instalados; Tailwind e shadcn/ui ainda não | administração e acesso web de cliente |
| Mobile | React Native, Expo, NativeWind, Expo Notifications | A DEFINIR | Android e iOS, base única |
| Backend | NestJS | 12 (`^12.7.6`) | ADR 0001 |
| Banco | PostgreSQL | 18 (`postgres:18-alpine`, premissa) | ADR 0002; driver `pg` 8 |
| ORM e migrations | Drizzle | `drizzle-orm` 0.45 e `drizzle-kit` 0.31 | ADR 0007 e 0019 |
| Jobs | pg-boss (fila no PostgreSQL) | A DEFINIR | ADR 0008 |
| Contrato | REST com OpenAPI gerado e cliente tipado gerado | `@nestjs/swagger` 12, `openapi-typescript` 7, `openapi-fetch` 0.17 (premissa) | ADR 0011 e 0016 |
| Tempo real | SSE | — | ADR 0012 |
| Monorepo | pnpm workspaces | pnpm 12.18.0 | ADR 0010 e 0018 |
| Gateway | Mercado Pago, atrás de interface | — | ADR 0015 |
| E-mail | Resend | — | `INTEGRATIONS.md` |
| Arquivos | Supabase Storage | — | `INTEGRATIONS.md` |
| E2E | Playwright (web e API) | `@playwright/test` ^1.66 | regra fixa do fluxo |
| Testes e qualidade | Vitest 5, ESLint 10, Prettier 3, dependency-cruiser 18, Husky 9 | premissa não confirmada | ADR 0016 |

> Versões: as da coluna acima vêm dos manifestos (`package.json`); as marcadas como premissa dependem da aceitação dos ADRs 0016 a 0020. Versões do mobile (Expo SDK 58, NativeWind 4, Tailwind 3) no ADR 0032. ⚠ A DEFINIR: versões de Tailwind e shadcn/ui na web e de pg-boss (ainda não instalados) — dono: Bruno Lucildo
> ⚠ A DEFINIR: Redis — o contexto inicial diz "quando necessário"; hoje nenhum caso de uso o exige (jobs usam pg-boss) — impacto: infraestrutura — dono: Bruno Lucildo

## 4. Estrutura do repositório (alvo e estado atual)

```
apps/
  api/        NestJS; módulos em apps/api/src/modules/
  web/        Next.js
  mobile/     Expo / React Native
packages/     código compartilhado (contratos, cliente gerado etc.)
```

**Estado atual (spec 0001):** existem `apps/api`, `apps/web`, `apps/mobile` (spec 0010: `app/` com as rotas e `src/` com `api`, `sessao`, `telas`, `componentes` e `tema`) e `packages/cliente-api` (cliente tipado gerado do OpenAPI; arquivos gerados não versionados), além de `e2e/`, `scripts/`, `docker-compose.yml` e `.github/`. **Faltam:** quatro dos nove módulos em `apps/api/src/modules/` (existem `identidade-acesso`, spec 0003, `servicos`, spec 0006, `profissionais`, spec 0007, e `clientes`, spec 0009) e qualquer outro pacote em `packages/`. Na API, `src/saude/` (rota de saúde), `src/shared/` e `src/infrastructure/` ficam fora dos módulos. A spec 0002 acrescentou `src/nucleo/` (núcleo da plataforma: hoje só `barbearia/`, com `domain`, `application` e `infrastructure`, fora dos nove módulos e da RLS), `src/cli/` (CLI que usa o papel administrativo) e, em `apps/api/`, `scripts/` (`db-papeis.ts`) e `test/` (helpers dos testes de integração). Detalhes: `DEVELOPMENT.md` §0.1 e ADR 0018.

> ⚠ A DEFINIR: nomes e conteúdo de pacotes futuros em `packages/` além de `cliente-api` — impacto: fronteiras entre apps — dono: Bruno Lucildo

## 5. Backend: monólito modular em camadas

### 5.1 Módulos (pasta `apps/api/src/modules/<modulo>`)

| Módulo | Domínio original |
| --- | --- |
| `identidade-acesso` | Identity & Access |
| `clientes` | Customers |
| `profissionais` | Professionals |
| `servicos` | Services |
| `agendamentos` | Scheduling |
| `assinaturas` | Subscriptions |
| `pagamentos` | Payments |
| `financeiro` | Financial (inclui estimativa e fechamento de comissão) |
| `notificacoes` | Notifications |

### 5.2 Camadas dentro de cada módulo

`domain`, `application`, `infrastructure`, `presentation`.

**Regras de dependência (apontam para dentro):**

| A camada | pode importar | não pode importar |
| --- | --- | --- |
| `domain` | apenas o próprio `domain` | `application`, `infrastructure`, `presentation`, frameworks, banco |
| `application` | `domain` do próprio módulo; contratos públicos de outros módulos | `infrastructure`, `presentation` |
| `infrastructure` | `domain` e `application` do próprio módulo | `presentation` |
| `presentation` | `application` do próprio módulo | `infrastructure`, `domain` diretamente |

A tabela acima foi confirmada pelo responsável em 2026-12-22 (G4 do bloco 1).

### 5.3 Regras de mapeamento (aprovadas)

1. **Um caso de uso por fluxo** (um arquivo ou classe por caso de uso, na camada `application`).
2. **Controller sem regra de negócio:** só traduz HTTP e chama um caso de uso.
3. **Repositório:** a interface fica em `domain`; a implementação, em `infrastructure`.

### 5.4 Comunicação entre módulos (ADR 0003)

- **Consultas:** por **contrato público** do módulo (interface pequena). Nenhum módulo importa as camadas internas de outro.
- **Efeitos colaterais:** por **eventos de domínio no mesmo processo** (ex.: atendimento concluído gera estimativa de comissão e notificação).

> **Decidido (2026-12-22, Fase 2):** garantia **híbrida**: eventos gravados em tabela na mesma transação do dado e processados por job (pg-boss), com repetição em falha, para notificações e comissão; o SSE (efêmero) sai da memória após o commit. Consumidores idempotentes. ADR na spec 0020.

### 5.5 Verificação automática

Aprovada como **gate-alvo**. Ferramenta escolhida na spec 0001: **dependency-cruiser** 18 (`.dependency-cruiser.cjs`, comando `pnpm deps:verificar`; `pnpm deps:verificar:prova` prova que ele detecta violação). Cobre as regras de 5.2 (aplicadas a `modules/<nome>/` e a `nucleo/<nome>/`), a proibição de importar camadas internas de outro módulo (5.4) e ciclos, e três regras da spec 0002: `nucleo-so-por-application` (fora do núcleo, só a camada `application` de um núcleo é importável), `api-sem-cli` (nada em `src/` fora de `src/cli/` importa a CLI) e `api-sem-conexao-administrativa` (só `src/cli/` e os `*.spec.ts` importam arquivos `-admin.ts`). Roda **fora do gate de merge** (`QA.md` §3), no job informativo do CI. As regras são exercitadas pelo código real dos módulos `identidade-acesso`, `servicos` e `profissionais`. Premissa não confirmada (ADR 0016).

## 6. Dados e multi-tenancy

- Banco único, `tenant_id` em toda tabela de negócio e **Row-Level Security** do PostgreSQL como segunda barreira, além do filtro na aplicação (ADR 0004).
- **Conta global** com **vínculo por barbearia**; o papel vive no vínculo (ADR 0005).
- Datas em **UTC** no banco; **fuso por barbearia**; moeda BRL; interface em pt-BR.
- **Conflito de agenda:** restrição de exclusão no PostgreSQL por profissional (ADR 0009).
- Detalhes em `DATA.md`.

### 6.1 Propagação do tenant e núcleo (spec 0002, ADR 0020 `proposto`)

- A barbearia da requisição chega ao banco por `set_config('app.tenant_id', id, true)`, local à transação; a política RLS lê essa configuração e, sem ela, devolve zero linhas.
- A porta `ExecutorTransacional` (`src/shared/executor-transacional.ts`) é o único caminho de acesso do papel de aplicação; a implementação `ExecutorTransacionalPostgres` (`src/infrastructure/executor-transacional-postgres.ts`) usa `pool.connect()` próprio, descarta conexão em falha de protocolo e recusa papel com `SUPERUSER` ou `BYPASSRLS` (falha fechada).
- Dois papéis de banco: `corteo_app` (API) e `corteo_admin` (migrations e CLI), criados por `pnpm db:papeis`. Detalhes em `DATA.md` §6.
- `src/nucleo/barbearia/`: domínio (código de entrada, fuso IANA, estado), casos de uso (`CriarBarbearia`, `ConsultarBarbeariaPorCodigo`), leitura pelo papel da aplicação (`LeituraBarbeariaPostgres`) e escrita só administrativa (`RepositorioBarbeariaAdmin`, usada só pela CLI). O `BarbeariaModule` expõe apenas a consulta por código.

### 6.2 Módulo `identidade-acesso` e autenticação (spec 0003, ADRs 0021 a 0023 `proposto`)

- `src/modules/identidade-acesso/{domain,application,infrastructure,presentation}`: domínio (e-mail, nome, senha, cadastro, consentimento, sessão, agente, limites; recebe `agora: Date`), casos de uso (cadastrar, entrar, renovar, sair, listar e encerrar sessões, autenticar acesso, obter conta) sobre portas (`HashSenha`, `TokenAcesso`, `GeradorRefresh`, repositórios), repositórios Postgres e Argon2/`jose` em `infrastructure`, controlador e DTOs em `presentation`. Contrato público em `index.ts`.
- **Guarda global** em `src/shared/autenticacao/` (`GuardaAutenticacao`, decorators `@Publica()` e `@ContaAutenticada()`, porta `VerificadorAcesso`): nega por padrão; abertas só saúde, cadastro, entrar, renovar, sair e as duas rotas de recuperação de senha. A guarda confere a sessão por PK a cada requisição.
- Portas e lógica puras em `src/shared/` (`Relogio`, `LimiteRequisicoes`, `ExecutorTransacional`, `configuracao.ts`); implementações em `src/infrastructure/` (`RelogioSistema`, `LimiteRequisicoesPostgres`, esquema Drizzle das cinco tabelas de identidade, todas globais). Segredos validados em `main.ts`, não no `AppModule`.
- **Recuperação de senha (spec 0004, ADR 0024 `proposto`):** porta `EnviadorEmail` em `application/portas.ts`; adaptadores `CapturaArquivoEnviadorEmail` (dev/testes) e `ResendEnviadorEmail` (HTTP direto, sem SDK), escolhidos por `EMAIL_ADAPTADOR`; o pedido responde `202` fixo e o trabalho roda depois da resposta em `TrabalhoSegundoPlano` (em processo; risco aceito: queda perde o envio); tabela global `redefinicao_senha`.
- Tabelas de identidade acessadas por `ExecutorTransacional.semBarbearia` (exceção da spec 0005: a gestão de acessos lê o nome em `conta` dentro de `comBarbearia`); a RLS não se aplica (conta global, ADR 0005); o isolamento entre contas é por filtro `conta_id` e teste com duas contas.

### 6.3 Vínculos, autorização e auditoria (spec 0005, ADRs 0025 e 0026 `proposto`)

- **Guardas globais:** `GuardaAutenticacao` e depois `GuardaBarbearia` (`src/shared/autenticacao/`), com as marcações `@Publica()`, `@SemBarbearia()` e `@Papeis(...)` e o parâmetro `@VinculoAutenticado()`. A segunda só valida o `X-Barbearia` pela porta `ResolvedorVinculo` (implementada no `identidade-acesso`) e não abre transação para o resto da requisição.
- **Executor:** `comConta(contaId, ...)` lê os próprios vínculos antes de haver barbearia; a política por conta é a única exceção ao isolamento por barbearia (`DATA.md` §8).
- **Contrato público do módulo** (`index.ts`, ampliado pela spec 0007, ADR 0029): `LocalizarContaPorEmail` (conexão própria), `GarantirVinculoBarbeiro` e `DesativarVinculoBarbeiro` (na transação de quem chama, reconfirmando o ator). `CriarVinculoBarbeiro` foi removido.
- **Eventos:** porta `PublicadorEventos` (`src/shared/eventos.ts`), em processo (`src/infrastructure/publicador-eventos-em-processo.ts`); publica após o commit, espera o consumidor e só registra a falha. `VinculoDeClienteCriado` (com `atorContaId`) é consumido por `clientes` (§6.7); a garantia por tabela e job é da spec 0020.
- **Auditoria:** `registrarAuditoria(tx, ...)` em `src/infrastructure/registro-auditoria.ts`, reutilizável pelas próximas fases.
- **CLI:** `vinculo:criar-administrador` (papel administrativo).

### 6.4 Módulo `servicos` (spec 0006, ADRs 0027 e 0028 `proposto`)

- `src/modules/servicos/{domain,application,infrastructure,presentation}`: domínio (categoria, serviço, textos), um caso de uso por fluxo (criar, alterar, consultar e listar, para categoria e serviço), portas de leitura/criação (`RepositorioCategoria`, `RepositorioServico`) e de alteração (`AlteracaoCategoria`, `AlteracaoServico`), repositórios Postgres, controllers e DTOs. A visibilidade de inativos por papel é decidida na `application`.
- **Tabelas** `categoria_servico` e `servico`, com `tenant_id` e RLS; FK composta impede categoria de outra barbearia; nada é apagado (`DATA.md` §9).
- **Travas:** desativar categoria trava a categoria (`FOR NO KEY UPDATE`) e depois conta os serviços ativos; criar, reativar ou trocar de categoria trava a categoria com `FOR SHARE`. Ordem: serviço, depois categoria. A unicidade de nome é do índice parcial, traduzida fora da transação.
- **Listagem:** primeiro uso de `src/shared/listagem.ts` (busca, estado e ordenação sobre `paginacao.ts`); o SQL fica na `infrastructure` do módulo (`API.md` §1.3).
- **Contrato público** (nasceu na spec 0007): `ServicosDaBarbearia` (`travarAtivos`, `resumir`), sempre na transação de quem chama. Sem eventos.

### 6.5 Módulo `profissionais` (spec 0007, ADR 0029 `proposto`)

- `src/modules/profissionais/{domain,application,infrastructure,presentation}`: um caso de uso por fluxo (criar, alterar, consultar, listar, associar e remover conta); a visibilidade por papel fica em `application/visao.ts`.
- **Dependências:** usa os contratos de `identidade-acesso` e `servicos`, na mesma transação; `index.ts` exporta só o `ProfissionaisModule`.
- **Tabelas** `profissional` e `profissional_servico` (`DATA.md` §10).
- **Travas:** profissional, depois vínculos ou serviços.
- **Compartilhado:** o SQL de listagem subiu para `src/infrastructure/listagem-sql.ts` e a normalização de nome para `src/shared/texto.ts`.

### 6.6 Horários no módulo `profissionais` e fuso no núcleo (spec 0008, ADR 0030 `proposto`)

- **Dentro de `profissionais`**, em subpastas `horarios/` das quatro camadas; composição em `horarios.providers.ts`; nada novo em `index.ts`.
- **Domínio puro:** `calcularDisponibilidadeConfigurada(regras, data, fuso)` e as validações; a Fase 2 reutiliza a função.
- **Fuso:** o núcleo ganhou a porta `FusoDaBarbearia` e o contrato `ConsultarFusoDaBarbearia.executar(tx, barbeariaId)`, exportado por `BarbeariaModule`, que lê na transação de quem chama. As conversões ficam em `src/shared/fuso.ts`, só com `Intl`.
- **Tabelas** `jornada_faixa`, `jornada_intervalo`, `folga`, `ausencia` e `bloqueio` (`DATA.md` §11).
- **Travas:** toda escrita trava o profissional antes de validar; a spec 0011 deve fazer o mesmo.

### 6.7 Módulo `clientes` (spec 0009, ADR 0031 `proposto`)

- `src/modules/clientes/{domain,application,infrastructure,presentation}`: um caso de uso por fluxo (criar, alterar, consultar, listar) e `GarantirClienteDaConta`; `index.ts` exporta só o `ClientesModule`.
- **Consumidor:** o módulo assina `VinculoDeClienteCriado` em `onModuleInit`; é idempotente, e a falha não desfaz o vínculo.
- **Dependências:** `ConsultarNomeDaConta` (`identidade-acesso`) e `ConsultarFusoDaBarbearia` (núcleo), na mesma transação. `email.ts` subiu para `src/shared/`.
- **Reconciliação:** migration `0013` e CLI `cliente:reconciliar` (`infrastructure/reconciliacao-clientes-admin.ts`, papel administrativo).
- **Tabela** `cliente` (`DATA.md` §12).

### 6.8 Módulo `agendamentos` (spec 0011, ADR 0033 `proposto`)

- Camadas completas; sem contrato público ainda. Domínio puro para leitura do pedido, cálculo do fim e matriz de cancelamento.
- Consome, sempre na transação de quem cria, `ServicosDaBarbearia.travarParaAgendar`, `ProfissionaisDaBarbearia` (trava, serviços executados, disponibilidade, nomes) e `ClientesDaBarbearia` (trava, nome). Sem JOIN entre módulos.
- A sobreposição é decidida pela restrição do banco; a ordem das travas é agendamento, profissionais, serviços, cliente.
- Grava `evento_dominio` (`src/infrastructure/registro-eventos.ts`) na transação e publica `AgendamentoCriado` e `AgendamentoCancelado` em processo após o commit. O job que consome a tabela é da spec 0020.
- **Horários disponíveis (spec 0012, ADR 0034 `proposto`):** grade e janela são domínio puro em `domain/disponibilidade/`; a consulta e a escolha de "qualquer profissional" usam os contratos `ServicosDaBarbearia.lerParaConsulta`, `ProfissionaisDaBarbearia.consultar`, `candidatos` e `horariosDe` e `ClientesDaBarbearia.estaAtivo`, com leitura em lote, sem trava na consulta. Na criação, uma transação por candidato.

### 6.9 Módulo transversal `tempo-real` (spec 0013, ADR 0035 `proposto`)

- Fora dos nove módulos de domínio; só `application` (filtro, mapeamento, conexões em memória, revalidação) e `presentation` (`GET /v1/eventos`). Nenhum módulo o importa.
- Assina o `PublicadorEventos` (`shared`) e lê escopo e fuso pelos contratos públicos de `profissionais`, `clientes` e do núcleo. A publicação não consulta o banco.
- `profissionais` publica `DisponibilidadeDoProfissionalAlterada` após o commit (jornada e exceções), sem gravar em `evento_dominio`.
- As conexões vivem na memória de **uma** instância; o desligamento as encerra antes de fechar o servidor.
- O cliente fica em `packages/cliente-api` e é o mesmo na web e no app.

## 7. Fronteiras e contratos

- API REST; OpenAPI gerado do NestJS; cliente tipado gerado para web e mobile (ADR 0011). Detalhes em `API.md`.
- Mobile: app **único** "Corteo"; o cliente entra em uma barbearia por código ou link.
- Tempo real: SSE do servidor para o cliente (ADR 0012), implementado no módulo transversal `tempo-real` (§6.9).

## 8. Integrações

Mercado Pago (gateway), Resend (e-mail), Supabase Storage (arquivos), Expo Notifications (push). Detalhes em `INTEGRATIONS.md`.

## 9. Operação

- Ambientes: local mais um ambiente publicado de demonstração (R5B).
- Hospedagem: **A DEFINIR** (spec de infraestrutura). Detalhes em `INFRASTRUCTURE.md`.

## 10. Decisões já tomadas (ADRs)

| ADR | Decisão | Status |
| --- | --- | --- |
| 0001 | Backend em TypeScript com NestJS | aceito |
| 0002 | PostgreSQL | aceito |
| 0003 | Monólito modular em camadas; contrato público e eventos | aceito |
| 0004 | Multi-tenant: banco único, `tenant_id` e RLS | aceito |
| 0005 | Identidade global com vínculo por barbearia | aceito |
| 0006 | Autenticação própria no NestJS | aceito |
| 0007 | Drizzle como ORM | aceito |
| 0008 | pg-boss para jobs | aceito |
| 0009 | Restrição de exclusão contra conflito de agenda | aceito |
| 0010 | Monorepo com pnpm | aceito |
| 0011 | OpenAPI gerado com cliente tipado | aceito |
| 0012 | SSE para tempo real | aceito |
| 0013 | Comissão estimada e fechamento mensal | aceito |
| 0014 | Anonimização no pedido de exclusão | aceito |
| 0015 | Mercado Pago atrás de interface | aceito |
| 0016 | Toolchain do esqueleto (testes, lint, tipos, contrato, dependências, logger) | proposto |
| 0017 | Formato de erro `problem+json`, correlação e log sem query string | proposto |
| 0018 | Organização do monorepo | proposto |
| 0019 | Migrations e contêiner próprio de teste | proposto |
| 0020 | Propagação do tenant, papéis de banco e executor transacional | proposto |
| 0021 | Autenticação: Argon2id, JWT de acesso, sessões e refresh em tabela | proposto |
| 0022 | Limite de requisições em tabela, com chave por HMAC e reserva atômica | proposto |
| 0023 | Token na web e proteção contra CSRF | proposto |
| 0024 | E-mail transacional e redefinição de senha | proposto |
| 0025 | Vínculos, cabeçalho `X-Barbearia`, leitura por conta e guardas | proposto |
| 0026 | Auditoria das operações administrativas | proposto |
| 0027 | Dinheiro em inteiro de centavos | proposto |
| 0028 | Convenção de listagem: paginação, busca, filtros e ordenação | proposto |
| 0029 | Associação conta–profissional e contratos entre módulos na mesma transação | proposto |
| 0030 | Horários recorrentes em minutos locais e disponibilidade configurada | proposto |
| 0031 | Clientes: ligação com a conta, consumidor do evento, reconciliação e máscara | proposto |
| 0032 | App mobile: navegação, armazenamento, testes e cliente em modo corpo | proposto |
| 0033 | Agendamentos: restrição de exclusão, ordem das travas, idempotência, tabela de eventos e 400 x 422 | proposto |
| 0034 | Horários disponíveis: grade de inícios, janela do cliente, "qualquer profissional" e leituras em lote | proposto |
| 0035 | Tempo real: SSE sobre `fetch`, filtro único, revogação por revalidação e instância única | proposto |

Os ADRs 0001 a 0015 foram aceitos no G4 do bloco 1 (2026-12-22). Os ADRs 0016 a 0035 estão `propostos`: só viram `aceito` com a decisão explícita do responsável.

## 11. Dívidas e lacunas conhecidas

- Hospedagem e tratamento de segredos em ambiente publicado seguem **A DEFINIR** (ver tabelas dos documentos). Versões, ferramenta de dependências, formato de erro da API e o modelo de papéis de banco são hoje premissas não confirmadas (ADRs 0016 a 0020).
- E2E do app mobile nativo não é coberto pelo Playwright; só testes de componente por ora (decisão revisável na Fase 4).

## 12. Regras ao evoluir a arquitetura

- Mudança estrutural exige ADR e atualização deste documento na mesma mudança.
- Uma decisão marcada como irreversível aqui (banco, multi-tenancy, identidade, autenticação, stack de backend) só muda com decisão explícita do responsável.
- Código divergente deste documento: o código executável vence; atualize o documento junto (`RULES.md`, seção 1).

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| Monólito modular, Clean Architecture, SOLID e DDD, 9 módulos | decidido | contexto inicial §6, 2026-12-22 | estrutura do backend | — |
| Nomes dos módulos em português sem acento | sugestão aprovada | R7B, 2026-12-22 | pastas e escopos de commit | — |
| Módulo → camadas; comunicação por contrato público e eventos | sugestão aprovada | R4, 2026-12-22 | todo o backend | — |
| Banco único com `tenant_id` e RLS; conta global com vínculo | sugestão aprovada (cara de reverter, confirmada) | R4, 2026-12-22 | segurança e dados | — |
| Regras de mapeamento (3) | decidido | R4b, 2026-12-22 | `target-architecture.md` | — |
| Verificação automática de dependências como gate-alvo | sugestão aprovada | R4b, 2026-12-22 | QA | — |
| Pasta raiz dos módulos `apps/api/src/modules` | sugestão aprovada | R4b, 2026-12-22 | `refactor-slices` | — |
| Stack e integrações (tabela da seção 3) | decidido / sugestão aprovada | R3 e R3b, 2026-12-22 | todo o projeto | — |
| Versões das tecnologias instaladas (Node 24.20.0, pnpm 12.18.0, TypeScript 6.0.3, PostgreSQL 18 etc.) | premissa não confirmada (ADR 0016) | spec 0001 | reprodutibilidade | Bruno Lucildo |
| Versões do mobile (ADR 0032) | premissa não confirmada | spec 0010 | reprodutibilidade | Bruno Lucildo |
| Versões de Tailwind e shadcn/ui na web e de pg-boss | A DEFINIR | R3 | reprodutibilidade | Bruno Lucildo |
| Redis | A DEFINIR | contexto §6 | infraestrutura | Bruno Lucildo |
| Tabela de dependência entre camadas (seção 5.2) | decidido | confirmação G4, 2026-12-22 | gate de arquitetura | — |
| Propagação do tenant à RLS: configuração local à transação; papéis de banco aplicação (sem `BYPASSRLS`) e administrativo | decidido | quiz da Fase 1, 2026-12-22 | modelo de acesso a dados | — |
| Nomes `app.tenant_id`, `corteo_app`, `corteo_admin`, pasta `nucleo/` e regras novas do dependency-cruiser | premissa não confirmada (ADR 0020) | spec 0002 | acesso a dados e estrutura | Bruno Lucildo |
| Hospedagem permite papel com `BYPASSRLS` | A DEFINIR (pendência não bloqueante do ADR 0020) | spec 0002 | operação | Bruno Lucildo |
| Módulo `identidade-acesso`, guarda global negando por padrão, `shared/autenticacao/`, portas em `shared/` e tabelas globais de identidade | premissa não confirmada (ADRs 0021 a 0023) | spec 0003 | estrutura e segurança | Bruno Lucildo |
| Guarda de barbearia por padrão, leitura por conta, exceção de leitura de `barbearia`, eventos em processo e registro de auditoria | premissa não confirmada (ADRs 0025 e 0026) | spec 0005 | estrutura e segurança | Bruno Lucildo |
| Módulo `servicos` sem eventos (contrato público desde a spec 0007), portas de alteração separadas e convenção em `shared/listagem.ts` | premissa não confirmada (ADRs 0027 e 0028) | spec 0006 | estrutura das próximas specs | Bruno Lucildo |
| Módulo `profissionais` e contratos entre módulos que recebem a transação | premissa não confirmada (ADR 0029) | spec 0007 | estrutura das próximas specs | Bruno Lucildo |
| Módulo `clientes` consumindo o evento de vínculo, contrato `ConsultarNomeDaConta` e reconciliação por CLI | premissa não confirmada (ADR 0031) | spec 0009 | estrutura e LGPD | Bruno Lucildo |
| Módulo `agendamentos` sobre os contratos dos outros módulos, com tabela de eventos | premissa não confirmada (ADR 0033) | spec 0011 | specs 0012 a 0020 | Bruno Lucildo |
| Grade de horários, escolha de "qualquer profissional" e leituras em lote pelos contratos | premissa não confirmada (ADR 0034) | spec 0012 | specs 0013 a 0019 | Bruno Lucildo |
| Garantia de entrega dos eventos: tabela transacional + job; SSE em memória | decidido | quiz da Fase 2, 2026-12-22 | comissão e notificações | — |
| Ferramenta de verificação de dependências: dependency-cruiser | premissa não confirmada (ADR 0016) | spec 0001 | QA | Bruno Lucildo |
| Pacote `@corteo/cliente-api` e organização do monorepo | premissa não confirmada (ADR 0018) | spec 0001 | monorepo | Bruno Lucildo |
| Nomes de pacotes futuros de `packages/` | A DEFINIR | R3 | monorepo | Bruno Lucildo |
