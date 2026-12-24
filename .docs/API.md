# API — Corteo

> **Público:** agentes de código e pessoas que vão atuar no projeto.
> **Fonte de verdade:** este arquivo (alvo); depois, o OpenAPI gerado pela API.
> **Status:** alvo; implementado até aqui: `GET /v1/saude`, `problem+json`, correlação, CORS e geração do OpenAPI (spec 0001), autenticação e sessões (specs 0003 e 0004), vínculos, acessos e auditoria de acesso (spec 0005), categorias e serviços com a convenção de listagem (spec 0006), profissionais (spec 0007), horários dos profissionais (spec 0008), clientes (spec 0009), núcleo do agendamento (spec 0011) e horários disponíveis com "qualquer profissional" (spec 0012)
> **Última revisão aprovada por:** Bruno Lucildo em 2026-12-22

## 1. Estilo e contrato

- **REST** (contexto inicial §6).
- **OpenAPI gerado** a partir do NestJS e **cliente tipado gerado** para web e mobile (ADR 0011).
- Identificadores de rotas em **português sem acento** (R7A3), p. ex. `/agendamentos`.

**Implementado (premissa não confirmada, ADR 0016):** `@nestjs/swagger` gera o OpenAPI (`pnpm cliente:gerar` produz `apps/api/openapi.json`, **não versionado**) e `openapi-typescript` mais `openapi-fetch` geram o cliente em `packages/cliente-api` (`src/gerado/`, também não versionado). `typecheck`, `build` e `test:e2e` regeneram o cliente. `pnpm verificar:contrato` prova que mudar o contrato quebra a compilação da web e do app. A documentação interativa da API não é exposta nesta spec.

## 1.1 Rotas existentes

| Método e caminho | Resposta | Observação |
| --- | --- | --- |
| `GET /v1/saude` | `200` `{ estado: "ok", componentes: { api: "ok", banco: "ok" } }` | `operationId: obterSaude`; sem autenticação |
| `GET /v1/saude` com banco fora | `503` `application/problem+json` com `componentes: { api: "ok", banco: "indisponivel" }` | a API sobe sem banco e consulta com timeout curto (2 s) |
| `POST /v1/autenticacao/redefinicao-senha` | `202` fixo `{ mensagem }` (exista ou não a conta); `400` e-mail ausente/malformado; `429` com `Retry-After` (3/h por conta, 10/h por origem); `503` | `operationId: solicitarRedefinicaoSenha`; pública; `no-store` |
| `POST /v1/autenticacao/redefinicao-senha/confirmar` | `204`; `400` com `erros: [{campo, mensagem}]` (`token` inválido, expirado ou usado: sempre o mesmo `400`; `senha` fora da política); `503` | `operationId: confirmarRedefinicaoSenha`; pública; `no-store`; encerra todas as sessões |
| `POST /v1/autenticacao/cadastro` | `201` `{ id, nome, email }`; `400` com `erros: [{campo, mensagem}]`; `409` e-mail já cadastrado (campo `email`); `429`; `503` | `operationId: cadastrarConta`; público; exige `termosVersao` e `privacidadeVersao` vigentes |
| `POST /v1/autenticacao/entrar` | `200` `{ tokenAcesso, tipoToken, expiraEm, expiraEmSegundos }` (e `tokenRenovacao` no modo `corpo`); `400`; `401` mensagem única; `403` modo cookie sem `Origin`/cabeçalho próprio; `429`; `503` | público; modo web (padrão): refresh em cookie `corteo_refresh` (HttpOnly, Secure, SameSite=Strict, Path `/v1/autenticacao`), exige `Origin` = `WEB_ORIGEM` e `X-Corteo-Requisicao: web`; `modo: "corpo"` devolve `tokenRenovacao` no corpo (clientes não-web) |
| `POST /v1/autenticacao/renovar` | `200` como o login; `401` refresh inválido, expirado ou reutilizado (reuso encerra a sessão); `403` como no login | público; cookie (com `Origin` e cabeçalho próprio) ou `tokenRenovacao` no corpo |
| `GET /v1/autenticacao/conta` | `200` `{ id, nome, email }`; `401` | exige `Authorization: Bearer` |
| `POST /v1/autenticacao/sair` | `204`; idempotente (refresh ausente, inválido ou já encerrado também dá `204`); `403` no modo cookie sem `Origin`/cabeçalho próprio | `operationId: sair`; público (funciona com o acesso expirado); encerra a sessão do refresh e limpa o cookie |
| `GET /v1/autenticacao/sessoes` | `200` `{ itens: [{ id, agente, criadaEm, atual }] }`; `401` | `operationId: listarSessoes`; só as sessões ativas da própria conta; `agente` é rótulo grosso (ex.: "Chrome em Windows"), sem IP nem `User-Agent` |
| `DELETE /v1/autenticacao/sessoes/{id}` | `204`; `401`; `404` se a sessão não existe, tem id inválido **ou é de outra conta** | `operationId: encerrarSessao`; o acesso da sessão encerrada deixa de valer na hora |

### Rotas de vínculos e acessos (spec 0005, ADRs 0025 e 0026 `proposto`)

Todas exigem `Authorization: Bearer` e respondem `Cache-Control: no-store` em caso de sucesso. "Administrador" significa também `X-Barbearia` (§2.1).

