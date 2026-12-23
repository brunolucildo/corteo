import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { ConsultarNomeDaConta } from '../../identidade-acesso/index.js';
import { sanearNomeDeConta } from '../domain/nome-de-conta.js';
import type { RepositorioCliente } from './portas.js';

/**
 * Cadastro automático de quem ganha vínculo de cliente (spec 0009, R4). Idempotente: conta que já tem
 * cadastro na barbearia não é tocada (nem reativada). Copia SÓ o nome e nunca se liga a um cadastro
 * manual, mesmo com e-mail igual.
 */
export class GarantirClienteDaConta {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly clientes: RepositorioCliente,
    private readonly contas: ConsultarNomeDaConta,
    private readonly relogio: Relogio,
  ) {}

  async executar(pedido: {
    barbeariaId: string;
    contaId: string;
    atorContaId: string;
  }): Promise<void> {
    const { barbeariaId, contaId, atorContaId } = pedido;
    await this.executor.comBarbearia(barbeariaId, async (tx) => {
      const daConta = await this.contas.executar(tx, { barbeariaId, contaId });
      // Sem vínculo nesta barbearia, não há o que cadastrar.
      if (daConta === undefined) return;
      const nome = sanearNomeDeConta(daConta);
      if (nome === undefined) throw new Error('nome_de_conta_invalido');
      const agora = this.relogio.agora();
      const criado = await this.clientes.inserirDaConta(tx, barbeariaId, { contaId, nome }, agora);
      if (!criado) return;
      await this.clientes.auditar(tx, barbeariaId, {
        acao: 'cliente.criado',
        clienteId: criado.id,
        atorContaId,
        ocorridaEm: agora,
      });
    });
  }
}
