import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { ehUuid } from '../../../shared/uuid.js';
import { ClienteNaoEncontradoError } from './erros.js';
import type { RepositorioCliente } from './portas.js';
import { detalharCliente, type ClienteDetalhado } from './visao.js';

export class ConsultarCliente {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly clientes: RepositorioCliente,
  ) {}

  async executar(barbeariaId: string, id: string): Promise<ClienteDetalhado> {
    if (!ehUuid(id)) throw new ClienteNaoEncontradoError();
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const achado = await this.clientes.buscarPorId(tx, barbeariaId, id.toLowerCase());
      if (!achado) throw new ClienteNaoEncontradoError();
      return detalharCliente(achado);
    });
  }
}
