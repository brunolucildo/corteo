import { and, between, eq, gte, lte } from 'drizzle-orm';
import { ausencia, bloqueio, folga } from '../../../../infrastructure/esquema/horario.js';
import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import {
  ExcecoesNoPeriodo,
  type ExcecoesDoPeriodo,
} from '../../application/horarios/portas-excecoes.js';

export class ExcecoesNoPeriodoPostgres extends ExcecoesNoPeriodo {
  async ler(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    de: string,
    ate: string,
  ): Promise<ExcecoesDoPeriodo> {
    const folgas = await tx
      .select({ data: folga.data })
      .from(folga)
      .where(
        and(
          eq(folga.tenantId, barbeariaId),
          eq(folga.profissionalId, profissionalId),
          between(folga.data, de, ate),
        ),
      );
    const ausencias = await tx
      .select({ dataInicio: ausencia.dataInicio, dataFim: ausencia.dataFim })
      .from(ausencia)
      .where(
        and(
          eq(ausencia.tenantId, barbeariaId),
          eq(ausencia.profissionalId, profissionalId),
          lte(ausencia.dataInicio, ate),
          gte(ausencia.dataFim, de),
        ),
      );
    const bloqueios = await tx
      .select({
        data: bloqueio.data,
        inicioMinuto: bloqueio.inicioMinuto,
        fimMinuto: bloqueio.fimMinuto,
      })
      .from(bloqueio)
      .where(
        and(
          eq(bloqueio.tenantId, barbeariaId),
          eq(bloqueio.profissionalId, profissionalId),
          between(bloqueio.data, de, ate),
        ),
      );
    return { folgas, ausencias, bloqueios };
  }
}
