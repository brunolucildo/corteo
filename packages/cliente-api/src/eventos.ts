import type { components } from './gerado/api';

type Esquemas = components['schemas'];

/** O que chega por `GET /v1/eventos`, com o tipo gerado do OpenAPI. Só identificadores. */
export type EventoTempoReal =
  | Esquemas['EventoDeAgendamentoDto']
  | Esquemas['EventoDeDisponibilidadeDto']
  | Esquemas['ConexaoAbertaDto']
  | Esquemas['ConexaoEncerradaDto'];

export type EstadoAoVivo = 'conectando' | 'ao_vivo' | 'indisponivel';

export interface OuvintesDeEventos {
  /**
   * Inclui `conexao.aberta`: é depois dela que a tela reconsulta, para compensar o que perdeu
   * (não há retomada).
   */
  aoEvento?: (evento: EventoTempoReal) => void;
  aoEstado?: (estado: EstadoAoVivo) => void;
}

/** O que o acompanhamento usa do cliente da API: o token e a renovação são os mesmos dele. */
export interface SessaoDosEventos {
  url: string;
  token(): string | null;
  /** A renovação compartilhada: nunca há um caminho próprio (reuso do refresh encerra a sessão). */
  renovar(): Promise<'ativa' | 'anonima' | 'indisponivel'>;
  /** A API recusou mesmo com acesso novo, ou a renovação foi recusada. */
  perder(): Promise<void>;
  /** Saída em andamento na web: não renovar enquanto não se sabe o resultado. */
  saindo(): boolean;
}

/** `Record` para o compilador cobrar um tipo novo do contrato. */
const TIPOS: Record<EventoTempoReal['tipo'], true> = {
  'agendamento.criado': true,
  'agendamento.alterado': true,
  'agendamento.cancelado': true,
  'agendamento.status_alterado': true,
  'disponibilidade.alterada': true,
  'conexao.aberta': true,
  'conexao.encerrada': true,
};

const TEMPO_CABECALHOS_MS = 10_000;
const TEMPO_SILENCIO_MS = 60_000;
const ESPERA_MINIMA_MS = 1_000;
const ESPERA_MAXIMA_MS = 30_000;

/**
 * Leitor de `text/event-stream`: devolve o texto de `data:` de cada bloco, mesmo com linhas e
 * caracteres partidos entre os pedaços. Comentários e os demais campos são ignorados.
 */
export function criarLeitorSse(aoDados: (dados: string) => void): (pedaco: Uint8Array) => void {
  const decodificador = new TextDecoder();
  let resto = '';
  let dados: string[] = [];
  let terminouEmCr = false;

  const linha = (texto: string): void => {
    if (texto === '') {
      if (dados.length > 0) aoDados(dados.join('\n'));
      dados = [];
      return;
    }
    if (texto === 'data' || texto.startsWith('data:')) {
      dados.push(texto.slice(5).replace(/^ /, ''));
    }
  };

  return (pedaco) => {
    let texto = decodificador.decode(pedaco, { stream: true });
    if (texto === '') return;
    // CRLF partido entre dois pedaços conta como uma quebra só.
    if (terminouEmCr && texto.startsWith('\n')) texto = texto.slice(1);
    terminouEmCr = texto.endsWith('\r');
    const linhas = (resto + texto).split(/\r\n|\r|\n/);
    resto = linhas.pop() ?? '';
    for (const completa of linhas) linha(completa);
  };
}

function lerEvento(dados: string): EventoTempoReal | undefined {
  try {
    const valor: unknown = JSON.parse(dados);
    if (typeof valor !== 'object' || valor === null) return undefined;
    const { tipo } = valor as { tipo?: unknown };
    // Tipo desconhecido (API mais nova que o app) é ignorado.
    return typeof tipo === 'string' && Object.hasOwn(TIPOS, tipo)
      ? (valor as EventoTempoReal)
      : undefined;
  } catch {
    return undefined;
  }
}

type Fim =
  | { tipo: 'recusada'; status: number }
  | { tipo: 'encerrada'; motivo: Esquemas['ConexaoEncerradaDto']['motivo'] }
  | { tipo: 'queda' };

