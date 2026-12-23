import { and, asc, eq, gt, inArray, lt } from 'drizzle-orm';
import { agendamento } from '../../../infrastructure/esquema/agendamento.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { AgendamentosAfetados, type AgendamentoAfetado } from '../../profissionais/index.js';

export class AgendamentosAfetadosPostgres extends AgendamentosAfetados {
  noPeriodo(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    de: Date,
    ate: Date,
  ): Promise<AgendamentoAfetado[]> {
    return tx
      .select({ id: agendamento.id, inicio: agendamento.inicio })
      .from(agendamento)
      .where(
        and(
          eq(agendamento.tenantId, barbeariaId),
          eq(agendamento.profissionalId, profissionalId),
          inArray(agendamento.status, ['agendado', 'confirmado']),
          // Semiaberto: quem só encosta na borda não é afetado.
          lt(agendamento.inicio, ate),
          gt(agendamento.fim, de),
        ),
      )
      .orderBy(asc(agendamento.inicio), asc(agendamento.id));
  }
}
