import createClient from 'openapi-fetch';
import { acompanharFluxo, type OuvintesDeEventos } from './eventos';
import type { components, paths } from './gerado/api';

export type { components, paths };
export type { EstadoAoVivo, EventoTempoReal, OuvintesDeEventos } from './eventos';
export { VERSAO_PRIVACIDADE, VERSAO_TERMOS } from './documentos';
export type RespostaSaude = components['schemas']['RespostaSaudeDto'];
export type ProblemaSaude = components['schemas']['ProblemaSaudeDto'];
export type ContaCadastrada = components['schemas']['ContaCadastradaDto'];
export type ContaAtual = components['schemas']['ContaAtualDto'];
export type Sessao = components['schemas']['SessaoDto'];
export type DadosCadastro = components['schemas']['CadastroDto'];
export type RespostaSolicitacaoRedefinicao =
  components['schemas']['SolicitacaoRedefinicaoRespostaDto'];
export type Vinculo = components['schemas']['VinculoDto'];
export type Papel = Vinculo['papel'];
export type Acesso = components['schemas']['AcessoDto'];
export type PaginaAcessos = components['schemas']['AcessosDto'];
export type MudancaAcesso = components['schemas']['AlterarAcessoDto'];
export type CategoriaServico = components['schemas']['CategoriaDto'];
export type PaginaCategorias = components['schemas']['CategoriasDto'];
export type MudancaCategoria = components['schemas']['AlterarCategoriaDto'];
export type Servico = components['schemas']['ServicoDto'];
export type PaginaServicos = components['schemas']['ServicosDto'];
export type DadosServico = components['schemas']['CriarServicoDto'];
export type MudancaServico = components['schemas']['AlterarServicoDto'];
export type Profissional = components['schemas']['ProfissionalDto'];
export type PaginaProfissionais = components['schemas']['ProfissionaisDto'];
export type DadosProfissional = components['schemas']['CriarProfissionalDto'];
export type MudancaProfissional = components['schemas']['AlterarProfissionalDto'];
export type Cliente = components['schemas']['ClienteDto'];
export type ClienteDetalhado = components['schemas']['ClienteDetalhadoDto'];
export type PaginaClientes = components['schemas']['ClientesDto'];
export type DadosCliente = components['schemas']['CriarClienteDto'];
export type MudancaCliente = components['schemas']['AlterarClienteDto'];
export type ConsultaClientes = NonNullable<paths['/v1/clientes']['get']['parameters']['query']>;
export type Jornada = components['schemas']['JornadaDto'];
export type DiaDaJornada = components['schemas']['DiaDaJornadaDto'];
export type MudancaDoDia = components['schemas']['AlterarDiaDto'];
export type Disponibilidade = components['schemas']['DisponibilidadeDto'];
/** A resposta de criação traz `agendamentosAfetados` (vazio = sem aviso). */
export type FolgaCriada = components['schemas']['FolgaCriadaDto'];
export type AusenciaCriada = components['schemas']['AusenciaCriadaDto'];
export type BloqueioCriado = components['schemas']['BloqueioCriadoDto'];
export type AgendamentoNoAviso = components['schemas']['AgendamentoNoAvisoDto'];
export type Agendamento = components['schemas']['AgendamentoDto'];
export type AgendamentoDetalhado = components['schemas']['AgendamentoDetalhadoDto'];
export type PaginaAgendamentos = components['schemas']['AgendamentosDto'];
export type DadosAgendamento = components['schemas']['CriarAgendamentoDto'];
export type MudancaAgendamento = components['schemas']['EditarAgendamentoDto'];
export type HorariosDisponiveis = components['schemas']['HorariosDisponiveisDto'];
export type Agenda = components['schemas']['AgendaDto'];
export type ContagemPorDia = components['schemas']['ContagemPorDiaDto'];
export type ProfissionalDisponivel = components['schemas']['ProfissionalDisponivelDto'];
export type ConsultaAgendamentos = NonNullable<
  paths['/v1/agendamentos']['get']['parameters']['query']
>;
export type ConsultaHorarios =
  paths['/v1/agendamentos/horarios-disponiveis']['get']['parameters']['query'];
export type ConsultaAgenda = NonNullable<
  paths['/v1/agendamentos/agenda']['get']['parameters']['query']
>;
export type ConsultaContagem = NonNullable<
  paths['/v1/agendamentos/contagem-por-dia']['get']['parameters']['query']
>;
export type ConsultaProfissionaisDisponiveis = NonNullable<
  paths['/v1/agendamentos/{id}/profissionais-disponiveis']['get']['parameters']['query']