| Método e caminho | Acesso | Resposta | Observação |
| --- | --- | --- | --- |
| `GET /v1/vinculos` | qualquer conta, sem `X-Barbearia` | `200` `{ itens: [{ barbeariaId, barbeariaNome, papel }] }`; `401` | `operationId: listarVinculos`; só vínculos ativos em barbearias ativas, por nome; sem paginação |
| `POST /v1/vinculos` `{ codigo }` | qualquer conta, sem `X-Barbearia` | `201` `{ barbeariaId, barbeariaNome, papel: "cliente" }`; `400` sem código (`erros`, campo `codigo`); `404` código malformado, inexistente ou de barbearia inativa (indistintos); `409` a conta já tem vínculo, ativo ou não (nada muda); `429` com `Retry-After` | `operationId: entrarPorCodigo`; limite de 5 tentativas sem vínculo criado em 15 min **por conta**, com bloqueio de 15 min; `404` e `409` contam, só o vínculo criado zera |
| `GET /v1/acessos` | administrador | `200` `{ itens: [{ id, nome, papel, ativo, criadoEm }], pagina, tamanho, total }`; `400`; `401`; `403` | `operationId: listarAcessos`; ativos e inativos, do mais antigo ao mais novo; sem e-mail |
| `PATCH /v1/acessos/{id}` `{ ativo?, papel? }` | administrador | `200` com o acesso atual (também sem mudança); `400` sem nenhum campo ou com tipo inválido; `403` (inclusive se quem altera deixou de ser administrador); `404` id inexistente, de outra barbearia ou malformado; `409` último administrador ativo | `operationId: alterarAcesso`; desativar vale já na próxima requisição e não encerra sessões |
| `GET /v1/acessos/auditoria` | administrador | `200` `{ itens: [{ id, acao, atorTipo, atorContaId, alvoTipo, alvoId, detalhes, ocorridaEm }], pagina, tamanho, total }`; `400`; `401`; `403` | `operationId: listarAuditoriaDeAcesso`; só o grupo `acesso`, do mais novo ao mais antigo; `atorContaId` é nulo quando o ator é a CLI |

**Paginação** (`acessos` e `acessos/auditoria`): `?pagina=1&tamanho=20` (padrão), `tamanho` máximo 100; valor inválido é `400` com `erros` por campo, sem ajuste silencioso.

### Rotas do catálogo: categorias e serviços (spec 0006, ADRs 0027 e 0028 `proposto`)

Todas exigem `Authorization: Bearer` e `X-Barbearia` (§2.1) e respondem `Cache-Control: no-store` em caso de sucesso. **Leitura:** qualquer vínculo ativo; **escrita:** só administrador. Não há `DELETE`: desativa-se por `PATCH`.

| Método e caminho | Acesso | Resposta | `operationId` |
| --- | --- | --- | --- |
| `GET /v1/categorias-servico` | leitura | `200` lista (§1.3); `400`; `403` | `listarCategoriasDeServico` |
| `POST /v1/categorias-servico` `{ nome }` | escrita | `201` categoria ativa; `400`; `403`; `409` nome | `criarCategoriaDeServico` |
| `GET /v1/categorias-servico/{id}` | leitura | `200`; `404` | `consultarCategoriaDeServico` |
| `PATCH /v1/categorias-servico/{id}` `{ nome?, ativa? }` | escrita | `200`; `400`; `403`; `404`; `409` | `alterarCategoriaDeServico` |
| `GET /v1/servicos` | leitura | `200` lista (§1.3); `400`; `403` | `listarServicos` |
| `POST /v1/servicos` | escrita | `201` serviço ativo; `400`; `403`; `409` nome | `criarServico` |
| `GET /v1/servicos/{id}` | leitura | `200`; `404` | `consultarServico` |
| `PATCH /v1/servicos/{id}` | escrita | `200`; `400`; `403`; `404`; `409` | `alterarServico` |

- **Categoria:** `{ id, nome, ativa, criadoEm, atualizadoEm }`.
- **Serviço:** `{ id, nome, descricao, categoria: { id, nome }, precoCentavos, duracaoMinutos, tempoAdicionalMinutos, intervaloInicioMinutos, ativo, criadoEm, atualizadoEm }`. A consulta devolve os valores vigentes e a data da última alteração.
- **Entrada do serviço:** `categoriaId`, `nome` (1 a 120), `descricao` (opcional, até 500; vazia vira `null`), `precoCentavos` (0 a 10.000.000), `duracaoMinutos` (1 a 1440), `tempoAdicionalMinutos` (0 a 1440), `intervaloInicioMinutos` (1 a 1440; opcional na criação, padrão 15; `null` é inválido; spec 0012). Números só inteiros do JSON.
- **`PATCH`:** altera só os campos enviados (inclusive `ativo`/`ativa`); `null` vale apenas em `descricao`; sem nenhum campo editável é `400`; sem mudança real é `200` e `atualizadoEm` não muda. Vale a última gravação.

| Status | Quando | `erros[].campo` |
| --- | --- | --- |
| `400` | campo inválido; `categoriaId` malformado, inexistente, de outra barbearia ou inativa ao criar ou trocar (mesma mensagem) | o do campo |
| `403` | escrita sem ser administrador; `estado` diferente de `ativos` sem ser administrador | — |
| `404` | id malformado, inexistente, de outra barbearia, ou inativo para quem não é administrador | — |
| `409` | nome já usado entre os ativos (sem diferenciar maiúsculas), também ao reativar | `nome` |
| `409` | desativar categoria com serviços ativos | `ativa` |
| `409` | reativar serviço cuja categoria está inativa | `categoriaId` |
| `422` | `intervaloInicioMinutos` inválido sendo o **único** campo inválido (junto com outro, `400` com todos; difere do `400` dos demais campos) | `intervaloInicioMinutos` |

### Rotas de profissionais (spec 0007, ADR 0029 `proposto`)

Todas exigem `Authorization: Bearer` e `X-Barbearia` (§2.1) e respondem `Cache-Control: no-store` em caso de sucesso. **Leitura:** qualquer vínculo ativo; **escrita:** só administrador. Não há exclusão do profissional: desativa-se por `PATCH`.

