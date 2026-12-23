import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { dataLocal } from '../../../shared/fuso.js';
import type { Relogio } from '../../../shared/relogio.js';
import { validarCliente, type EntradaCliente } from '../domain/cliente.js';
import type { RepositorioCliente } from './portas.js';
import { resumirCliente, type ClienteResumido } from './visao.js';

export class CriarCliente {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly clientes: RepositorioCliente,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  async executar(pedido: {
    barbeariaId: string;
    atorContaId: string;
    entrada: EntradaCliente;
  }): Promise<ClienteResumido> {
    const { barbeariaId, atorContaId, entrada } = pedido;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const agora = this.relogio.agora();
      // "Hoje" é a data local da barbearia.
      const hoje = dataLocal(agora, await this.fusos.executar(tx, barbeariaId));
      const dados = validarCliente(entrada, hoje);
      const criado = await this.clientes.inserir(tx, barbeariaId, dados, agora);
      await this.clientes.auditar(tx, barbeariaId, {
        acao: 'cliente.criado',
        clienteId: criado.id,
        atorContaId,
        ocorridaEm: agora,
      });
      return resumirCliente(criado);
    });
  }
}
