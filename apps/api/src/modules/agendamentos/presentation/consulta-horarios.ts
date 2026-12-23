import { lerFiltroId } from '../../../shared/listagem.js';
import {
  RequisicaoInvalidaException,
  type ErroCampo,
} from '../../../shared/requisicao-invalida.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { FiltroDeHorarios } from '../application/consultar-horarios.js';
import { MAXIMO_SERVICOS, QUALQUER_PROFISSIONAL } from '../application/portas.js';
import { lerDia } from './consulta-agendamentos.js';

/** Lista por vírgula: o parâmetro repetido é 400 (ADR 0028). */
function lerServicos(valor: unknown): string[] | undefined {
  if (typeof valor !== 'string') return undefined;
  const ids = valor.split(',').map((id) => id.toLowerCase());
  const validos =
    ids.length <= MAXIMO_SERVICOS && ids.every(ehUuid) && new Set(ids).size === ids.length;
  return validos ? ids : undefined;
}

/** Os parâmetros da consulta de horários; todos os inválidos saem juntos num 400. */
export function lerConsultaDeHorarios(consulta: Record<string, unknown>): FiltroDeHorarios {
  const erros: ErroCampo[] = [];
  const ler = <T>(leitura: () => T): T | undefined => {
    try {
      return leitura();
    } catch (erro) {
      if (!(erro instanceof RequisicaoInvalidaException)) throw erro;
      erros.push(...erro.erros);
      return undefined;
    }
  };

  const data = ler(() => lerDia(consulta, 'data'));
  if (consulta['data'] === undefined) {
    erros.push({ campo: 'data', mensagem: 'Use uma data AAAA-MM-DD.' });
  }
  const servicoIds = lerServicos(consulta['servicoIds']);
  if (servicoIds === undefined) {
    erros.push({
      campo: 'servicoIds',
      mensagem: `Informe, por vírgula, de 1 a ${MAXIMO_SERVICOS} serviços, sem repetição.`,
    });
  }
  const profissionalId =
    consulta['profissionalId'] === QUALQUER_PROFISSIONAL
      ? QUALQUER_PROFISSIONAL
      : ler(() => lerFiltroId(consulta, 'profissionalId'));
  if (consulta['profissionalId'] === undefined) {
    erros.push({ campo: 'profissionalId', mensagem: 'Informe o profissional ou "qualquer".' });
  }
  const desconsiderar = ler(() => lerFiltroId(consulta, 'desconsiderarAgendamentoId'));

  if (erros.length > 0 || !data || !servicoIds || !profissionalId) {
    throw new RequisicaoInvalidaException(erros);
  }
  return {
    data,
    servicoIds,
    profissionalId,
    ...(desconsiderar === undefined ? {} : { desconsiderarAgendamentoId: desconsiderar }),
  };
}
