import { lerFiltroId } from '../../../shared/listagem.js';
import {
  RequisicaoInvalidaException,
  type ErroCampo,
} from '../../../shared/requisicao-invalida.js';
import {
  VISOES,
  type FiltroDaAgenda,
  type FiltroDaContagem,
} from '../application/consultar-agenda.js';
import { lerDia, lerStatus } from './consulta-agendamentos.js';

const MES = /^(20\d{2}|2100)-(0[1-9]|1[0-2])$/;

/** Lê cada parâmetro e devolve todos os inválidos num só 400; os ausentes ficam de fora. */
function lerTudo<T extends object>(leituras: { [K in keyof T]: () => T[K] | undefined }): T {
  const erros: ErroCampo[] = [];
  const lidos: [string, unknown][] = [];
  for (const [nome, ler] of Object.entries(leituras) as [string, () => unknown][]) {
    try {
      const valor = ler();
      if (valor !== undefined) lidos.push([nome, valor]);
    } catch (erro) {
      if (!(erro instanceof RequisicaoInvalidaException)) throw erro;
      erros.push(...erro.erros);
    }
  }
  if (erros.length > 0) throw new RequisicaoInvalidaException(erros);
  return Object.fromEntries(lidos) as T;
}

export function lerConsultaDaAgenda(consulta: Record<string, unknown>): FiltroDaAgenda {
  return lerTudo<FiltroDaAgenda>({
    visao: () => {
      const visao = VISOES.find((v) => v === (consulta['visao'] ?? 'dia'));
      if (visao === undefined) {
        throw new RequisicaoInvalidaException([
          { campo: 'visao', mensagem: `Informe um de: ${VISOES.join(', ')}.` },
        ]);
      }
      return visao;
    },
    data: () => lerDia(consulta, 'data'),
    profissionalId: () => lerFiltroId(consulta, 'profissionalId'),
  });
}

export function lerConsultaDaContagem(consulta: Record<string, unknown>): FiltroDaContagem {
  return lerTudo<FiltroDaContagem>({
    mes: () => {
      const mes = consulta['mes'];
      if (mes === undefined || (typeof mes === 'string' && MES.test(mes))) return mes;
      throw new RequisicaoInvalidaException([{ campo: 'mes', mensagem: 'Use um mês AAAA-MM.' }]);
    },
    profissionalId: () => lerFiltroId(consulta, 'profissionalId'),
    servicoId: () => lerFiltroId(consulta, 'servicoId'),
    status: () => lerStatus(consulta),
  });
}
