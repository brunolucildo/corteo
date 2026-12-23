import { DadosProfissionalInvalidosError, type ErroCampoDominio } from '../erros.js';
import { lerData, lerMinuto, textoDoMinuto } from './horario.js';
import { MENSAGEM_DATA_INVALIDA } from './pedido-de-dias.js';

export const TIPOS_AUSENCIA = ['ferias', 'ausencia'] as const;
export type TipoAusencia = (typeof TIPOS_AUSENCIA)[number];
export const TAMANHO_MAXIMO_MOTIVO = 200;

export const MENSAGEM_HORA_INVALIDA = 'Informe um horário HH:MM (o fim aceita 24:00).';
export const MENSAGEM_FIM_ANTES_DO_INICIO = 'O fim deve ser posterior ao início.';
export const MENSAGEM_PERIODO_INVERTIDO = 'A data final não pode ser anterior à inicial.';
export const MENSAGEM_TIPO_INVALIDO = `Informe um tipo: ${TIPOS_AUSENCIA.join(' ou ')}.`;
export const MENSAGEM_MOTIVO_INVALIDO = `O motivo deve ter de 1 a ${TAMANHO_MAXIMO_MOTIVO} caracteres.`;
export const MENSAGEM_MOTIVO_OBRIGATORIO = 'Informe o motivo da ausência.';

export interface DadosFolga {
  data: string;
}

export interface DadosAusencia {
  tipo: TipoAusencia;
  dataInicio: string;
  dataFim: string;
  motivo: string | null;
}

export interface DadosBloqueio {
  data: string;
  inicioMinuto: number;
  fimMinuto: number;
  motivo: string | null;
}

export type EntradaExcecao = Record<string, unknown>;

/**
 * Numa alteração, completa a entrada com o que já está salvo (o estado resultante é validado);
 * sem nenhum campo conhecido, é erro.
 */
function mesclar(entrada: EntradaExcecao, salvo: EntradaExcecao | undefined): EntradaExcecao {
  if (!salvo) return entrada;
  const campos = Object.keys(salvo);
  const enviados = campos.filter((campo) => entrada[campo] !== undefined);
  if (enviados.length === 0) {
    throw new DadosProfissionalInvalidosError([
      { campo: campos[0]!, mensagem: 'Informe ao menos um campo para alterar.' },
    ]);
  }
  return { ...salvo, ...Object.fromEntries(enviados.map((campo) => [campo, entrada[campo]])) };
}

/** Acumula os problemas para devolvê-los todos de uma vez. */
class Leitura {
  private readonly erros: ErroCampoDominio[] = [];

  recusar(campo: string, mensagem: string): void {
    this.erros.push({ campo, mensagem });
  }

  data(campo: string, valor: unknown): string {
    const data = lerData(valor);
    if (data === undefined) this.recusar(campo, MENSAGEM_DATA_INVALIDA);
    return data ?? '';
  }

  minuto(campo: string, valor: unknown, fim: boolean): number {
    const minuto = lerMinuto(valor, fim);
    if (minuto === undefined) this.recusar(campo, MENSAGEM_HORA_INVALIDA);
    return minuto ?? Number.NaN;
  }

  /** Ausente ou `null` é sem motivo. */
  motivo(valor: unknown): string | null {
    if (valor === undefined || valor === null) return null;
    const motivo = typeof valor === 'string' ? valor.normalize('NFC').trim() : '';
    if (motivo === '' || motivo.length > TAMANHO_MAXIMO_MOTIVO || /\p{Cc}/u.test(motivo)) {
      this.recusar('motivo', MENSAGEM_MOTIVO_INVALIDO);
      return null;
    }
    return motivo;
  }

  concluir<T>(dados: T): T {
    if (this.erros.length > 0) throw new DadosProfissionalInvalidosError(this.erros);
    return dados;
  }
}

export function validarFolga(pedido: EntradaExcecao, atual?: DadosFolga): DadosFolga {
  const entrada = mesclar(pedido, atual && { data: atual.data });
  const leitura = new Leitura();
  return leitura.concluir({ data: leitura.data('data', entrada['data']) });
}

export function validarAusencia(pedido: EntradaExcecao, atual?: DadosAusencia): DadosAusencia {
  const entrada = mesclar(
    pedido,
    atual && {
      tipo: atual.tipo,
      dataInicio: atual.dataInicio,
      dataFim: atual.dataFim,
      motivo: atual.motivo,
    },
  );
  const leitura = new Leitura();
  const tipo = TIPOS_AUSENCIA.find((t) => t === entrada['tipo']);
  if (!tipo) leitura.recusar('tipo', MENSAGEM_TIPO_INVALIDO);
  const dataInicio = leitura.data('dataInicio', entrada['dataInicio']);
  const dataFim = leitura.data('dataFim', entrada['dataFim']);
  if (dataInicio && dataFim && dataFim < dataInicio) {
    leitura.recusar('dataFim', MENSAGEM_PERIODO_INVERTIDO);
  }
  const semMotivo = entrada['motivo'] === undefined || entrada['motivo'] === null;
  const motivo = leitura.motivo(entrada['motivo']);
  if (tipo === 'ausencia' && semMotivo) leitura.recusar('motivo', MENSAGEM_MOTIVO_OBRIGATORIO);
  return leitura.concluir({ tipo: tipo ?? 'ferias', dataInicio, dataFim, motivo });
}

export function validarBloqueio(pedido: EntradaExcecao, atual?: DadosBloqueio): DadosBloqueio {
  const entrada = mesclar(
    pedido,
    atual && {
      data: atual.data,
      inicio: textoDoMinuto(atual.inicioMinuto),
      fim: textoDoMinuto(atual.fimMinuto),
      motivo: atual.motivo,
    },
  );
  const leitura = new Leitura();
  const data = leitura.data('data', entrada['data']);
  const inicioMinuto = leitura.minuto('inicio', entrada['inicio'], false);
  const fimMinuto = leitura.minuto('fim', entrada['fim'], true);
  if (inicioMinuto >= fimMinuto) leitura.recusar('fim', MENSAGEM_FIM_ANTES_DO_INICIO);
  const motivo = leitura.motivo(entrada['motivo']);
  return leitura.concluir({ data, inicioMinuto, fimMinuto, motivo });
}
