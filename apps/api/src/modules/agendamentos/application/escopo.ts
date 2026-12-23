import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { Escopo } from './portas.js';

/**
 * O que o papel alcança (R11). `undefined` = nada: barbeiro sem profissional associado ou cliente sem
 * cadastro.
 */
export async function escopoDoPapel(
  tx: TransacaoBanco,
  profissionais: ProfissionaisDaBarbearia,
  clientes: ClientesDaBarbearia,
  barbeariaId: string,
  contaId: string,
  papel: Papel,
): Promise<Escopo | undefined> {
  if (papel === 'administrador') return {};
  if (papel === 'barbeiro') {
    const profissionalId = await profissionais.idDaConta(tx, barbeariaId, contaId);
    return profissionalId === undefined ? undefined : { profissionalId };
  }
  const clienteId = await clientes.idDaConta(tx, barbeariaId, contaId);
  return clienteId === undefined ? undefined : { clienteId };
}
