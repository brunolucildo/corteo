import { and, asc, eq, exists, gt, gte, inArray, lt, sql } from 'drizzle-orm';
import { agendamento, agendamentoItem } from '../../../infrastructure/esquema/agendamento.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { ConsultasDaAgenda, type FiltroDeContagem } from '../application/portas-administrativas.js';
import type { AgendamentoDaLista } from '../application/portas.js';
import { itensDe } from './repositorio-agendamento-postgres.js';

/** Nenhum atendimento passa de dois dias: limita a varredura do índice por `inicio`. */
const FOLGA = 48 * 3_600_000;

export class ConsultasDaAgendaPostgres extends ConsultasDaAgenda {
  async noPeriodo(
    tx: TransacaoBanco,
    barbeariaId: string,
    de: Date,
    ate: Date,
    profissionalId?: string,
  ): Promise<AgendamentoDaLista[]> {
    const linhas = await tx
      .select({
        id: agendamento.id,
        clienteId: agendamento.clienteId,
        profissionalId: agendamento.profissionalId,
        inicio: agendamento.inicio,
        fim: agendamento.fim,
        status: agendamento.status,
        origem: agendamento.origem,
        criadoEm: agendamento.criadoEm,
        atualizadoEm: agendamento.atualizadoEm,
      })
      .from(agendamento)
      .where(
        and(
          eq(agendamento.tenantId, barbeariaId),
          profissionalId === undefined ? undefined : eq(agendamento.profissionalId, profissionalId),
          gte(agendamento.inicio, new Date(de.getTime() - FOLGA)),
          lt(agendamento.inicio, ate),
          gt(agendamento.fim, de),
        ),
      )
      .orderBy(asc(agendamento.inicio), asc(agendamento.id));
    const itens = await itensDe(
      tx,
      barbeariaId,
      linhas.map((linha) => linha.id),
    );
    return linhas.map((linha) => ({ ...linha, itens: itens.get(linha.id) ?? [] }));
  }

  async inicios(
    tx: TransacaoBanco,
    barbeariaId: string,
    { de, ate, profissionalId, servicoId, status }: FiltroDeContagem,
  ): Promise<Date[]> {
    const linhas = await tx
      .select({ inicio: agendamento.inicio })
      .from(agendamento)
      .where(
        and(
          eq(agendamento.tenantId, barbeariaId),
          gte(agendamento.inicio, de),
          lt(agendamento.inicio, ate),
          inArray(agendamento.status, [...status]),
          profissionalId === undefined ? undefined : eq(agendamento.profissionalId, profissionalId),
          servicoId === undefined
            ? undefined
            : exists(
                tx
                  .select({ um: sql`1` })
                  .from(agendamentoItem)
                  .where(
                    and(
                      eq(agendamentoItem.tenantId, barbeariaId),
                      eq(agendamentoItem.agendamentoId, agendamento.id),
                      eq(agendamentoItem.servicoId, servicoId),
                    ),
                  ),
              ),
        ),
      );
    return linhas.map((linha) => linha.inicio);
  }
}
