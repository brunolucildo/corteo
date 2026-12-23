import { DadosProfissionalInvalidosError, type ErroCampoDominio } from '../erros.js';
import { DATA_MAXIMA, DATA_MINIMA, lerData } from './horario.js';

export const DIAS_MAXIMOS = 7;
export const MENSAGEM_DATA_INVALIDA = `Informe uma data (AAAA-MM-DD) entre ${DATA_MINIMA} e ${DATA_MAXIMA}.`;
export const MENSAGEM_DIAS_INVALIDOS = `Informe de 1 a ${DIAS_MAXIMOS} dias.`;

/** `data` e `dias` da consulta de disponibilidade; `data` ausente fica para o "hoje" do fuso. */
export function lerPedidoDeDias(
  data: unknown,
  dias: unknown,
): { data: string | undefined; dias: number } {
  const erros: ErroCampoDominio[] = [];
  const lida = data === undefined ? undefined : lerData(data);
  if (data !== undefined && lida === undefined) {
    erros.push({ campo: 'data', mensagem: MENSAGEM_DATA_INVALIDA });
  }
  const quantos = dias === undefined ? '1' : dias;
  if (typeof quantos !== 'string' || !/^[1-7]$/.test(quantos)) {
    erros.push({ campo: 'dias', mensagem: MENSAGEM_DIAS_INVALIDOS });
  }
  if (erros.length > 0) throw new DadosProfissionalInvalidosError(erros);
  return { data: lida, dias: Number(quantos) };
}
