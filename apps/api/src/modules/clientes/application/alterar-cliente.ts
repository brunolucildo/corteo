import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { dataLocal } from '../../../shared/fuso.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import {
  diferencasCliente,
  validarAlteracaoCliente,
  type EntradaCliente,
} from '../domain/cliente.js';
import { ClienteNaoEncontradoError } from './erros.js';
import type { RepositorioCliente } from './portas.js';
import { resumirCliente, type ClienteResumido } from './visao.js';

export class AlterarCliente {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly clientes: RepositorioCliente,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  /** Sem mudança real, devolve o estado atual sem tocar em `atualizadoEm` nem auditar. */
  async executar(pedido: {
    barbeariaId: string;
    atorContaId: string;
    id: string;
    entrada: EntradaCliente;
  }): Promise<ClienteResumido> {
    const { barbeariaId, atorContaId, entrada } = pedido;
    if (!ehUuid(pedido.id)) throw new ClienteNaoEncontradoError();
    const id = pedido.id.toLowerCase();
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const agora = this.relogio.agora();
      const hoje = dataLocal(agora, await this.fusos.executar(tx, barbeariaId));
      const alteracao = validarAlteracaoCliente(entrada, hoje);
      const atual = await this.clientes.travar(tx, barbeariaId, id);
      if (!atual) throw new ClienteNaoEncontradoError();
      const mudancas = diferencasCliente(atual, alteracao);
      if (Object.keys(mudancas).length === 0) return resumirCliente(atual);
      const alterado = await this.clientes.atualizar(tx, barbeariaId, id, mudancas, agora);

      // Dados e estado mudando juntos geram dois registros.
      const campos = Object.keys(mudancas).filter((campo) => campo !== 'ativo');
      const registro = { clienteId: id, atorContaId, ocorridaEm: agora };
      if (campos.length > 0) {
        await this.clientes.auditar(tx, barbeariaId, {
          ...registro,
          acao: 'cliente.alterado',
          campos,
        });
      }
      if (mudancas.ativo !== undefined) {
        await this.clientes.auditar(tx, barbeariaId, {
          ...registro,
          acao: mudancas.ativo ? 'cliente.ativado' : 'cliente.desativado',
        });
      }
      return resumirCliente(alterado);
    });
  }
}
