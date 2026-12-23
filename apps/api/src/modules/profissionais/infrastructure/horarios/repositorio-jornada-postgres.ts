import { and, asc, eq, inArray } from 'drizzle-orm';
import { jornadaFaixa, jornadaIntervalo } from '../../../../infrastructure/esquema/horario.js';
import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import {
  RepositorioJornada,
  type Jornada,
  type ListaDoDia,
} from '../../application/horarios/portas.js';
import type { TrechoDoDia } from '../../domain/horarios/disponibilidade.js';
import type { Trecho } from '../../domain/horarios/horario.js';

const TABELAS = { faixas: jornadaFaixa, intervalos: jornadaIntervalo } as const;

export class RepositorioJornadaPostgres extends RepositorioJornada {
  async ler(tx: TransacaoBanco, barbeariaId: string, profissionalId: string): Promise<Jornada> {
    const lidas = await this.lerEmLote(tx, barbeariaId, [profissionalId]);
    return lidas.get(profissionalId)!;
  }

  async lerEmLote(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: readonly string[],
  ): Promise<Map<string, Jornada>> {
    const lidas = new Map(
      profissionalIds.map((id) => [
        id,
        { faixas: [] as TrechoDoDia[], intervalos: [] as TrechoDoDia[] },
      ]),
    );
    if (lidas.size === 0) return lidas;
    for (const lista of ['faixas', 'intervalos'] as const) {
      const tabela = TABELAS[lista];
      const linhas = await tx
        .select({
          profissionalId: tabela.profissionalId,
          diaSemana: tabela.diaSemana,
          inicioMinuto: tabela.inicioMinuto,
          fimMinuto: tabela.fimMinuto,
        })
        .from(tabela)
        .where(
          and(
            eq(tabela.tenantId, barbeariaId),
            inArray(tabela.profissionalId, [...profissionalIds]),
          ),
        )
        .orderBy(asc(tabela.diaSemana), asc(tabela.inicioMinuto));
      for (const { profissionalId, ...trecho } of linhas) {
        lidas.get(profissionalId)?.[lista].push(trecho);
      }
    }
    return lidas;
  }

  async substituirDia(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    diaSemana: number,
    lista: ListaDoDia,
    trechos: readonly Trecho[],
    agora: Date,
  ): Promise<void> {
    const tabela = TABELAS[lista];
    await tx
      .delete(tabela)
      .where(
        and(
          eq(tabela.tenantId, barbeariaId),
          eq(tabela.profissionalId, profissionalId),
          eq(tabela.diaSemana, diaSemana),
        ),
      );
    if (trechos.length === 0) return;
    await tx.insert(tabela).values(
      trechos.map(({ inicioMinuto, fimMinuto }) => ({
        tenantId: barbeariaId,
        profissionalId,
        diaSemana,
        inicioMinuto,
        fimMinuto,
        criadoEm: agora,
      })),
    );
  }
}