>;
export type Folga = components['schemas']['FolgaDto'];
export type PaginaFolgas = components['schemas']['FolgasDto'];
export type DadosFolga = components['schemas']['CriarFolgaDto'];
export type MudancaFolga = components['schemas']['AlterarFolgaDto'];
export type Ausencia = components['schemas']['AusenciaDto'];
export type PaginaAusencias = components['schemas']['AusenciasDto'];
export type DadosAusencia = components['schemas']['CriarAusenciaDto'];
export type MudancaAusencia = components['schemas']['AlterarAusenciaDto'];
export type Bloqueio = components['schemas']['BloqueioDto'];
export type PaginaBloqueios = components['schemas']['BloqueiosDto'];
export type DadosBloqueio = components['schemas']['CriarBloqueioDto'];
export type MudancaBloqueio = components['schemas']['AlterarBloqueioDto'];
export type ConsultaExcecoes = NonNullable<
  paths['/v1/profissionais/{id}/folgas']['get']['parameters']['query']
>;
export type ConsultaDisponibilidade = NonNullable<
  paths['/v1/profissionais/{id}/disponibilidade-configurada']['get']['parameters']['query']
>;
export type ConsultaProfissionais = NonNullable<
  paths['/v1/profissionais']['get']['parameters']['query']
>;
export type ConsultaCategorias = NonNullable<
  paths['/v1/categorias-servico']['get']['parameters']['query']
>;
export type ConsultaServicos = NonNullable<paths['/v1/servicos']['get']['parameters']['query']>;

/** Resultado de consultar a saúde, já separado por estado (sem lançar exceção). */
export type ResultadoSaude =
  | { tipo: 'ok'; dados: RespostaSaude }
  | { tipo: 'banco_indisponivel'; problema: ProblemaSaude }
  | { tipo: 'api_indisponivel' };

export interface ErroCampo {
  campo: string;
  mensagem: string;
}

/** Falhas da API já classificadas; as telas decidem a mensagem, nunca repassam o texto bruto. */
export type ErroApi =
  | { tipo: 'validacao'; erros: ErroCampo[] }
  | { tipo: 'conflito'; erros: ErroCampo[] }
  | { tipo: 'credenciais_invalidas' }
  | { tipo: 'bloqueado'; segundos: number | null }
  | { tipo: 'nao_autenticado' }
  | { tipo: 'proibido' }
  | { tipo: 'nao_encontrado' }
  | { tipo: 'indisponivel' };

/** `ativa`: acesso renovado; `anonima`: sem sessão (refresh ausente, expirado ou reutilizado); `indisponivel`: falha de rede/servidor. */
export type SituacaoRenovacao = 'ativa' | 'anonima' | 'indisponivel';

export type Resultado<T> = { ok: true; dados: T } | { ok: false; erro: ErroApi };

/** `tokenNoAparelho`: só no modo `corpo`, quando a saída não apagou o cofre nem chegou ao servidor. */
export type ResultadoSaida = Resultado<null> & { tokenNoAparelho?: true };

/** Cabeçalho próprio exigido pela API nas rotas em modo cookie (defesa contra CSRF; ADR 0023). */
export const CABECALHO_REQUISICAO = 'X-Corteo-Requisicao';
export const VALOR_CABECALHO_REQUISICAO = 'web';
const NOME_TRAVA_RENOVACAO = 'corteo-renovacao-sessao';

interface RespostaOpenApi<D> {
  data?: D;
  error?: unknown;
  response: Response;
}

function ehObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === 'object' && valor !== null;
}

function lerErrosCampo(corpo: unknown): ErroCampo[] {
  if (!ehObjeto(corpo) || !Array.isArray(corpo['erros'])) return [];
  const saida: ErroCampo[] = [];
  for (const item of corpo['erros']) {
    if (
      ehObjeto(item) &&
      typeof item['campo'] === 'string' &&
      typeof item['mensagem'] === 'string'
    ) {
      saida.push({ campo: item['campo'], mensagem: item['mensagem'] });
    }
  }
  return saida;
}

function lerRetryAfter(resposta: Response): number | null {
  const bruto = resposta.headers.get('Retry-After');
  const segundos = bruto === null ? Number.NaN : Number(bruto);
  return Number.isFinite(segundos) && segundos >= 0 ? Math.ceil(segundos) : null;
}

/** Converte uma resposta de erro HTTP em `ErroApi`. */
function classificarErro(resposta: Response, corpo: unknown): ErroApi {
  switch (resposta.status) {
    // 422: regra de negócio recusou um pedido bem formado; a tela mostra junto do campo.
    case 400:
    case 422:
      return { tipo: 'validacao', erros: lerErrosCampo(corpo) };
    case 401:
      return { tipo: 'credenciais_invalidas' };
    case 403:
      return { tipo: 'proibido' };
    case 404:
      return { tipo: 'nao_encontrado' };
    case 409:
      return { tipo: 'conflito', erros: lerErrosCampo(corpo) };
    case 429:
      return { tipo: 'bloqueado', segundos: lerRetryAfter(resposta) };
    default:
      return { tipo: 'indisponivel' };
  }
}

/** Executa `fn` com exclusão entre abas (`navigator.locks`); sem a API, executa direto. */
async function comTrava<T>(nome: string, fn: () => Promise<T>): Promise<T> {
  const travas = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!travas) return fn();
  return travas.request(nome, fn);
}

