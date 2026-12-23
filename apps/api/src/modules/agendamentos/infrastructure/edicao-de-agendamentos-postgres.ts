import { and, eq, inArray, max } from 'drizzle-orm';
import { violaRestricaoDeExclusao } from '../../../infrastructure/erro-postgres.js';
import { agendamento, agendamentoItem } from '../../../infrastructure/esquema/agendamento.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { EdicaoDeAgendamentos, type EdicaoGravada } from '../application/portas-administrativas.js';
import { ConflitoDeHorarioError } from '../domain/erros.js';

export class EdicaoDeAgendamentosPostgres extends EdicaoDeAgendamentos {
  async atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    { removidos, novos, ...dados }: EdicaoGravada,
  ): Promise<void> {
    try {
      // A linha não conflita consigo mesma: o novo horário pode cruzar o atual.
      await tx
        .update(agendamento)
        .set(dados)
        .where(and(eq(agendamento.tenantId, barbeariaId), eq(agendamento.id, id)));
    } catch (erro) {
      // Sem `cause`: a mensagem do Drizzle traz os parâmetros, inclusive as observações.
      if (violaRestricaoDeExclusao(erro, 'agendamento_sem_sobreposicao')) {
        throw new ConflitoDeHorarioError();
      }
      throw erro;
    }
    if (removidos.length === 0 && novos.length === 0) return;
    const doAgendamento = and(
      eq(agendamentoItem.tenantId, barbeariaId),
      eq(agendamentoItem.agendamentoId, id),
    );
    const [ultima] = await tx
      .select({ posicao: max(agendamentoItem.posicao) })
      .from(agendamentoItem)
      .where(doAgendamento);
    const proxima = (ultima?.posicao ?? -1) + 1;
    if (removidos.length > 0) {
      await tx
        .delete(agendamentoItem)
        .where(and(doAgendamento, inArray(agendamentoItem.servicoId, removidos)));
    }
    if (novos.length > 0) {
      await tx.insert(agendamentoItem).values(
        novos.map((item, i) => ({
          ...item,
          tenantId: barbeariaId,
          agendamentoId: id,
          posicao: proxima + i,
        })),
      );
    }
  }
}
