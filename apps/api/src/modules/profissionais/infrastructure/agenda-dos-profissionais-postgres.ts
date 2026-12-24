import { and, asc, eq, inArray, or } from 'drizzle-orm';
import { profissional } from '../../../infrastructure/esquema/profissional.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import {
  AgendaDosProfissionais,
  type ProfissionalDaAgenda,
  type RecorteDeProfissionais,
} from '../application/agenda-dos-profissionais.js';
import type { ExcecoesNoPeriodo } from '../application/horarios/portas-excecoes.js';
import type { RepositorioJornada } from '../application/horarios/portas.js';
import { detalharDia } from '../domain/horarios/agenda-do-dia.js';
import { somarDias, textoDoMinuto, type Trecho } from '../domain/horarios/horario.js';

const emHoras = <T extends Trecho>({ inicioMinuto, fimMinuto }: T) => ({
  inicio: textoDoMinuto(inicioMinuto),
  fim: textoDoMinuto(fimMinuto),
});

export class AgendaDosProfissionaisPostgres extends AgendaDosProfissionais {
  constructor(
    private readonly jornadas: RepositorioJornada,
    private readonly excecoes: ExcecoesNoPeriodo,
  ) {
    super();
  }

  async ler(
    tx: TransacaoBanco,
    barbeariaId: string,
    { incluir, somente }: RecorteDeProfissionais,
    de: string,
    ate: string,
  ): Promise<ProfissionalDaAgenda[]> {
    const quais =
      somente === undefined
        ? or(
            eq(profissional.ativo, true),
            incluir.length === 0 ? undefined : inArray(profissional.id, [...incluir]),
          )
        : eq(profissional.id, somente);
    const linhas = await tx
      .select({ id: profissional.id, nome: profissional.nomeExibicao, ativo: profissional.ativo })
      .from(profissional)
      .where(and(eq(profissional.tenantId, barbeariaId), quais))
      .orderBy(asc(profissional.criadoEm), asc(profissional.id));
    if (linhas.length === 0) return [];
    const ids = linhas.map((linha) => linha.id);
    const jornadas = await this.jornadas.lerEmLote(tx, barbeariaId, ids);
    const excecoes = await this.excecoes.lerEmLote(tx, barbeariaId, ids, de, ate);
    const datas: string[] = [];
    for (let data = de; data <= ate; data = somarDias(data, 1)) datas.push(data);
    return linhas.map((linha) => {
      const regras = { ...jornadas.get(linha.id)!, ...excecoes.get(linha.id)! };
      return {
        ...linha,
        dias: datas.map((data) => {
          const { faixas, indisponiveis } = detalharDia(regras, data);
          return {
            data,
            faixas: faixas.map(emHoras),
            indisponiveis: indisponiveis.map((i) => ({ tipo: i.tipo, ...emHoras(i) })),
          };
        }),
      };
    });
  }
}