/** Onde o app nativo guarda o token de renovação (no app, o armazenamento seguro da plataforma). */
export interface ArmazenamentoRenovacao {
  ler(): Promise<string | null>;
  gravar(token: string): Promise<void>;
  apagar(): Promise<void>;
}

/** Clientes não-web (ADR 0023): o refresh vai e volta no corpo, sem cookie nem cabeçalho de CSRF. */
export interface OpcoesModoCorpo {
  modo: 'corpo';
  armazenamento: ArmazenamentoRenovacao;
  /** Enviados em todas as chamadas (ex.: `User-Agent`). */
  cabecalhos?: Record<string, string>;
  /** Tempo limite das chamadas; a renovação tem o seu, maior. */
  tempoLimiteMs?: number;
}

const TEMPO_LIMITE_MS = 10_000;
const TEMPO_LIMITE_RENOVACAO_MS = 30_000;

/**
 * `fetch` com tempo limite. Só `GET` é repetido (uma vez) em falha de rede: repetir a renovação
 * reapresentaria o refresh, e a API trata reuso como ataque.
 */
function criarFetchComLimite(tempoLimiteMs: number): (requisicao: Request) => Promise<Response> {
  return async (requisicao) => {
    const limite = requisicao.url.endsWith('/v1/autenticacao/renovar')
      ? TEMPO_LIMITE_RENOVACAO_MS
      : tempoLimiteMs;
    const tentar = async (): Promise<Response> => {
      const controle = new AbortController();
      const relogio = setTimeout(() => controle.abort(), limite);
      try {
        return await fetch(requisicao, { signal: controle.signal });
      } finally {
        clearTimeout(relogio);
      }
    };
    try {
      return await tentar();
    } catch (erro) {
      if (requisicao.method !== 'GET') throw erro;
      return tentar();
    }
  };
}

/**
 * Cliente tipado da API. O tipo vem do OpenAPI gerado (`pnpm cliente:gerar`, não versionado):
 * mudar o contrato na API quebra a compilação de quem usa estas funções.
 *
 * O token de acesso vive só na memória desta instância (nunca em `localStorage`, `sessionStorage`
 * ou cookie): recarregar a página o perde e `restaurarSessao` o recupera pelo cookie de refresh.
 * No modo `corpo` (app nativo), o que permite recuperá-lo é o refresh guardado em `armazenamento`.
 */