| Método e caminho | Acesso | Resposta | `operationId` |
| --- | --- | --- | --- |
| `GET /v1/profissionais` | leitura | `200` lista (§1.3, mais `servicoId`); `400`; `403` | `listarProfissionais` |
| `GET /v1/profissionais/{id}` | leitura | `200`; `404` | `consultarProfissional` |
| `POST /v1/profissionais` `{ nomeExibicao, ativo?, servicoIds? }` | escrita | `201`; `400`; `403` | `criarProfissional` |
| `PATCH /v1/profissionais/{id}` `{ nomeExibicao?, ativo?, servicoIds? }` | escrita | `200`; `400`; `403`; `404` | `alterarProfissional` |
| `POST /v1/profissionais/{id}/conta` `{ email }` | escrita | `200` profissional; `400`; `403`; `404`; `409`; `429` | `associarContaAoProfissional` |
| `DELETE /v1/profissionais/{id}/conta` | escrita | `204` (idempotente); `403`; `404` | `removerContaDoProfissional` |

- **Profissional:** `{ id, nomeExibicao, ativo, servicos: [{ id, nome, ativo }], contaAssociada?, criadoEm, atualizadoEm }`. `contaAssociada` só vai ao administrador; quem não é administrador não recebe serviços inativos. O e-mail nunca é devolvido.
- **Entrada:** `nomeExibicao` de 1 a 120 (nomes repetidos são permitidos); nasce ativo; `servicoIds` até 200, sem repetição, só serviços ativos da barbearia, e **substitui** a lista. Um serviço inativo já marcado pode continuar.
- **`PATCH`:** sem nenhum campo editável é `400` (campo `nomeExibicao`); sem mudança real é `200`, sem alterar `atualizadoEm` nem auditar; mudar só os serviços altera `atualizadoEm`, sem auditoria.
- **Desativar o profissional não desativa o vínculo** da conta. **Remover a conta** desativa o vínculo de barbeiro: a pessoa perde o acesso à barbearia e o código de entrada não o devolve.

| Status | Quando | `erros[].campo` |
| --- | --- | --- |
| `400` | campo inválido; e-mail inválido (`Informe um e-mail válido.`) ou sem conta (`Não há conta com este e-mail. Peça à pessoa para se cadastrar antes.`) | o do campo (`email` na conta) |
| `403` | escrita sem ser administrador; `estado` diferente de `ativos` sem ser administrador | — |
| `404` | id malformado, inexistente, de outra barbearia, ou inativo para quem não é administrador | — |
| `409` | profissional já com outra conta; conta já em outro profissional; conta de cliente ou administrador; vínculo criado no mesmo instante | `email` |
| `429` | mais de 10 buscas por e-mail em 15 min pela conta do ator (com `Retry-After`) | — |

A busca por e-mail acontece antes de conferir o profissional: um id inexistente também consome uma tentativa.

### Rotas de horários dos profissionais (spec 0008, ADR 0030 `proposto`)

Sob `/v1/profissionais/{id}`; todas exigem `Authorization: Bearer` e `X-Barbearia` e respondem `Cache-Control: no-store`. **Só o administrador** lê e grava as regras, inclusive de profissional inativo; a disponibilidade é de **qualquer vínculo ativo** (profissional inativo: `404` para quem não é administrador).

| Método e caminho | Resposta | `operationId` |
| --- | --- | --- |
| `GET …/jornada` | `200` `{ dias: [{ diaSemana, faixas, intervalos }] }`, sempre os 7 (0 é domingo) | `consultarJornada` |
| `PATCH …/jornada/{diaSemana}` `{ faixas?, intervalos? }` | `200` o dia | `alterarDiaDaJornada` |
| `GET …/folgas`, `…/ausencias`, `…/bloqueios` `?pagina&tamanho&periodo` | `200` `{ itens, pagina, tamanho, total }` | `listarFolgas`, `listarAusencias`, `listarBloqueios` |
| `POST …/folgas` `{ data }` | `201`; `409` (campo `data`) | `criarFolga` |
| `POST …/ausencias` `{ tipo, dataInicio, dataFim, motivo? }` | `201` | `criarAusencia` |
| `POST …/bloqueios` `{ data, inicio, fim, motivo? }` | `201` | `criarBloqueio` |
| `PATCH …/{folgas,ausencias,bloqueios}/{regraId}` | `200` (também sem mudança); folga: `409` | `alterarFolga`, `alterarAusencia`, `alterarBloqueio` |
| `DELETE …/{folgas,ausencias,bloqueios}/{regraId}` | `204` | `removerFolga`, `removerAusencia`, `removerBloqueio` |
| `GET …/disponibilidade-configurada?data&dias` | `200` `{ fuso, dias: [{ data, janelas: [{ inicio, fim, inicioEm, fimEm }] }] }` | `consultarDisponibilidadeConfigurada` |

- **Horas e datas:** `HH:MM` local da barbearia (o fim aceita `24:00`) e `AAAA-MM-DD`, de 2000-01-01 a 2100-12-31. `inicioEm` e `fimEm` são instantes UTC.
- **Jornada:** cada lista enviada **substitui** a do dia e `[]` limpa; até 10 por lista, sem sobreposição (tocar na borda pode); intervalo dentro das faixas contíguas. Vale o estado resultante: encolher a jornada deixando um intervalo de fora é `400`.
- **Exceções:** `tipo` é `ferias` ou `ausencia`; `motivo` de 1 a 200, obrigatório em `ausencia`, só o administrador o lê; no `PATCH`, `motivo: null` apaga. `periodo`: `atuais` (padrão; termina hoje ou depois, crescente), `passados` ou `todos` (decrescentes), com "hoje" no fuso da barbearia. `DELETE` apaga de fato.
- **Aviso de agendamentos afetados (spec 0014):** o `201` de folga, ausência e bloqueio traz `agendamentosAfetados: [{ id, inicio, data, hora }]` (`data` e `hora` locais), com os agendados e confirmados do profissional que o período cruza (borda encostada não conta); lista vazia é sem aviso. Só avisa: o registro é criado e nenhum agendamento muda. `PATCH` e jornada não avisam.
- **Disponibilidade:** `data` padrão é hoje no fuso; `dias` de 1 a 7 (padrão 1). Não traz motivo nem a causa da ausência de janelas e não considera agendamentos.
- **Erros:** `400` por campo (`faixas`, `intervalos`, `diaSemana`, `data`, `dataInicio`, `dataFim`, `inicio`, `fim`, `tipo`, `motivo`, `periodo`, `dias`, `pagina`, `tamanho`); `PATCH` sem campo é `400`; `403` por papel; `404` único para profissional ou regra inexistente, de outra barbearia ou de outro profissional.