/** Abre o fluxo e mantém aberto, reconectando. Devolve a função de fechar. */
export function acompanharFluxo(
  sessao: SessaoDosEventos,
  barbeariaId: string,
  { aoEvento, aoEstado }: OuvintesDeEventos,
): () => void {
  let fechado = false;
  let controle: AbortController | undefined;
  let acordar: (() => void) | undefined;
  let falhas = 0;
  /** Token do último `401`: só a recusa de um token posterior a ele perde a sessão. */
  let tokenRecusado: string | null = null;
  let reabriuPorAcesso = false;

  /** O defeito de quem consome não derruba o fluxo (viraria um laço de reconexões). */
  const entregar = (acao: () => void): void => {
    try {
      acao();
    } catch {
      // Sem log aqui: o app não escreve em log, e o erro pode carregar dados da tela.
    }
  };

  let avisado: EstadoAoVivo | undefined;
  /** Só as mudanças chegam à tela. */
  const avisar = (estado: EstadoAoVivo): void => {
    if (fechado || estado === avisado) return;
    avisado = estado;
    entregar(() => aoEstado?.(estado));
  };

  function esperar(): Promise<void> {
    const base = ESPERA_MINIMA_MS * 2 ** falhas++;
    // Variação de ±20% para os aparelhos não voltarem todos juntos.
    const variada = base * (0.8 + 0.4 * Math.random());
    const atraso = Math.min(ESPERA_MAXIMA_MS, Math.max(ESPERA_MINIMA_MS, variada));
    return new Promise((resolver) => {
      const relogio = setTimeout(resolver, atraso);
      acordar = () => {
        clearTimeout(relogio);
        resolver();
      };
    });
  }

  /** Uma conexão, do pedido ao fim. */
  async function conectar(token: string): Promise<Fim> {
    controle = new AbortController();
    const sinal = controle.signal;
    const abortar = controle.abort.bind(controle);
    let relogio = setTimeout(abortar, TEMPO_CABECALHOS_MS);
    const reiniciarSilencio = (): void => {
      clearTimeout(relogio);
      relogio = setTimeout(abortar, TEMPO_SILENCIO_MS);
    };
    try {
      // `Request`, como as demais chamadas; o token vai só no cabeçalho, nunca na URL.
      const pedido = new Request(sessao.url, {
        credentials: 'omit',
        headers: {
          Accept: 'text/event-stream',
          Authorization: `Bearer ${token}`,
          'X-Barbearia': barbeariaId,
        },
      });
      const resposta = await fetch(pedido, { signal: sinal });
      if (!resposta.ok) return { tipo: 'recusada', status: resposta.status };
      const leitor = resposta.body?.getReader();
      if (!leitor) return { tipo: 'queda' };
      // Nem todo `fetch` encerra a leitura ao abortar; cancelar o leitor encerra.
      sinal.addEventListener('abort', () => void leitor.cancel().catch(() => undefined));
      let fim: Fim | undefined;
      const ler = criarLeitorSse((dados) => {
        const evento = lerEvento(dados);
        if (!evento || fechado || fim) return;
        if (evento.tipo === 'conexao.aberta') {
          falhas = 0;
          tokenRecusado = null;
          reabriuPorAcesso = false;
          avisar('ao_vivo');
        } else if (evento.tipo === 'conexao.encerrada') {
          fim = { tipo: 'encerrada', motivo: evento.motivo };
        }
        entregar(() => aoEvento?.(evento));
      });
      reiniciarSilencio();
      while (!fim) {
        const { done, value } = await leitor.read();
        if (done) break;
        reiniciarSilencio();
        ler(value);
      }
      return fim ?? { tipo: 'queda' };
    } catch {
      return { tipo: 'queda' };
    } finally {
      clearTimeout(relogio);
      controle.abort();
    }
  }

  /** `false`: não há como seguir. */
  async function renovarAcesso(usado: string): Promise<boolean> {
    // Outra chamada já renovou: é só reabrir com o token atual.
    if (sessao.token() !== usado && sessao.token() !== null) return true;
    if (sessao.saindo()) {
      await esperar();
      return true;
    }
    // Renovação que lança vale como indisponível.
    const situacao = await sessao.renovar().catch(() => 'indisponivel' as const);
    if (situacao === 'anonima') {
      await sessao.perder();
      return false;
    }
    if (situacao === 'indisponivel') await esperar();
    return true;
  }

  async function manter(): Promise<void> {
    while (!fechado) {
      avisar('conectando');
      const token = sessao.token();
      if (token === null) {
        if (!(await renovarAcesso(''))) break;
        continue;
      }
      const fim = await conectar(token);
      if (fechado) return;
      const acessoAlterado = fim.tipo === 'encerrada' && fim.motivo === 'acesso_alterado';
      if (acessoAlterado && !reabriuPorAcesso) {
        reabriuPorAcesso = true;
        continue;
      }
      avisar('indisponivel');
      // Outro `acesso_alterado` sem ter voltado a abrir: a API manda `conexao.aberta` antes de qualquer
      // encerramento, então é anomalia; parar evita um laço de reaberturas.
      if (acessoAlterado || (fim.tipo === 'encerrada' && fim.motivo === 'limite')) break;
      if (fim.tipo === 'recusada' && (fim.status === 400 || fim.status === 403)) break;
      const recusada = fim.tipo === 'recusada' && fim.status === 401;
      if (recusada && tokenRecusado !== null && tokenRecusado !== token) {
        await sessao.perder();
        break;
      }
      // Qualquer outro fim zera: dois `401` separados por uma queda não são "seguidos".
      tokenRecusado = recusada ? token : null;
      if (recusada || (fim.tipo === 'encerrada' && fim.motivo === 'sessao_expirada')) {
        if (!(await renovarAcesso(token))) break;
      } else {
        await esperar();
      }
    }
    // Parou sozinho (sem acesso, limite ou sessão perdida): só volta se a tela reabrir.
    avisar('indisponivel');
  }

  void manter();

  return () => {
    fechado = true;
    controle?.abort();
    acordar?.();
  };
}
