import { and, asc, count, eq, exists, inArray, sql } from 'drizzle-orm';
import { profissionalServico } from '../../../infrastructure/esquema/profissional-servico.js';
import { profissional } from '../../../infrastructure/esquema/profissional.js';
import {
  emDirecao,
  filtroDeBusca,
  filtroDeEstado,
  porNome,
} from '../../../infrastructure/listagem-sql.js';
import { registrarAuditoria } from '../../../infrastructure/registro-auditoria.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import {
  RepositorioProfissional,
  type AuditoriaProfissional,
  type ConsultaProfissionais,
} from '../application/portas.js';
import type {
  AlteracaoDeProfissional,
  DadosProfissional,
  Profissional,
} from '../domain/profissional.js';

export const COLUNAS_PROFISSIONAL = {
  id: profissional.id,
  nomeExibicao: profissional.nomeExibicao,
  ativo: profissional.ativo,
  contaId: profissional.contaId,
  criadoEm: profissional.criadoEm,
  atualizadoEm: profissional.atualizadoEm,
};

/** Filtro explícito além da RLS (ADR 0004). */
function este(barbeariaId: string, id: string) {
  return and(eq(profissional.tenantId, barbeariaId), eq(profissional.id, id));
}

export class RepositorioProfissionalPostgres extends RepositorioProfissional {
  async inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    dados: DadosProfissional,
    agora: Date,
  ): Promise<Profissional> {
    const [criado] = await tx
      .insert(profissional)
      .values({ ...dados, tenantId: barbeariaId, criadoEm: agora, atualizadoEm: agora })
      .returning(COLUNAS_PROFISSIONAL);
    if (!criado) throw new Error('profissional_nao_inserido');
    return criado;
  }

  async buscarPorId(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Profissional | undefined> {
    const [linha] = await tx
      .select(COLUNAS_PROFISSIONAL)
      .from(profissional)
      .where(este(barbeariaId, id));
    return linha;
  }

  async travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<Profissional | undefined> {
    const [linha] = await tx
      .select(COLUNAS_PROFISSIONAL)
      .from(profissional)
      .where(este(barbeariaId, id))
      .for('no key update');
    return linha;
  }

  async atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    mudancas: AlteracaoDeProfissional,
    agora: Date,
  ): Promise<Profissional> {
    const [alterado] = await tx
      .update(profissional)
      .set({ ...mudancas, atualizadoEm: agora })
      .where(este(barbeariaId, id))
      .returning(COLUNAS_PROFISSIONAL);
    if (!alterado) throw new Error('profissional_alterado_ausente');
    return alterado;
  }

  auditar(
    tx: TransacaoBanco,
    barbeariaId: string,
    { acao, profissionalId, atorContaId, contaId, ocorridaEm }: AuditoriaProfissional,
  ): Promise<void> {
    return registrarAuditoria(tx, {
      barbeariaId,
      grupo: 'profissionais',
      acao,
      ator: { tipo: 'conta', contaId: atorContaId },
      alvo: { tipo: 'profissional', id: profissionalId },
      ...(contaId === undefined ? {} : { detalhes: { contaId } }),
      ocorridaEm,
    });
  }

  async servicoIdsDe(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalIds: string[],
  ): Promise<Map<string, string[]>> {
    const porProfissional = new Map<string, string[]>();
    if (profissionalIds.length === 0) return porProfissional;
    const linhas = await tx
      .select({
        profissionalId: profissionalServico.profissionalId,
        servicoId: profissionalServico.servicoId,
      })
      .from(profissionalServico)
      .where(
        and(
          eq(profissionalServico.tenantId, barbeariaId),
          inArray(profissionalServico.profissionalId, profissionalIds),
        ),
      );
    for (const { profissionalId, servicoId } of linhas) {
      porProfissional.set(profissionalId, [
        ...(porProfissional.get(profissionalId) ?? []),
        servicoId,
      ]);
    }
    return porProfissional;
  }

  async adicionarServicos(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    servicoIds: string[],
    agora: Date,
  ): Promise<void> {
    if (servicoIds.length === 0) return;
    await tx.insert(profissionalServico).values(
      servicoIds.map((servicoId) => ({
        tenantId: barbeariaId,
        profissionalId,
        servicoId,
        criadoEm: agora,
      })),
    );
  }

  async removerServicos(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    servicoIds: string[],
  ): Promise<void> {
    if (servicoIds.length === 0) return;
    await tx
      .delete(profissionalServico)
      .where(
        and(
          eq(profissionalServico.tenantId, barbeariaId),
          eq(profissionalServico.profissionalId, profissionalId),
          inArray(profissionalServico.servicoId, servicoIds),
        ),
      );
  }

  async listarAtivos(
    tx: TransacaoBanco,
    barbeariaId: string,
    { pagina, tamanho, busca, estado = 'ativos', ordenacao, servicoId }: ConsultaProfissionais,
  ): Promise<{ itens: Profissional[]; total: number }> {
    const recorte = and(
      eq(profissional.tenantId, barbeariaId),
      filtroDeEstado(profissional.ativo, estado),
      filtroDeBusca(profissional.nomeExibicao, busca),
      servicoId === undefined
        ? undefined
        : exists(
            tx
              .select({ um: sql`1` })
              .from(profissionalServico)
              .where(
                and(
                  eq(profissionalServico.tenantId, barbeariaId),
                  eq(profissionalServico.profissionalId, profissional.id),
                  eq(profissionalServico.servicoId, servicoId),
                ),
              ),
          ),
    );
    const [contagem] = await tx.select({ total: count() }).from(profissional).where(recorte);
    const ordens = {
      nomeExibicao: porNome(profissional.nomeExibicao),
      atualizadoEm: profissional.atualizadoEm,
    };
    const itens = await tx
      .select(COLUNAS_PROFISSIONAL)
      .from(profissional)
      .where(recorte)
      .orderBy(
        emDirecao(ordens[ordenacao?.campo ?? 'nomeExibicao'], ordenacao?.direcao),
        asc(profissional.id),
      )
      .limit(tamanho)
      .offset((pagina - 1) * tamanho);
    return { itens, total: contagem?.total ?? 0 };
  }
}