### Rotas de clientes (spec 0009, ADR 0031 `proposto`)

Todas exigem `Authorization: Bearer` e `X-Barbearia`, são **só do administrador** (barbeiro e cliente: `403`, inclusive para o próprio cadastro) e respondem `Cache-Control: no-store`. Não há exclusão.

| Método e caminho | Resposta | `operationId` |
| --- | --- | --- |
| `GET /v1/clientes` (`busca`, `estado`, `ordenar`, `pagina`, `tamanho`) | `200` lista (§1.3); `400`; `403` | `listarClientes` |
| `GET /v1/clientes/{id}` | `200` detalhe, **único** com `cpf` completo e `dataNascimento`; `403`; `404` | `consultarCliente` |
| `POST /v1/clientes` `{ nome, telefone?, email?, cpf?, dataNascimento?, ativo? }` | `201` no formato da lista; `400`; `403`; `409` | `criarCliente` |
| `PATCH /v1/clientes/{id}` (os mesmos campos, todos opcionais) | `200` no formato da lista; `400`; `403`; `404`; `409` | `alterarCliente` |

- **Item:** `{ id, nome, telefone, email, cpfMascarado, ativo, temConta, criadoEm, atualizadoEm }`. O detalhe troca `cpfMascarado` por `cpf` e acrescenta `dataNascimento`. `contaId` nunca sai e é ignorado se enviado.
- **Entrada:** `nome` de 1 a 120; telefone com DDD (10 ou 11 dígitos, gravado como `+55…`) ou com `+` e 8 a 15 dígitos; CPF com ou sem pontuação, com dígitos verificadores; nascimento `AAAA-MM-DD` de 1900-01-01 até hoje no fuso da barbearia. No `PATCH`, `null` ou vazio limpa o opcional; sem nenhum campo é `400` (em `nome`); sem mudança real é `200`, sem alterar `atualizadoEm` nem auditar.
- **Busca:** trecho literal do nome ou e-mail (sem diferenciar caixa; acento importa) e, se o texto tiver só dígitos e pontuação com 3 ou mais dígitos, do telefone. **Não busca CPF.**
- **Erros:** `400` por campo (`nome`, `telefone`, `email`, `cpf`, `dataNascimento`, `ativo`); `404` único (malformado, inexistente ou de outra barbearia); `409` em `cpf` (CPF já usado, inclusive por inativo), sem dizer de quem. Mensagens não repetem o valor enviado.

### Rotas de agendamentos (spec 0011, ADR 0033 `proposto`)

Todas exigem `Authorization: Bearer` e `X-Barbearia` e respondem `Cache-Control: no-store`. Não há exclusão. Editar é da spec 0014 (abaixo); o reagendamento pelo cliente chega na 0017.

| Método e caminho | Acesso | Resposta | `operationId` |
| --- | --- | --- | --- |
| `POST /v1/agendamentos` `{ clienteId?, profissionalId, servicoIds, inicio, observacoes? }` | administrador, cliente | `201` detalhe; `400`; `403`; `409`; `422`; `503` | `criarAgendamento` |
| `GET /v1/agendamentos` | os três papéis | `200` lista (§1.3); `400`; `403` | `listarAgendamentos` |
| `GET /v1/agendamentos/{id}` | os três papéis | `200` detalhe; `403`; `404` | `consultarAgendamento` |
| `POST /v1/agendamentos/{id}/cancelar` `{ motivo? }` | administrador, cliente | `200` detalhe; `400`; `403`; `404`; `422` | `cancelarAgendamento` |
| `GET /v1/agendamentos/horarios-disponiveis` (`data`, `servicoIds`, `profissionalId`, `desconsiderarAgendamentoId?`) | os três papéis | `200`; `400`; `403`; `404`; `422` | `consultarHorariosDisponiveis` (spec 0012) |
| `PATCH /v1/agendamentos/{id}` `{ profissionalId?, servicoIds?, inicio?, observacoes? }` | administrador | `200` detalhe; `400`; `403`; `404`; `409`; `422`; `503` | `editarAgendamento` (spec 0014) |
| `GET /v1/agendamentos/agenda` (`visao?`, `data?`, `profissionalId?`) | administrador | `200`; `400`; `403` | `consultarAgenda` (spec 0014) |
| `GET /v1/agendamentos/contagem-por-dia` (`mes?`, `profissionalId?`, `servicoId?`, `status?`) | administrador | `200`; `400`; `403` | `contarAgendamentosPorDia` (spec 0014) |
| `GET /v1/agendamentos/{id}/profissionais-disponiveis` (`inicio?`, `servicoIds?`) | administrador | `200` `[{ id, nome }]`; `400`; `403`; `404`; `422` | `consultarProfissionaisDisponiveis` (spec 0014) |

