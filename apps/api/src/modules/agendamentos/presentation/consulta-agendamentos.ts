import { lerFiltroId, lerOrdenacao } from '../../../shared/listagem.js';
import { lerPaginacao } from '../../../shared/paginacao.js';
import {
  RequisicaoInvalidaException,
  type ErroCampo,
} from '../../../shared/requisicao-invalida.js';
import type { ConsultaDeAgendamentos } from '../application/consultar-agendamentos.js';
import { STATUS_AGENDAMENTO, type StatusAgendamento } from '../application/portas.js';

const DATA = /^\d{4}-\d{2}-\d{2}$/;

export function lerDia(consulta: Record<string, unknown>, campo: string): string | undefined {
  const valor = consulta[campo];
  if (valor === undefined) return undefined;
  if (
    typeof valor === 'string' &&
    DATA.test(valor) &&
    valor >= '2000-01-01' &&
    valor <= '2100-12-31'
  ) {
    const dia = new Date(`${valor}T00:00:00Z`);
    if (!Number.isNaN(dia.getTime()) && dia.toISOString().startsWith(valor)) return valor;
  }
  throw new RequisicaoInvalidaException([{ campo, mensagem: 'Use uma data AAAA-MM-DD.' }]);
}

/** Lista por vírgula: o parâmetro repetido é 400 (ADR 0028). */
export function lerStatus(consulta: Record<string, unknown>): StatusAgendamento[] | undefined {
  const valor = consulta['status'];
  if (valor === undefined) return undefined;
  const pedidos = typeof valor === 'string' ? valor.split(',') : [];
  const validos = STATUS_AGENDAMENTO.filter((status) => pedidos.includes(status));
  if (validos.length === 0 || pedidos.some((p) => !validos.includes(p as StatusAgendamento))) {
    throw new RequisicaoInvalidaException([
      { campo: 'status', mensagem: `Informe, por vírgula: ${STATUS_AGENDAMENTO.join(', ')}.` },
    ]);
  }
  return validos;
}

/** Lê os filtros da lista; todos os inválidos saem juntos num 400. */
export function lerConsultaDeAgendamentos(
  consulta: Record<string, unknown>,
): ConsultaDeAgendamentos {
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

  const paginacao = ler(() => lerPaginacao(consulta));
  const ordenacao = ler(() => lerOrdenacao(consulta, ['inicio']));
  const filtros = {
    de: ler(() => lerDia(consulta, 'de')),
    ate: ler(() => lerDia(consulta, 'ate')),
    profissionalId: ler(() => lerFiltroId(consulta, 'profissionalId')),
    clienteId: ler(() => lerFiltroId(consulta, 'clienteId')),
    servicoId: ler(() => lerFiltroId(consulta, 'servicoId')),
    status: ler(() => lerStatus(consulta)),
  };
  if (erros.length > 0 || !paginacao || !ordenacao) throw new RequisicaoInvalidaException(erros);

  const informados = Object.fromEntries(
    Object.entries(filtros).filter(([, valor]) => valor !== undefined),
  ) as Partial<ConsultaDeAgendamentos>;
  return { ...paginacao, direcao: ordenacao.direcao, ...informados };
}
