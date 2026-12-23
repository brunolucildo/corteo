import { and, asc, eq } from 'drizzle-orm';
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
    const semana = (lista: ListaDoDia): Promise<TrechoDoDia[]> => {
      const tabela = TABELAS[lista];
      return tx
        .select({
          diaSemana: tabela.diaSemana,
          inicioMinuto: tabela.inicioMinuto,
          fimMinuto: tabela.fimMinuto,
        })
        .from(tabela)
        .where(and(eq(tabela.tenantId, barbeariaId), eq(tabela.profissionalId, profissionalId)))
        .orderBy(asc(tabela.diaSemana), asc(tabela.inicioMinuto));
    };
    return { faixas: await semana('faixas'), intervalos: await semana('intervalos') };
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
