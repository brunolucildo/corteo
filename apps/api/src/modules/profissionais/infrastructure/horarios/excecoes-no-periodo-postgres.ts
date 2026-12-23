import { and, between, eq, gte, inArray, lte } from 'drizzle-orm';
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
    const lidas = await this.lerEmLote(tx, barbeariaId, [profissionalId], de, ate);
    return lidas.get(profissionalId)!;
  }

  async lerEmLote(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: readonly string[],
    de: string,
    ate: string,
  ): Promise<Map<string, ExcecoesDoPeriodo>> {
    const lidas = new Map(
      profissionalIds.map((id) => [
        id,
        {
          folgas: [] as ExcecoesDoPeriodo['folgas'][number][],
          ausencias: [] as ExcecoesDoPeriodo['ausencias'][number][],
          bloqueios: [] as ExcecoesDoPeriodo['bloqueios'][number][],
        },
      ]),
    );
    if (lidas.size === 0) return lidas;
    const ids = [...profissionalIds];
    const folgas = await tx
      .select({ profissionalId: folga.profissionalId, data: folga.data })
      .from(folga)
      .where(
        and(
          eq(folga.tenantId, barbeariaId),
          inArray(folga.profissionalId, ids),
          between(folga.data, de, ate),
        ),
      );
    const ausencias = await tx
      .select({
        profissionalId: ausencia.profissionalId,
        dataInicio: ausencia.dataInicio,
        dataFim: ausencia.dataFim,
        tipo: ausencia.tipo,
      })
      .from(ausencia)
      .where(
        and(
          eq(ausencia.tenantId, barbeariaId),
          inArray(ausencia.profissionalId, ids),
          lte(ausencia.dataInicio, ate),
          gte(ausencia.dataFim, de),
        ),
      );
    const bloqueios = await tx
      .select({
        profissionalId: bloqueio.profissionalId,
        data: bloqueio.data,
        inicioMinuto: bloqueio.inicioMinuto,
        fimMinuto: bloqueio.fimMinuto,
      })
      .from(bloqueio)
      .where(
        and(
          eq(bloqueio.tenantId, barbeariaId),
          inArray(bloqueio.profissionalId, ids),
          between(bloqueio.data, de, ate),
        ),
      );
    for (const { profissionalId, ...item } of folgas) lidas.get(profissionalId)?.folgas.push(item);
    for (const { profissionalId, ...item } of ausencias) {
      lidas.get(profissionalId)?.ausencias.push(item);
    }
    for (const { profissionalId, ...item } of bloqueios) {
      lidas.get(profissionalId)?.bloqueios.push(item);
    }
    return lidas;
  }
}