- **Criação:** `clienteId` é obrigatório para o administrador; para o cliente vem do cadastro da conta (enviar outro é `403`). `inicio` é ISO 8601 com fuso (`Z` ou `±hh:mm`), em minuto inteiro, entre 2000 e 2100; `servicoIds` de 1 a 20, sem repetição; `observacoes` até 300. O fim é o início mais a soma das durações e o **maior** tempo adicional, e o intervalo inteiro precisa caber numa janela da data local do início.
- **Janela do cliente (spec 0012):** o início fica entre `agora + 1 h` e `agora + 7 × 24 h`, limites inclusos; fora disso, `422`. O administrador não tem janela, mas não marca no passado. A criação não exige que o início esteja na grade oferecida pela consulta.
- **"Qualquer profissional":** `profissionalId: "qualquer"` (omitir o campo continua `400`). O servidor escolhe, entre os ativos que executam todos os serviços e estão livres, quem tem menos agendamentos não cancelados na data (empate pela ordem de cadastro) e tenta o próximo se perder a corrida; a resposta traz o profissional. Ninguém executa ou todos fora da jornada: `422`; ocupados ou corrida perdida: `409`. A repetição com a mesma `Idempotency-Key` devolve o mesmo agendamento (ADR 0034).
- **`Idempotency-Key`** (opcional, `^[A-Za-z0-9._-]{8,64}$`): única por barbearia e conta, **sem expirar**. Repetir o mesmo pedido devolve `201` com o mesmo agendamento no estado atual, sem novo evento; a mesma chave com outro conteúdo é `422`. Recusa (`409`, `422`) não prende a chave. Depois de um `503`, repetir com a mesma chave é seguro.
- **Lista:** filtros `de` e `ate` (`AAAA-MM-DD`, dias inclusivos no fuso da barbearia, pelo início; `de` depois de `ate` dá lista vazia), `profissionalId`, `clienteId`, `servicoId` e `status` (um ou mais, por vírgula); `ordenar=inicio` (padrão) ou `-inicio`; `pagina` e `tamanho`. O escopo do papel se soma aos filtros: cliente vê os seus, barbeiro os do seu profissional (sem profissional, lista vazia).
- **Item:** `{ id, inicio, fim, status, origem, cliente, profissional, itens, criadoEm, atualizadoEm }`. `cliente` é `{ id, nome }` para o administrador e `{ nome }` para os demais. O detalhe acrescenta `observacoes` (para quem pode ver o agendamento), `motivoCancelamento` (só administrador) e `historico` (o ator só para o administrador). A lista não traz observações, motivo nem histórico.
- **Status:** `agendado`, `confirmado`, `em_atendimento`, `concluido`, `cancelado`, `cliente_ausente`. Nesta spec só há criação (`agendado`) e cancelamento.
- **Cancelamento:** de `agendado` ou `confirmado`; o cliente até 2 h antes do início (exatamente 2 h vale), o administrador antes do início. `motivo` (até 200) é só do administrador. Já cancelado responde `200` sem mudança.

| Status | Quando |
| --- | --- |
| `400` | pedido malformado: campo ausente, tipo, UUID, data, serviço repetido, filtro ou chave fora do formato |
| `403` | papel sem permissão (barbeiro não cria nem cancela); cliente agindo sobre outro cliente ou agendamento |
| `404` | consulta de agendamento inexistente ou fora do escopo do papel; outra barbearia, também no cancelamento |
| `409` | só sobreposição: `Este horário não está mais disponível.`, sem dado do outro agendamento |
| `422` | regra: observações ou motivo longos, motivo do cliente, passado, janela do cliente, fora da jornada, folga, ausência ou bloqueio (mensagem única), serviço não executado, cliente, profissional ou serviço inativo ou inexistente (mesma mensagem), prazo, situação, chave reutilizada |

#### Edição e agenda do administrador (spec 0014, ADR 0036 `proposto`)

- **Edição:** só o que é enviado muda; `servicoIds` é a lista final. Vale para `agendado` e `confirmado`, antes do início. Item mantido conserva preço e duração copiados (mesmo com o serviço inativo); item novo usa o valor vigente. Trocar profissional é este mesmo `PATCH` (`"qualquer"` é `400`). Não há trava otimista: no mesmo campo vale a última gravação; `409` só por sobreposição. Sem mudança real: `200`, sem gravar, sem evento e sem auditoria.
- **O que é revalidado:** só observações, nada; serviço novo, ativo e executado; outro profissional, ativo, executa todos, jornada e exceções; outro início ou fim maior, profissional ativo, jornada e exceções (início novo no futuro); fim menor, não confere jornada.
- **Recusas com `campo`:** os `422` de agendamento (criação e edição) trazem `erros` com `clienteId`, `profissionalId`, `servicoIds`, `inicio`, `status` ou `observacoes`.
- **Agenda:** `visao` `dia` (padrão) ou `semana` (domingo a sábado); sem `data`, hoje no fuso. Resposta `{ fuso, hoje, de, ate, profissionais: [{ id, nome, ativo, dias: [{ data, faixas, indisponiveis: [{ tipo, inicio, fim }] }] }], agendamentos }`, com horas `HH:MM` locais e `tipo` entre `intervalo`, `folga`, `ferias`, `ausencia` e `bloqueio`, sem motivo. Entram os profissionais ativos e os inativos com agendamento no período. `agendamentos` são itens da lista (§ acima) de **todos** os status, inclusive cancelados (a tela os oculta), sem paginação.
- **Contagem:** `{ mes, fuso, hoje, dias: [{ data, total }] }`, todos os dias do mês pelo limite do dia local; sem `status`, cancelados não contam.
- **Profissionais disponíveis:** quem pode ficar com o agendamento nos valores atuais ou nos pedidos, pelas regras do `PATCH`; pode incluir o atual.
- **`horarios-disponiveis` com `desconsiderarAgendamentoId`:** serviço que já é item usa a duração e o adicional copiados e vale mesmo inativo; o intervalo da grade vem do cadastro atual. O profissional atual só precisa executar os serviços novos.

