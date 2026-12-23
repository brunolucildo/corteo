import type { ConsultarBarbeariaPorCodigo } from '../../../nucleo/barbearia/application/consultar-barbearia-por-codigo.js';
import type { PublicadorEventos, VinculoDeClienteCriado } from '../../../shared/eventos.js';
import { LimiteExcedidoError, type LimiteRequisicoes } from '../../../shared/limite-requisicoes.js';
import type { Relogio } from '../../../shared/relogio.js';
import { REGRA_LIMITE_ENTRADA_CODIGO } from '../domain/limites.js';
import type { CadastroVinculoCliente, VinculoProprio } from '../domain/repositorios.js';
import { CodigoEntradaAusenteError, VinculoJaExisteError } from './erros.js';

export class EntrarPorCodigo {
  constructor(
    private readonly barbearias: ConsultarBarbeariaPorCodigo,
    private readonly vinculos: CadastroVinculoCliente,
    private readonly limite: LimiteRequisicoes,
    private readonly eventos: PublicadorEventos,
    private readonly relogio: Relogio,
  ) {}

  /** `contaId` vem do token. Código malformado, inexistente ou de barbearia inativa dá o mesmo erro. */
  async executar(contaId: string, codigo: string | undefined): Promise<VinculoProprio> {
    if (!codigo) throw new CodigoEntradaAusenteError();

    // A tentativa é reservada antes de consultar o código; só o vínculo criado zera o contador.
    const partes = [contaId];
    const agora = this.relogio.agora();
    const reserva = await this.limite.reservar(REGRA_LIMITE_ENTRADA_CODIGO, partes, agora);
    if (!reserva.permitido) throw new LimiteExcedidoError(reserva.retentarEmSegundos ?? 1);

    const barbearia = await this.barbearias.executar(codigo);
    const criado = await this.vinculos.criar({
      contaId,
      barbeariaId: barbearia.id,
      criadoEm: agora,
    });
    if (!criado) throw new VinculoJaExisteError();

    // Logo após o commit, antes de qualquer outro passo que possa falhar.
    await this.eventos.publicar<VinculoDeClienteCriado>({
      nome: 'VinculoDeClienteCriado',
      vinculoId: criado.id,
      contaId,
      tenantId: barbearia.id,
      atorContaId: contaId,
    });
    await this.limite.zerar(REGRA_LIMITE_ENTRADA_CODIGO, partes);
    return { barbeariaId: barbearia.id, barbeariaNome: barbearia.nome, papel: 'cliente' };
  }
}
