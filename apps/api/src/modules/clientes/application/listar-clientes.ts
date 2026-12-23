import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type { ConsultaClientes, RepositorioCliente } from './portas.js';
import { resumirCliente, type ClienteResumido } from './visao.js';

export { ORDENACOES_CLIENTE } from './portas.js';

export class ListarClientes {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly clientes: RepositorioCliente,
  ) {}

  async executar(
    barbeariaId: string,
    consulta: ConsultaClientes,
  ): Promise<{ itens: ClienteResumido[]; total: number } & Paginacao> {
    const { pagina, tamanho } = consulta;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const { itens, total } = await this.clientes.listar(tx, barbeariaId, consulta);
      return { itens: itens.map(resumirCliente), total, pagina, tamanho };
    });
  }
}