#### Horários disponíveis (spec 0012, ADR 0034 `proposto`)

`GET /v1/agendamentos/horarios-disponiveis`, `operationId` `consultarHorariosDisponiveis`, `Cache-Control: no-store`, sem efeito colateral.

- **Parâmetros:** `data` (`AAAA-MM-DD`, local da barbearia; opcional desde a spec 0015: sem ela, hoje no fuso, e a resposta diz qual); `servicoIds` (1 a 20 UUIDs separados por vírgula; parâmetro repetido é `400`); `profissionalId` (UUID ou `qualquer`); `desconsiderarAgendamentoId` (opcional, para editar ou reagendar).
- **Resposta:** `{ data, fuso, inicios: [{ inicio, hora }], proximoDiaDisponivel }`, com `inicio` em UTC e `hora` em `HH:MM` da barbearia. `proximoDiaDisponivel` só vem quando a data não tem inícios: cliente, até hoje+7; administrador e barbeiro, nos 7 dias seguintes; senão `null`. A resposta não traz cliente, agendamento, causa da indisponibilidade nem quem está livre.
- **Grade:** passos do maior `intervaloInicioMinutos` dos serviços a partir do começo de cada faixa da jornada; o período ocupado é a soma das durações mais o maior tempo adicional.
- **Por papel:** o cliente vê só a janela de 1 h a 7 dias (data além de hoje+7 é `422`) e só desconsidera um agendamento seu (alheio `403`); o barbeiro não usa `desconsiderarAgendamentoId` (`403`); o administrador desconsidera qualquer um. Agendamento inexistente ou de outra barbearia: `404`.
- **Erros:** `400` pedido malformado; `422` data passada ou fora da janela, cliente sem cadastro ou inativo, serviço ou profissional inativo ou inexistente, profissional que não executa o serviço. Desde a spec 0015 (ADR 0037 `proposto`), o `422` traz `erros` com o campo: `data`, `clienteId` (também na criação sem cadastro), `servicoIds` ou `profissionalId`. "Qualquer" sem ninguém que execute tudo responde `200` com lista vazia.

### Erros das rotas de autenticação (spec 0003)

| Status | Quando | Corpo e cabeçalhos |
| --- | --- | --- |
| `400` | campo ausente, tipo errado, formato ou senha fora da regra, aceite ausente ou desatualizado, JSON malformado | `problem+json` com `erros: [{ campo, mensagem }]` (todos de uma vez); JSON malformado tem detalhe neutro, sem ecoar o corpo |
| `401` | login com e-mail ou senha errados (mensagem única); refresh inválido, expirado ou reutilizado; acesso ausente, adulterado, expirado ou de sessão encerrada | `problem+json`; no reuso a sessão é encerrada e o cookie é limpo |
| `403` | modo cookie sem `Origin` igual a `WEB_ORIGEM` ou sem `X-Corteo-Requisicao: web` | `problem+json`; nenhum efeito (senha não verificada, refresh não girado) |
| `404` | sessão inexistente, id inválido ou de outra conta | `problem+json` idêntico nos três casos |
| `409` | e-mail já cadastrado (comparação sem diferenciar caixa) | `problem+json` com `erros: [{ campo: "email", … }]` |
| `429` | limite de tentativas excedido | `problem+json` com `Retry-After` (segundos), igual para conta existente ou não |
| `503` | banco indisponível ou com timeout | `problem+json` neutro |

Todos os erros têm `correlationId` e nenhum eco de e-mail, senha ou token.

A guarda global nega por padrão; rotas abertas usam `@Publica()`. Respostas com token levam `Cache-Control: no-store`. CORS: origem `WEB_ORIGEM`, com credenciais, métodos `GET`, `HEAD`, `POST`, `PATCH`, `DELETE`; cabeçalhos permitidos `Content-Type`, `Authorization`, `X-Correlation-Id`, `X-Corteo-Requisicao`, `X-Barbearia` e `Idempotency-Key` (spec 0011); expõe `X-Correlation-Id` e `Retry-After` (a web mostra o tempo do bloqueio). **Limite de tentativas (R8):** login com 5 falhas em 15 min por e-mail + IP, e cadastro com 5 respostas `409` em 15 min por IP, bloqueiam por 15 min com `429` `application/problem+json` e cabeçalho `Retry-After` (segundos), idêntico para conta existente ou não. A origem é o IP da requisição; `TRUST_PROXY` fica **desligado** por padrão (o `X-Forwarded-For` é forjável) e só deve ser ligado atrás de proxy conhecido (inteiro = nº de proxies confiáveis). Premissas não confirmadas (ADRs 0021 a 0023, `proposto`): refresh de 30 dias absoluto; limite por e-mail + IP; limite do cadastro 5/15 min por origem; renovação simultânea com o mesmo refresh encerra a sessão. As respostas 400, 409 e 429 ainda não têm schema `Problema` no OpenAPI (o contrato gerado só descreve os sucessos); dívida registrada.

O prefixo global `v1` é aplicado a todas as rotas; a rota sem prefixo (`/saude`) devolve 404.

## 1.2 Erros, correlação e CORS (premissa não confirmada, ADR 0017)

- **Erro:** `application/problem+json` com `type` (`about:blank`), `title`, `status`, `detail`, `instance` (sem query string) e `correlationId`; no 503, também `componentes`. Erros 5xx não expõem mensagem nem stack.
- **Correlação:** `X-Correlation-Id` aceito se casar `^[A-Za-z0-9._-]{8,64}$`, senão a API gera um UUID; sempre devolvido no cabeçalho da resposta e no `correlationId`.
- **CORS:** apenas a origem da variável `WEB_ORIGEM` (métodos e cabeçalhos em §1.1, com credenciais desde a spec 0003); sem a variável, nenhum cabeçalho CORS é enviado.
- **Erro por campo:** `erros: [{ campo, mensagem }]` nas respostas `400` e `409` (spec 0003) e, quando há campo a apontar, `422` (spec 0011).
- **`400` x `422` (spec 0011):** `400` é pedido malformado; `422` é pedido bem formado que uma regra de negócio recusa (ADR 0033).

