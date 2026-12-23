import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { AgendamentoCancelado, PublicadorEventos } from '../../../shared/eventos.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import { avaliarCancelamento, lerMotivo } from '../domain/cancelamento.js';
import { AgendamentoNaoEncontradoError, AgendamentoNaoPermitidoError } from '../domain/erros.js';
import { eventoDeAgendamento } from './eventos.js';
import type { LinhaDeAgendamento, RepositorioAgendamento } from './portas.js';
import type { AgendamentoDetalhado, VisaoDeAgendamentos } from './visao.js';

export interface PedidoDeCancelamento {
  barbeariaId: string;
  contaId: string;
  papel: Papel;
  id: string;
  motivo: unknown;
}

/**
 * Cancelamento numa transação só (spec 0011): trava o agendamento, lê o relógio depois da trava e
 * grava status, histórico, evento e auditoria. Cancelar um cancelado não grava nada.
 */
export class CancelarAgendamento {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly clientes: ClientesDaBarbearia,
    private readonly visao: VisaoDeAgendamentos,
    private readonly publicador: PublicadorEventos,
    private readonly relogio: Relogio,
  ) {}

  async executar(pedido: PedidoDeCancelamento): Promise<AgendamentoDetalhado> {
    const { barbeariaId, contaId, papel } = pedido;
    if (papel === 'barbeiro') throw new AgendamentoNaoPermitidoError();
    const motivo = lerMotivo(pedido.motivo, papel);
    if (!ehUuid(pedido.id)) throw new AgendamentoNaoEncontradoError();
    const id = pedido.id.toLowerCase();

    const { detalhe, evento } = await this.executor.comBarbearia(barbeariaId, async (tx) => {
      const achado = await this.agendamentos.travar(tx, barbeariaId, id);
      if (!achado) throw new AgendamentoNaoEncontradoError();
      const ehDono =
        papel === 'cliente' &&
        (await this.clientes.idDaConta(tx, barbeariaId, contaId)) === achado.clienteId;
      const agora = this.relogio.agora();
      const decisao = avaliarCancelamento({
        papel,
        ehDono,
        status: achado.status,
        inicio: achado.inicio,
        agora,
      });
      const evento =
        decisao === 'cancelar'
          ? await this.gravar(tx, barbeariaId, contaId, papel, achado, motivo, agora)
          : undefined;
      const gravado = await this.agendamentos.buscar(tx, barbeariaId, id);
      if (!gravado) throw new Error('agendamento_gravado_ausente');
      return { detalhe: await this.visao.detalhar(tx, barbeariaId, papel, gravado), evento };
    });
    // Só depois do commit.
    if (evento) await this.publicador.publicar(evento);
    return detalhe;
  }

  private async gravar(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    papel: 'administrador' | 'cliente',
    achado: LinhaDeAgendamento,
    motivo: string | null,
    agora: Date,
  ): Promise<AgendamentoCancelado> {
    await this.agendamentos.cancelar(tx, barbeariaId, achado.id, {
      motivo,
      mudanca: {
        statusAnterior: achado.status,
        statusNovo: 'cancelado',
        atorContaId: contaId,
        atorPapel: papel,
        ocorridoEm: agora,
      },
    });
    const evento: AgendamentoCancelado = {
      nome: 'AgendamentoCancelado',
      ...eventoDeAgendamento(barbeariaId, achado, contaId, papel),
    };
    await this.agendamentos.registrarEvento(tx, evento, agora);
    if (papel === 'administrador') {
      await this.agendamentos.auditar(tx, barbeariaId, {
        acao: 'agendamento.cancelado',
        agendamentoId: achado.id,
        atorContaId: contaId,
        ocorridaEm: agora,
      });
    }
    return evento;
  }
}