export function criarClienteApi(baseUrl: string, opcoes?: OpcoesModoCorpo) {
  // `credentials: 'omit'` é explícito: o `fetch` do Expo usa `include` por padrão.
  const comum = opcoes && {
    baseUrl,
    credentials: 'omit' as const,
    headers: { ...opcoes.cabecalhos },
    fetch: criarFetchComLimite(opcoes.tempoLimiteMs ?? TEMPO_LIMITE_MS),
  };
  // Saúde: sem credenciais nem cabeçalho próprio (não dispara pré-verificação de CORS).
  const clienteSaude = createClient<paths>(comum ?? { baseUrl });
  // Autenticação na web: cookie de refresh (credentials) e cabeçalho próprio em toda chamada.
  const cliente = createClient<paths>(
    comum ?? {
      baseUrl,
      credentials: 'include',
      headers: { [CABECALHO_REQUISICAO]: VALOR_CABECALHO_REQUISICAO },
    },
  );

  let tokenAcesso: string | null = null;
  let renovacaoEmAndamento: Promise<SituacaoRenovacao> | null = null;
  const ouvintesPerda = new Set<() => void>();
  /** Fluxos de eventos abertos: sair e perder a sessão os fecham. */
  const fluxos = new Set<() => void>();
  let saindo = false;

  function fecharFluxos(): void {
    for (const fechar of fluxos) fechar();
    fluxos.clear();
  }

  async function obterSaude(): Promise<ResultadoSaude> {
    try {
      const { data, error, response } = await clienteSaude.GET('/v1/saude');
      if (data) return { tipo: 'ok', dados: data };
      if (response.status === 503 && error) return { tipo: 'banco_indisponivel', problema: error };
      return { tipo: 'api_indisponivel' };
    } catch {
      // Falha de rede (API fora, CORS): sem resposta HTTP.
      return { tipo: 'api_indisponivel' };
    }
  }

  function interpretar<D>(retorno: RespostaOpenApi<D>): Resultado<D> {
    if (retorno.data !== undefined) return { ok: true, dados: retorno.data };
    return { ok: false, erro: classificarErro(retorno.response, retorno.error) };
  }

  /** Chamada sem corpo de sucesso (204): `data` vem vazio. */
  function interpretarSemCorpo(retorno: RespostaOpenApi<unknown>): Resultado<null> {
    if (retorno.response.ok) return { ok: true, dados: null };
    return { ok: false, erro: classificarErro(retorno.response, retorno.error) };
  }

  async function protegerRede<T>(fn: () => Promise<Resultado<T>>): Promise<Resultado<T>> {
    try {
      return await fn();
    } catch {
      return { ok: false, erro: { tipo: 'indisponivel' } };
    }
  }

  function perderSessao(): void {
    tokenAcesso = null;
    fecharFluxos();
    // Depois de `sair`, o 401 de uma chamada que ficou no ar não é uma sessão perdida.
    if (encerrada) return;
    for (const ouvinte of ouvintesPerda) ouvinte();
  }

  // Estado do modo `corpo`. `undefined`: ainda não lido do armazenamento. Depois de lido, a memória
  // é a fonte: se a gravação falhar, o refresh antigo do armazenamento não é reapresentado.
  let tokenRenovacao: string | null | undefined;
  let encerrada = false;

  async function lerRenovacao(armazenamento: ArmazenamentoRenovacao): Promise<string | null> {
    if (tokenRenovacao === undefined) {
      const guardado = await armazenamento.ler();
      tokenRenovacao ??= guardado;
    }
    return tokenRenovacao;
  }

  async function guardarRenovacao(
    armazenamento: ArmazenamentoRenovacao,
    token: string,
  ): Promise<void> {
    tokenRenovacao = token;
    try {
      await armazenamento.gravar(token);
    } catch {
      // O guardado já foi consumido: melhor nenhum que um antigo na próxima abertura do app.
      await apagarRenovacao(armazenamento);
    }
  }

  /** `false`: o armazenamento recusou a remoção (a memória já foi limpa). */
  async function apagarRenovacao(armazenamento: ArmazenamentoRenovacao): Promise<boolean> {
    try {
      await armazenamento.apagar();
      return true;
    } catch {
      return false;
    }
  }

  /** Descarta o refresh, sem deixar uma renovação em andamento regravá-lo. */
  async function esquecerRenovacao(armazenamento: ArmazenamentoRenovacao): Promise<void> {
    await renovacaoEmAndamento;
    tokenRenovacao = null;
    await apagarRenovacao(armazenamento);
  }

  async function renovarPorCorpo(
    armazenamento: ArmazenamentoRenovacao,
  ): Promise<SituacaoRenovacao> {
    try {
      const atual = await lerRenovacao(armazenamento);
      if (atual === null) {
        tokenAcesso = null;
        return 'anonima';
      }
      const retorno = await cliente.POST('/v1/autenticacao/renovar', {
        body: { tokenRenovacao: atual },
      });
      if (retorno.data?.tokenRenovacao !== undefined) {
        // Grava o novo ANTES de liberar quem espera esta renovação.
        await guardarRenovacao(armazenamento, retorno.data.tokenRenovacao);
        tokenAcesso = retorno.data.tokenAcesso;
        return 'ativa';
      }
      tokenAcesso = null;
      if (retorno.response.status !== 401) return 'indisponivel';
      tokenRenovacao = null;
      await apagarRenovacao(armazenamento);
      return 'anonima';
    } catch {
      return 'indisponivel';
    }
  }

  /** Sair no modo `corpo`: os tokens do aparelho são apagados mesmo que o servidor não responda. */
  async function sairPorCorpo(armazenamento: ArmazenamentoRenovacao): Promise<ResultadoSaida> {
    encerrada = true;
    // Espera a renovação em andamento, para ela não regravar o token depois da remoção.
    await renovacaoEmAndamento;
    let atual: string | null = null;
    let leu = true;
    try {
      atual = await lerRenovacao(armazenamento);
    } catch {
      // Sem leitura não há o que informar ao servidor; a remoção local segue.
      leu = false;
    }
    tokenRenovacao = null;
    tokenAcesso = null;
    const apagou = await apagarRenovacao(armazenamento);
    const marcar = (resultado: Resultado<null>): ResultadoSaida =>
      resultado.ok || apagou ? resultado : { ...resultado, tokenNoAparelho: true };
    if (atual === null) {
      // Sem leitura, a sessão pode seguir ativa no servidor: a saída não está confirmada.
      return leu && apagou
        ? { ok: true, dados: null }
        : marcar({ ok: false, erro: { tipo: 'indisponivel' } });
    }
    const token = atual;
    return marcar(
      await protegerRede(async () =>
        interpretarSemCorpo(
          await cliente.POST('/v1/autenticacao/sair', { body: { tokenRenovacao: token } }),
        ),
      ),
    );
  }

  async function renovarPorCookie(): Promise<SituacaoRenovacao> {
    try {
      const retorno = await cliente.POST('/v1/autenticacao/renovar', { body: {} });
      if (retorno.data) {
        tokenAcesso = retorno.data.tokenAcesso;
        return 'ativa';
      }
      tokenAcesso = null;
      return retorno.response.status === 401 ? 'anonima' : 'indisponivel';
    } catch {
      return 'indisponivel';
    }
  }

  /** Renova o acesso. Uma única chamada por vez: promessa compartilhada + trava entre abas. */
  function renovar(): Promise<SituacaoRenovacao> {
    if (opcoes && encerrada) return Promise.resolve('anonima');
    renovacaoEmAndamento ??= comTrava(NOME_TRAVA_RENOVACAO, () =>
      opcoes ? renovarPorCorpo(opcoes.armazenamento) : renovarPorCookie(),
    ).finally(() => {
      renovacaoEmAndamento = null;
    });
    return renovacaoEmAndamento;
  }

  /** Chamada autenticada: renova antes se não há acesso e tenta de novo uma vez ao receber 401. */
  async function comAcesso<D>(
    chamar: (cabecalhos: Record<string, string>) => Promise<RespostaOpenApi<D>>,
    semCorpo = false,
  ): Promise<Resultado<D>> {
    const executar = async (): Promise<RespostaOpenApi<D>> =>
      chamar({ Authorization: `Bearer ${tokenAcesso ?? ''}` });
    const interpretarResposta = (r: RespostaOpenApi<D>): Resultado<D> =>
      semCorpo ? (interpretarSemCorpo(r) as Resultado<D>) : interpretar(r);

    const aposRenovar = async (): Promise<ErroApi | null> => {
      const situacao = await renovar();
      if (situacao === 'ativa') return null;
      if (situacao === 'anonima') {
        perderSessao();
        return { tipo: 'nao_autenticado' };
      }
      return { tipo: 'indisponivel' };
    };

    return protegerRede(async () => {
      if (tokenAcesso === null) {
        const erro = await aposRenovar();
        if (erro) return { ok: false, erro };
      }
      let retorno = await executar();
      if (retorno.response.status === 401) {
        const erro = await aposRenovar();
        if (erro) return { ok: false, erro };
        retorno = await executar();
        if (retorno.response.status === 401) {
          // Sem isto, a próxima abertura do app renovaria sozinha a sessão que acabou de cair.
          if (opcoes) await esquecerRenovacao(opcoes.armazenamento);
          perderSessao();
          return { ok: false, erro: { tipo: 'nao_autenticado' } };
        }
      }
      return interpretarResposta(retorno);
    });
  }

  return {
    obterSaude,

    cadastrarConta(dados: DadosCadastro): Promise<Resultado<ContaCadastrada>> {
      return protegerRede(async () =>
        interpretar(await cliente.POST('/v1/autenticacao/cadastro', { body: dados })),
      );
    },

    /**
     * Pede o link de redefinição de senha. A API responde sempre igual (202), exista ou não a conta:
     * a tela mostra a mesma mensagem. `validacao` (e-mail malformado) e `bloqueado` (429) são os erros.
     */
    solicitarRedefinicaoSenha(email: string): Promise<Resultado<RespostaSolicitacaoRedefinicao>> {
      return protegerRede(async () =>
        interpretar(await cliente.POST('/v1/autenticacao/redefinicao-senha', { body: { email } })),
      );
    },

    /**
     * Define a nova senha com o token do link (lido do fragmento da URL; vai só no corpo do POST).
     * Token inválido, expirado ou usado volta como `validacao` com `campo: 'token'`; senha fora da
     * política, com `campo: 'senha'`. Sucesso: todas as sessões da conta foram encerradas.
     */
    redefinirSenha(token: string, senha: string): Promise<Resultado<null>> {
      return protegerRede(async () =>
        interpretarSemCorpo(
          await cliente.POST('/v1/autenticacao/redefinicao-senha/confirmar', {
            body: { token, senha },
          }),
        ),
      );
    },

    /**
     * Entra com e-mail e senha; o acesso fica só na memória. O refresh vai para o cookie HttpOnly
     * (web) ou para o `armazenamento` (modo `corpo`).
     */
    entrar(email: string, senha: string): Promise<Resultado<null>> {
      return protegerRede(async () => {
        if (opcoes) await renovacaoEmAndamento;
        const retorno = await cliente.POST('/v1/autenticacao/entrar', {
          body: { email, senha, modo: opcoes ? 'corpo' : 'cookie' },
        });
        if (retorno.data) {
          if (opcoes) {
            const { tokenRenovacao: novo } = retorno.data;
            if (novo === undefined) return { ok: false, erro: { tipo: 'indisponivel' } };
            await guardarRenovacao(opcoes.armazenamento, novo);
          }
          encerrada = false;
          tokenAcesso = retorno.data.tokenAcesso;
          return { ok: true, dados: null };
        }
        return { ok: false, erro: classificarErro(retorno.response, retorno.error) };
      });
    },

    /**
     * Recupera o acesso (ao carregar a página ou abrir o app). `anonima` quando não há sessão.
     * Reentrante: chamadas simultâneas (e de outras abas) viram uma só renovação por vez.
     */
    async restaurarSessao(): Promise<SituacaoRenovacao> {
      if (tokenAcesso !== null) return 'ativa';
      return renovar();
    },

    /**
     * Encerra a sessão no servidor (idempotente). Na web, só esquece o acesso local se o servidor
     * confirmou: erro de rede ou resposta não 2xx volta como erro, para a interface não anunciar uma
     * saída que não aconteceu. No modo `corpo`, os tokens do aparelho são sempre apagados; o erro diz
     * apenas que o servidor não confirmou.
     */
    async sair(): Promise<ResultadoSaida> {
      if (opcoes) {
        fecharFluxos();
        return sairPorCorpo(opcoes.armazenamento);
      }
      saindo = true;
      try {
        const resultado = await protegerRede(async () =>
          interpretarSemCorpo(await cliente.POST('/v1/autenticacao/sair', { body: {} })),
        );
        if (resultado.ok) {
          tokenAcesso = null;
          fecharFluxos();
        }
        return resultado;
      } finally {
        saindo = false;
      }
    },

    /**
     * Acompanha `GET /v1/eventos` da barbearia, renovando o acesso e reconectando. Devolve a função
     * de fechar; chame-a ao sair da tela ou ao escondê-la.
     */
    acompanharEventos(barbeariaId: string, ouvintes: OuvintesDeEventos): () => void {
      const fechar = acompanharFluxo(
        {
          url: `${baseUrl.replace(/\/$/, '')}/v1/eventos`,
          token: () => tokenAcesso,
          renovar,
          saindo: () => saindo,
          perder: async () => {
            // Como nas demais chamadas: sem isto, o app renovaria sozinho a sessão que caiu.
            if (opcoes) await esquecerRenovacao(opcoes.armazenamento);
            perderSessao();
          },
        },
        barbeariaId,
        ouvintes,
      );
      fluxos.add(fechar);
      return () => {
        fluxos.delete(fechar);
        fechar();
      };
    },

    obterConta(): Promise<Resultado<ContaAtual>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/autenticacao/conta', { headers: cabecalhos }),
      );
    },

    async listarSessoes(): Promise<Resultado<Sessao[]>> {
      const resultado = await comAcesso((cabecalhos) =>
        cliente.GET('/v1/autenticacao/sessoes', { headers: cabecalhos }),
      );
      return resultado.ok ? { ok: true, dados: resultado.dados.itens } : resultado;
    },

    async encerrarSessao(id: string): Promise<Resultado<null>> {
      const resultado = await comAcesso(
        (cabecalhos) =>
          cliente.DELETE('/v1/autenticacao/sessoes/{id}', {
            params: { path: { id } },
            headers: cabecalhos,
          }),
        true,
      );
      return resultado.ok ? { ok: true, dados: null } : resultado;
    },

    /** Vínculos ativos da própria conta (barbearia e papel). */
    async listarVinculos(): Promise<Resultado<Vinculo[]>> {
      const resultado = await comAcesso((cabecalhos) =>
        cliente.GET('/v1/vinculos', { headers: cabecalhos }),
      );
      return resultado.ok ? { ok: true, dados: resultado.dados.itens } : resultado;
    },

    /** Entra numa barbearia como cliente. `nao_encontrado`: código inválido; `conflito`: já há vínculo. */
    entrarPorCodigo(codigo: string): Promise<Resultado<Vinculo>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/vinculos', { body: { codigo }, headers: cabecalhos }),
      );
    },

    listarAcessos(barbeariaId: string, pagina: number): Promise<Resultado<PaginaAcessos>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/acessos', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: { pagina } },
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: seria o último administrador ativo. */
    alterarAcesso(
      barbeariaId: string,
      id: string,
      mudanca: MudancaAcesso,
    ): Promise<Resultado<Acesso>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/acessos/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    listarCategorias(
      barbeariaId: string,
      consulta: ConsultaCategorias,
    ): Promise<Resultado<PaginaCategorias>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/categorias-servico', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    consultarCategoria(barbeariaId: string, id: string): Promise<Resultado<CategoriaServico>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/categorias-servico/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: nome já usado entre as ativas. */
    criarCategoria(barbeariaId: string, nome: string): Promise<Resultado<CategoriaServico>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/categorias-servico', {
          params: { header: { 'X-Barbearia': barbeariaId } },
          body: { nome },
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: nome já usado ou há serviços ativos na categoria. */
    alterarCategoria(
      barbeariaId: string,
      id: string,
      mudanca: MudancaCategoria,
    ): Promise<Resultado<CategoriaServico>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/categorias-servico/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    listarServicos(
      barbeariaId: string,
      consulta: ConsultaServicos,
    ): Promise<Resultado<PaginaServicos>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/servicos', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    consultarServico(barbeariaId: string, id: string): Promise<Resultado<Servico>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/servicos/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: nome já usado entre os ativos. */
    criarServico(barbeariaId: string, dados: DadosServico): Promise<Resultado<Servico>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/servicos', {
          params: { header: { 'X-Barbearia': barbeariaId } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: nome já usado ou categoria inativa ao reativar. */
    alterarServico(
      barbeariaId: string,
      id: string,
      mudanca: MudancaServico,
    ): Promise<Resultado<Servico>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/servicos/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    listarClientes(
      barbeariaId: string,
      consulta: ConsultaClientes,
    ): Promise<Resultado<PaginaClientes>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/clientes', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    /** Único retorno com o CPF completo e a data de nascimento. */
    consultarCliente(barbeariaId: string, id: string): Promise<Resultado<ClienteDetalhado>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/clientes/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: CPF já usado na barbearia. */
    criarCliente(barbeariaId: string, dados: DadosCliente): Promise<Resultado<Cliente>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/clientes', {
          params: { header: { 'X-Barbearia': barbeariaId } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: CPF já usado na barbearia. */
    alterarCliente(
      barbeariaId: string,
      id: string,
      mudanca: MudancaCliente,
    ): Promise<Resultado<Cliente>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/clientes/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    listarProfissionais(
      barbeariaId: string,
      consulta: ConsultaProfissionais,
    ): Promise<Resultado<PaginaProfissionais>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    consultarProfissional(barbeariaId: string, id: string): Promise<Resultado<Profissional>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          headers: cabecalhos,
        }),
      );
    },

    criarProfissional(
      barbeariaId: string,
      dados: DadosProfissional,
    ): Promise<Resultado<Profissional>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/profissionais', {
          params: { header: { 'X-Barbearia': barbeariaId } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    alterarProfissional(
      barbeariaId: string,
      id: string,
      mudanca: MudancaProfissional,
    ): Promise<Resultado<Profissional>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/profissionais/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    /**
     * `validacao`: e-mail inválido ou sem conta; `conflito`: conta ou profissional já associado, ou
     * papel incompatível; `bloqueado`: buscas demais por e-mail.
     */
    associarContaAoProfissional(
      barbeariaId: string,
      id: string,
      email: string,
    ): Promise<Resultado<Profissional>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/profissionais/{id}/conta', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: { email },
          headers: cabecalhos,
        }),
      );
    },

    async removerContaDoProfissional(barbeariaId: string, id: string): Promise<Resultado<null>> {
      const resultado = await comAcesso(
        (cabecalhos) =>
          cliente.DELETE('/v1/profissionais/{id}/conta', {
            params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
            headers: cabecalhos,
          }),
        true,
      );
      return resultado.ok ? { ok: true, dados: null } : resultado;
    },

    consultarJornada(barbeariaId: string, id: string): Promise<Resultado<Jornada>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais/{id}/jornada', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          headers: cabecalhos,
        }),
      );
    },

    /** Cada lista enviada substitui a do dia; `[]` limpa. */
    alterarDiaDaJornada(
      barbeariaId: string,
      id: string,
      diaSemana: number,
      mudanca: MudancaDoDia,
    ): Promise<Resultado<DiaDaJornada>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/profissionais/{id}/jornada/{diaSemana}', {
          params: {
            header: { 'X-Barbearia': barbeariaId },
            path: { id, diaSemana: String(diaSemana) },
          },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    consultarDisponibilidade(
      barbeariaId: string,
      id: string,
      consulta: ConsultaDisponibilidade,
    ): Promise<Resultado<Disponibilidade>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais/{id}/disponibilidade-configurada', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    listarFolgas(
      barbeariaId: string,
      id: string,
      consulta: ConsultaExcecoes,
    ): Promise<Resultado<PaginaFolgas>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais/{id}/folgas', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    /** `conflito`: já há folga na data. */
    criarFolga(
      barbeariaId: string,
      id: string,
      dados: DadosFolga,
    ): Promise<Resultado<FolgaCriada>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/profissionais/{id}/folgas', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    /** Só o enviado muda. `conflito`: já há folga na data. */
    alterarFolga(
      barbeariaId: string,
      id: string,
      regraId: string,
      mudanca: MudancaFolga,
    ): Promise<Resultado<Folga>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/profissionais/{id}/folgas/{regraId}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id, regraId } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    async removerFolga(barbeariaId: string, id: string, regraId: string): Promise<Resultado<null>> {
      const resultado = await comAcesso(
        (cabecalhos) =>
          cliente.DELETE('/v1/profissionais/{id}/folgas/{regraId}', {
            params: { header: { 'X-Barbearia': barbeariaId }, path: { id, regraId } },
            headers: cabecalhos,
          }),
        true,
      );
      return resultado.ok ? { ok: true, dados: null } : resultado;
    },

    listarAusencias(
      barbeariaId: string,
      id: string,
      consulta: ConsultaExcecoes,
    ): Promise<Resultado<PaginaAusencias>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais/{id}/ausencias', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    criarAusencia(
      barbeariaId: string,
      id: string,
      dados: DadosAusencia,
    ): Promise<Resultado<AusenciaCriada>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/profissionais/{id}/ausencias', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    /** Só o enviado muda. */
    alterarAusencia(
      barbeariaId: string,
      id: string,
      regraId: string,
      mudanca: MudancaAusencia,
    ): Promise<Resultado<Ausencia>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/profissionais/{id}/ausencias/{regraId}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id, regraId } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    async removerAusencia(
      barbeariaId: string,
      id: string,
      regraId: string,
    ): Promise<Resultado<null>> {
      const resultado = await comAcesso(
        (cabecalhos) =>
          cliente.DELETE('/v1/profissionais/{id}/ausencias/{regraId}', {
            params: { header: { 'X-Barbearia': barbeariaId }, path: { id, regraId } },
            headers: cabecalhos,
          }),
        true,
      );
      return resultado.ok ? { ok: true, dados: null } : resultado;
    },

    listarBloqueios(
      barbeariaId: string,
      id: string,
      consulta: ConsultaExcecoes,
    ): Promise<Resultado<PaginaBloqueios>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/profissionais/{id}/bloqueios', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    criarBloqueio(
      barbeariaId: string,
      id: string,
      dados: DadosBloqueio,
    ): Promise<Resultado<BloqueioCriado>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/profissionais/{id}/bloqueios', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    /** Só o enviado muda. */
    alterarBloqueio(
      barbeariaId: string,
      id: string,
      regraId: string,
      mudanca: MudancaBloqueio,
    ): Promise<Resultado<Bloqueio>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/profissionais/{id}/bloqueios/{regraId}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id, regraId } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    async removerBloqueio(
      barbeariaId: string,
      id: string,
      regraId: string,
    ): Promise<Resultado<null>> {
      const resultado = await comAcesso(
        (cabecalhos) =>
          cliente.DELETE('/v1/profissionais/{id}/bloqueios/{regraId}', {
            params: { header: { 'X-Barbearia': barbeariaId }, path: { id, regraId } },
            headers: cabecalhos,
          }),
        true,
      );
      return resultado.ok ? { ok: true, dados: null } : resultado;
    },

    listarAgendamentos(
      barbeariaId: string,
      consulta: ConsultaAgendamentos,
    ): Promise<Resultado<PaginaAgendamentos>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/agendamentos', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    consultarAgendamento(
      barbeariaId: string,
      id: string,
    ): Promise<Resultado<AgendamentoDetalhado>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/agendamentos/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          headers: cabecalhos,
        }),
      );
    },

    /** Reuse a `chave` ao repetir o mesmo pedido; gere outra quando o conteúdo mudar. */
    criarAgendamento(
      barbeariaId: string,
      dados: DadosAgendamento,
      chave: string,
    ): Promise<Resultado<AgendamentoDetalhado>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/agendamentos', {
          params: { header: { 'X-Barbearia': barbeariaId, 'Idempotency-Key': chave } },
          body: dados,
          headers: cabecalhos,
        }),
      );
    },

    /** Só o enviado muda. `conflito`: o horário foi ocupado. */
    editarAgendamento(
      barbeariaId: string,
      id: string,
      mudanca: MudancaAgendamento,
    ): Promise<Resultado<AgendamentoDetalhado>> {
      return comAcesso((cabecalhos) =>
        cliente.PATCH('/v1/agendamentos/{id}', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: mudanca,
          headers: cabecalhos,
        }),
      );
    },

    cancelarAgendamento(
      barbeariaId: string,
      id: string,
      motivo?: string,
    ): Promise<Resultado<AgendamentoDetalhado>> {
      return comAcesso((cabecalhos) =>
        cliente.POST('/v1/agendamentos/{id}/cancelar', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id } },
          body: motivo === undefined ? {} : { motivo },
          headers: cabecalhos,
        }),
      );
    },

    consultarHorariosDisponiveis(
      barbeariaId: string,
      consulta: ConsultaHorarios,
    ): Promise<Resultado<HorariosDisponiveis>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/agendamentos/horarios-disponiveis', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    /** Traz também os cancelados: a tela decide o que mostrar. */
    consultarAgenda(barbeariaId: string, consulta: ConsultaAgenda): Promise<Resultado<Agenda>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/agendamentos/agenda', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    contarAgendamentosPorDia(
      barbeariaId: string,
      consulta: ConsultaContagem,
    ): Promise<Resultado<ContagemPorDia>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/agendamentos/contagem-por-dia', {
          params: { header: { 'X-Barbearia': barbeariaId }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    consultarProfissionaisDisponiveis(
      barbeariaId: string,
      id: string,
      consulta: ConsultaProfissionaisDisponiveis = {},
    ): Promise<Resultado<ProfissionalDisponivel[]>> {
      return comAcesso((cabecalhos) =>
        cliente.GET('/v1/agendamentos/{id}/profissionais-disponiveis', {
          params: { header: { 'X-Barbearia': barbeariaId }, path: { id }, query: consulta },
          headers: cabecalhos,
        }),
      );
    },

    /** Avisa quando a sessão se perde (refresh recusado): a interface volta ao login. */
    aoPerderSessao(ouvinte: () => void): () => void {
      ouvintesPerda.add(ouvinte);
      return () => {
        ouvintesPerda.delete(ouvinte);
      };
    },
  };
}

export type ClienteApi = ReturnType<typeof criarClienteApi>;