## 1.3 Convenção de listagem (spec 0006, ADR 0028 `proposto`)

`?pagina=1&tamanho=20&busca=&estado=ativos&ordenar=nome`; resposta `{ itens, pagina, tamanho, total }`.

| Parâmetro | Regra |
| --- | --- |
| `pagina`, `tamanho` | a partir de 1; `tamanho` padrão 20, máximo 100 |
| `busca` | trecho do nome, até 120; ignora maiúsculas, não acentos; `%` e `_` literais; vazia é ignorada |
| `estado` | `ativos` (padrão), `inativos`, `todos`; os dois últimos só para administrador |
| `ordenar` | `campo` ou `-campo`; padrão `nome` (ordem pt-BR), desempate por id |
| `categoriaId` | só em `/v1/servicos` |
| `servicoId` | só em `/v1/profissionais`; serviço inativo filtrado por quem não é administrador devolve lista vazia |

**Campos de `ordenar`:** serviços: `nome`, `precoCentavos`, `duracaoMinutos`, `atualizadoEm`; categorias: `nome`, `atualizadoEm`; profissionais: `nomeExibicao` (padrão, no lugar de `nome`), `atualizadoEm`; clientes: `nome`, `atualizadoEm` (a `busca` cobre nome, e-mail e telefone, ver as rotas de clientes). Valor inválido ou parâmetro repetido é `400` com `erros` por campo; parâmetro desconhecido é ignorado. As listas de acessos e auditoria (spec 0005) só paginam. A de agendamentos (spec 0011) não tem `busca` nem `estado`: ordena por `inicio` (padrão) e tem filtros próprios (ver as rotas).

## 2. Autenticação

Autenticação própria: token de acesso curto (JWT, 15 min) e refresh com rotação (30 dias absolutos), com sessões em tabela (ADR 0006; detalhe nos ADRs 0021 a 0023). Cliente web: refresh em cookie e `Origin` mais `X-Corteo-Requisicao`; clientes não-web: `modo: "corpo"`, usado pelo app mobile pelo `cliente-api` (spec 0010, ADR 0032): o refresh vai e volta no corpo de `entrar`, `renovar` e `sair`, sem cookie, `Origin` ou `X-Corteo-Requisicao`. Papel e barbearia vêm do vínculo da conta (ADR 0005), implementado na spec 0005.

> **Decidido (2026-12-22):** a requisição informa a barbearia no cabeçalho `X-Barbearia`, validado contra os vínculos ativos da conta; o token identifica a conta, não a barbearia.

### 2.1 Barbearia da requisição e papéis (spec 0005, ADR 0025 `proposto`)

- Toda rota tem **exatamente uma** marcação: `@Publica()` (sem token), `@SemBarbearia()` (token, sem cabeçalho: conta, sessões e vínculos) ou `@Papeis(...)` (token, `X-Barbearia` e vínculo ativo com um dos papéis). Rota sem marcação nega.
- `401` sem token; `400` se `X-Barbearia` falta ou não é UUID; `403` idêntico para sem vínculo, vínculo inativo, papel insuficiente, barbearia inexistente ou inativa.

## 3. Itens ainda não decididos

> **Decidido (2026-12-22):** versionamento por prefixo `/v1`.
> **Decidido (2026-12-22):** erro no formato `application/problem+json` (RFC 9457).
> **Decidido em parte (2026-12-22):** paginação por página e tamanho (padrão 20, máximo 100). Filtros e ordenação definidos na spec 0006 (§1.3; nomes dos parâmetros são premissa não confirmada, ADR 0028).
> **Decidido em parte (2026-12-22):** login e pedidos sensíveis: 5 falhas em 15 minutos por conta e origem, com bloqueio de 15 minutos (login e cadastro implementados na spec 0003; "conta e origem" = e-mail + IP, premissa do ADR 0022). ⚠ A DEFINIR: limites das demais rotas — dono: Bruno Lucildo

## 4. Idempotência e webhooks

- A criação de agendamento aceita `Idempotency-Key` (spec 0011, ver as rotas de agendamentos).
- O webhook do Mercado Pago **não pode gerar processamento duplicado de pagamento** (`BUSINESS.md` 6.4). O evento recebido é registrado para garantir isso.
- Payloads completos de webhooks não são logados.

> ⚠ A DEFINIR: validação de autenticidade do webhook e chave de idempotência — impacto: segurança do financeiro — dono: Bruno Lucildo (conferir a documentação do provedor)

## 5. Tempo real (SSE)

- O servidor avisa mudanças de disponibilidade da agenda por **SSE** (ADR 0012). A validação final é sempre do servidor, na confirmação do agendamento.

Implementado na spec 0013 (ADR 0035 `proposto`).

| Método e caminho | Resposta | Observação |
| --- | --- | --- |
| `GET /v1/eventos` | `200` `text/event-stream`; `401`, `400`, `403` e `503` `problem+json` antes do fluxo | `operationId: acompanharEventos`; `Authorization: Bearer` e `X-Barbearia`; os três papéis; o token nunca vai na URL |

Cada evento vem em `data:` como JSON, com `id`, `tipo` e `instante`; só identificadores, sem dado pessoal. Os batimentos são comentários.

