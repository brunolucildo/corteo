import type { Papel } from '../../../shared/autenticacao/papel.js';
import { ehUuid } from '../../../shared/uuid.js';
import { DadosAgendamentoInvalidosError, RegraVioladaError, type ErroDeCampo } from './erros.js';

export const STATUS_AGENDAMENTO = [
  'agendado',
  'confirmado',
  'em_atendimento',
  'concluido',
  'cancelado',
  'cliente_ausente',
] as const;
export type StatusAgendamento = (typeof STATUS_AGENDAMENTO)[number];

export const ORIGENS_AGENDAMENTO = ['administrador', 'cliente'] as const;
export type OrigemAgendamento = (typeof ORIGENS_AGENDAMENTO)[number];

export const MAXIMO_SERVICOS = 20;
export const MAXIMO_OBSERVACOES = 300;
/** Valor de `profissionalId` que deixa o servidor escolher (spec 0012). */
export const QUALQUER_PROFISSIONAL = 'qualquer';

/** O que chega da requisição, sem conversão nenhuma. */
export interface EntradaAgendamento {
  clienteId: unknown;
  profissionalId: unknown;
  servicoIds: unknown;
  inicio: unknown;
  observacoes: unknown;
  chave: unknown;
}

export interface PedidoDeAgendamento {
  /** Ausente só quando quem pede é o próprio cliente. */
  clienteId?: string;
  profissionalId: string;
  servicoIds: string[];
  inicio: Date;
  observacoes: string | null;
  chave?: string;
}

const CHAVE = /^[A-Za-z0-9._-]{8,64}$/;
const INSTANTE =
  /^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):[0-5]\d(:00(\.0+)?)?(Z|[+-]([01]\d|2[0-3]):[0-5]\d)$/;
/** Controle que não é tabulação nem quebra de linha (o `\0` nem cabe numa coluna de texto). */
const CONTROLE = /(?![\t\n\r])\p{Cc}/u;

/** ISO 8601 com fuso, em minuto inteiro, entre 2000 e 2100; `undefined` caso contrário. */
export function lerInstante(valor: unknown): Date | undefined {
  if (typeof valor !== 'string') return undefined;
  const data = INSTANTE.exec(valor)?.[1];
  if (data === undefined || data < '2000-01-01' || data > '2100-12-31') return undefined;
  // `Date` aceita 30 de fevereiro e avança o mês: a data precisa existir no calendário.
  const dia = new Date(`${data}T00:00:00Z`);
  if (Number.isNaN(dia.getTime()) || !dia.toISOString().startsWith(data)) return undefined;
  return new Date(valor);
}

export function lerId(valor: unknown): string | undefined {
  return typeof valor === 'string' && ehUuid(valor) ? valor.toLowerCase() : undefined;
}

export function lerServicos(valor: unknown): string[] | undefined {
  if (!Array.isArray(valor) || valor.length === 0 || valor.length > MAXIMO_SERVICOS) {
    return undefined;
  }
  const ids = valor.map(lerId).filter((id) => id !== undefined);
  return ids.length === valor.length && new Set(ids).size === ids.length ? ids : undefined;
}

/** Texto livre opcional, aparado: `null` = sem texto; `undefined` = malformado. */
export function lerTextoLivre(valor: unknown): string | null | undefined {
  if (valor === undefined || valor === null) return null;
  if (typeof valor !== 'string' || CONTROLE.test(valor)) return undefined;
  return valor.normalize('NFC').trim() || null;
}

/** Conta por caractere, como o `char_length` do banco. */
export function passaDoLimite(texto: string | null, maximo: number): boolean {
  return texto !== null && [...texto].length > maximo;
}

/**
 * Primeiro o formato (400, todos os campos de uma vez), depois o limite das observações (422). Para o
 * cliente, `clienteId` é opcional: vem do cadastro da conta.
 */
export function lerPedidoDeCriacao(entrada: EntradaAgendamento, papel: Papel): PedidoDeAgendamento {
  const erros: ErroDeCampo[] = [];
  const invalido = (campo: string, mensagem: string): void => void erros.push({ campo, mensagem });

  const semCliente =
    papel === 'cliente' && (entrada.clienteId === undefined || entrada.clienteId === null);
  const clienteId = semCliente ? undefined : lerId(entrada.clienteId);
  if (!semCliente && clienteId === undefined) invalido('clienteId', 'Informe o cliente.');

  const profissionalId =
    entrada.profissionalId === QUALQUER_PROFISSIONAL
      ? QUALQUER_PROFISSIONAL
      : lerId(entrada.profissionalId);
  if (profissionalId === undefined) invalido('profissionalId', 'Informe o profissional.');

  const servicoIds = lerServicos(entrada.servicoIds);
  if (servicoIds === undefined) {
    invalido('servicoIds', `Informe de 1 a ${MAXIMO_SERVICOS} serviços, sem repetição.`);
  }

  const inicio = lerInstante(entrada.inicio);
  if (inicio === undefined) {
    invalido('inicio', 'Informe data e hora com fuso, em minuto inteiro (ISO 8601).');
  }

  const observacoes = lerTextoLivre(entrada.observacoes);
  if (observacoes === undefined) invalido('observacoes', 'Observações devem ser um texto.');

  const { chave } = entrada;
  const chaveValida = typeof chave === 'string' && CHAVE.test(chave) ? chave : undefined;
  if (chave !== undefined && chaveValida === undefined) {
    invalido('Idempotency-Key', 'Use de 8 a 64 letras, números, ponto, hífen ou sublinhado.');
  }

  if (
    erros.length > 0 ||
    profissionalId === undefined ||
    servicoIds === undefined ||
    inicio === undefined ||
    observacoes === undefined
  ) {
    throw new DadosAgendamentoInvalidosError(erros);
  }

  if (passaDoLimite(observacoes, MAXIMO_OBSERVACOES)) {
    const mensagem = `As observações têm no máximo ${MAXIMO_OBSERVACOES} caracteres.`;
    throw new RegraVioladaError(mensagem, [{ campo: 'observacoes', mensagem }]);
  }

  return {
    ...(clienteId === undefined ? {} : { clienteId }),
    profissionalId,
    servicoIds,
    inicio,
    observacoes,
    ...(chaveValida === undefined ? {} : { chave: chaveValida }),
  };
}

/** Início + soma das durações + o MAIOR tempo adicional, uma vez (R3). Tempo real decorrido. */
export function calcularFim(
  inicio: Date,
  servicos: readonly { duracaoMinutos: number; tempoAdicionalMinutos: number }[],
): Date {
  const duracao = servicos.reduce((total, s) => total + s.duracaoMinutos, 0);
  const adicional = Math.max(0, ...servicos.map((s) => s.tempoAdicionalMinutos));
  return new Date(inicio.getTime() + (duracao + adicional) * 60_000);
}
