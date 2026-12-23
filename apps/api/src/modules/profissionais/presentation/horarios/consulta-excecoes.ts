import { lerPaginacao, type Paginacao } from '../../../../shared/paginacao.js';
import {
  RequisicaoInvalidaException,
  type ErroCampo,
} from '../../../../shared/requisicao-invalida.js';
import { PERIODOS, type ConsultaExcecoes } from '../../application/horarios/excecoes.js';

/** `?pagina&tamanho&periodo` (padrão `atuais`), com todos os erros de uma vez. */
export function lerConsultaDeExcecoes(consulta: Record<string, unknown>): ConsultaExcecoes {
  const erros: ErroCampo[] = [];
  let paginacao: Paginacao | undefined;
  try {
    paginacao = lerPaginacao(consulta);
  } catch (erro) {
    if (!(erro instanceof RequisicaoInvalidaException)) throw erro;
    erros.push(...erro.erros);
  }
  const pedido = consulta['periodo'] ?? 'atuais';
  const periodo = PERIODOS.find((p) => p === pedido);
  if (!periodo) {
    erros.push({ campo: 'periodo', mensagem: `Período deve ser um de: ${PERIODOS.join(', ')}.` });
  }
  if (!paginacao || !periodo) throw new RequisicaoInvalidaException(erros);
  return { ...paginacao, periodo };
}