| `tipo` | Outros campos | Quem recebe |
| --- | --- | --- |
| `agendamento.criado`, `.alterado`, `.cancelado`, `.status_alterado` | `agendamentoId`, `profissionalId`, `dataInicio`, `dataFim` | administrador, barbeiro dono (atual e anterior) e cliente dono |
| `disponibilidade.alterada` | `profissionalId`, `dataInicio`, `dataFim` | todos da barbearia |
| `conexao.aberta` | — | a própria conexão |
| `conexao.encerrada` | `motivo`: `sessao_expirada`, `acesso_alterado`, `limite` ou `servidor` | a própria conexão |

- `dataInicio` e `dataFim` são datas locais da barbearia; `null` nas duas significa "qualquer data".
- `agendamento.alterado` é publicado por toda edição com mudança (spec 0014); `disponibilidade.alterada` só o acompanha se profissional, início ou fim mudaram. `.status_alterado` ainda não tem produtor.
- Jornada, folga, ausência e bloqueio geram `disponibilidade.alterada` só quando algo muda.
- Limites: 5 conexões por conta (a 6ª encerra a mais antiga), batimento a cada 25 s, corte de quem não lê (64 KiB) e fim no prazo do token.
- Não há retomada (`Last-Event-ID`): a tela reconsulta a cada `conexao.aberta`.
- Cliente (`acompanharEventos`, em `packages/cliente-api`): reabre com espera de 1 s a 30 s após queda ou 60 s de silêncio; renova o acesso em `sessao_expirada` e `401`; para em `limite`, `400`, `403` e no segundo `acesso_alterado` seguido.
- A API roda em **uma instância**; com mais de uma, eventos se perdem.

## Decisões e premissas

| Item | Estado | Origem | Impacto | Dono (se pendente) |
| --- | --- | --- | --- | --- |
| REST, OpenAPI gerado, cliente tipado gerado | decidido | contexto §6 e R4c, 2026-12-22 | contratos | — |
| Ferramentas do contrato: `@nestjs/swagger`, `openapi-typescript`, `openapi-fetch`; arquivos gerados não versionados | premissa não confirmada (ADR 0016 e 0018) | spec 0001 | monorepo e CI | Bruno Lucildo |
| Detalhes do `problem+json` (`about:blank`, `correlationId`, `componentes` no 503), `X-Correlation-Id` e CORS por `WEB_ORIGEM` | premissa não confirmada (ADR 0017) | spec 0001 | contratos | Bruno Lucildo |
| Rotas em português sem acento | decidido | R7A3, 2026-12-22 | nomes | — |
| SSE para tempo real | decidido | R5A, 2026-12-22 | agenda | — |
| Identificação da barbearia na requisição: cabeçalho `X-Barbearia` | decidido | quiz da Fase 1, 2026-12-22 | rotas e RLS | — |
| Versionamento `/v1`, erro `problem+json`, paginação por página e tamanho, rate limit de login | decidido | quiz da Fase 1, 2026-12-22 | contratos | — |
| Rotas de redefinição de senha (`202`/`204`, token em `400` campo `token`, limites 3/h por conta e 10/h por origem) | premissa não confirmada (ADR 0024) | spec 0004 | web | Bruno Lucildo |
| Rotas de vínculos, acessos e auditoria, `400`/`403` por `X-Barbearia`, `409` sem reativar, limite da entrada por código por conta | premissa não confirmada (ADRs 0025 e 0026) | spec 0005 | web e mobile | Bruno Lucildo |
| Rotas de autenticação, erros 400/401/403/404/409/429/503, modo cookie e modo `corpo`, CORS com credenciais | premissa não confirmada (ADRs 0021 a 0023) | spec 0003 | web e mobile | Bruno Lucildo |
| Schema `Problema` no OpenAPI para respostas de erro | A DEFINIR (dívida) | spec 0003 | cliente gerado | Bruno Lucildo |
| Autenticidade do webhook e idempotência | A DEFINIR | contexto §5.4 | financeiro | Bruno Lucildo |
| Rotas do catálogo, erros 400/404/409 e convenção de listagem | premissa não confirmada (ADRs 0027 e 0028) | spec 0006 | web, mobile e specs 0007 e 0009 | Bruno Lucildo |
| Rotas de profissionais, conta por e-mail, erros 400/404/409/429 e filtro `servicoId` | premissa não confirmada (ADR 0029) | spec 0007 | web, mobile e specs 0008 e Fase 2 | Bruno Lucildo |
| Rotas de horários, erros 400/403/404/409, `periodo` e disponibilidade configurada | premissa não confirmada (ADR 0030) | spec 0008 | web, mobile e Fase 2 | Bruno Lucildo |
| Rotas de clientes, CPF mascarado e só no detalhe, erros 400/404/409 e busca sem CPF | premissa não confirmada (ADR 0031) | spec 0009 | web, mobile e Fase 2 | Bruno Lucildo |
| Rotas de agendamentos, `422`, `Idempotency-Key` sem expirar | premissa não confirmada (ADR 0033) | spec 0011 | web, mobile e specs 0012 a 0019 | Bruno Lucildo |
| Edição, agenda, contagem, profissionais disponíveis e aviso de afetados | premissa não confirmada (ADR 0036) | spec 0014 | web e specs 0017 e 0019 | Bruno Lucildo |
| Fluxo `GET /v1/eventos`, catálogo, limites e reação do cliente | premissa não confirmada (ADR 0035) | spec 0013 | web, mobile e specs 0014 a 0020 | Bruno Lucildo |
| Horários disponíveis, `"qualquer"`, janela do cliente, `422` do intervalo de início e criação sem exigir a grade | premissa não confirmada (ADR 0034) | spec 0012 | web, mobile e specs 0013 a 0019 | Bruno Lucildo |
| SSE no React Native: leitor próprio sobre `fetch`, sem biblioteca | premissa não confirmada (ADR 0035; iOS não verificado) | spec 0013 | mobile | Bruno Lucildo |
| Tempo real com uma instância da API (várias exigiriam um barramento) | decidido | spec 0013 | escala | — |
