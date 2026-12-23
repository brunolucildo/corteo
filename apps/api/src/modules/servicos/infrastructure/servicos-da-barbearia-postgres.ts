import { and, asc, eq, inArray } from 'drizzle-orm';
import { servico } from '../../../infrastructure/esquema/servico.js';
import { porNome } from '../../../infrastructure/listagem-sql.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import {
  ServicosDaBarbearia,
  type ServicoParaAgendar,
  type ServicoParaConsulta,
  type ServicoResumido,
} from '../application/servicos-da-barbearia.js';

export class ServicosDaBarbeariaPostgres extends ServicosDaBarbearia {
  async travarAtivos(tx: TransacaoBanco, barbeariaId: string, ids: string[]): Promise<string[]> {
    if (ids.length === 0) return [];
    const linhas = await tx
      .select({ id: servico.id })
      .from(servico)
      .where(
        and(eq(servico.tenantId, barbeariaId), inArray(servico.id, ids), eq(servico.ativo, true)),
      )
      .orderBy(asc(servico.id))
      .for('share');
    return linhas.map((linha) => linha.id);
  }

  async travarParaAgendar(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ServicoParaAgendar[]> {
    if (ids.length === 0) return [];
    return tx
      .select({
        id: servico.id,
        nome: servico.nome,
        precoCentavos: servico.precoCentavos,
        duracaoMinutos: servico.duracaoMinutos,
        tempoAdicionalMinutos: servico.tempoAdicionalMinutos,
      })
      .from(servico)
      .where(
        and(eq(servico.tenantId, barbeariaId), inArray(servico.id, ids), eq(servico.ativo, true)),
      )
      .orderBy(asc(servico.id))
      .for('share');
  }

  async lerParaConsulta(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
    opcoes?: { incluirInativos: boolean },
  ): Promise<ServicoParaConsulta[]> {
    if (ids.length === 0) return [];
    return tx
      .select({
        id: servico.id,
        duracaoMinutos: servico.duracaoMinutos,
        tempoAdicionalMinutos: servico.tempoAdicionalMinutos,
        intervaloInicioMinutos: servico.intervaloInicioMinutos,
      })
      .from(servico)
      .where(
        and(
          eq(servico.tenantId, barbeariaId),
          inArray(servico.id, ids),
          opcoes?.incluirInativos ? undefined : eq(servico.ativo, true),
        ),
      );
  }

  async resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ServicoResumido[]> {
    if (ids.length === 0) return [];
    return tx
      .select({ id: servico.id, nome: servico.nome, ativo: servico.ativo })
      .from(servico)
      .where(and(eq(servico.tenantId, barbeariaId), inArray(servico.id, ids)))
      .orderBy(asc(porNome(servico.nome)), asc(servico.id));
  }
}
