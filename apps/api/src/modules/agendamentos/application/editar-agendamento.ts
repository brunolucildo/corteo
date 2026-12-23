import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { PublicadorEventos } from '../../../shared/eventos.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { ehUuid } from '../../../shared/uuid.js';
import { lerEdicao, type EntradaDeEdicao } from '../domain/edicao.js';
import { AgendamentoNaoEncontradoError, AgendamentoNaoPermitidoError } from '../domain/erros.js';
import type { RepositorioAgendamento } from './portas.js';
import type { RemarcarAgendamento } from './remarcar-agendamento.js';
import type { AgendamentoDetalhado, VisaoDeAgendamentos } from './visao.js';

export interface PedidoDeEdicao {
  barbeariaId: string;
  contaId: string;
  papel: Papel;
  id: string;
  entrada: EntradaDeEdicao;
}

/** `PATCH` do administrador (spec 0014, R6, R8, R14): uma transação, tudo ou nada. */
export class EditarAgendamento {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly remarcacao: RemarcarAgendamento,
    private readonly visao: VisaoDeAgendamentos,
    private readonly publicador: PublicadorEventos,
  ) {}

  async executar(pedido: PedidoDeEdicao): Promise<AgendamentoDetalhado> {
    const { barbeariaId, contaId, papel } = pedido;
    if (papel !== 'administrador') throw new AgendamentoNaoPermitidoError();
    const edicao = lerEdicao(pedido.entrada);
    if (!ehUuid(pedido.id)) throw new AgendamentoNaoEncontradoError();
    const id = pedido.id.toLowerCase();

    const { detalhe, evento } = await this.executor.comBarbearia(barbeariaId, async (tx) => {
      const evento = await this.remarcacao.executar(tx, {
        barbeariaId,
        contaId,
        papel,
        id,
        edicao,
      });
      const gravado = await this.agendamentos.buscar(tx, barbeariaId, id);
      if (!gravado) throw new Error('agendamento_gravado_ausente');
      return { detalhe: await this.visao.detalhar(tx, barbeariaId, papel, gravado), evento };
    });
    // Só depois do commit.
    if (evento) await this.publicador.publicar(evento);
    return detalhe;
  }
}
