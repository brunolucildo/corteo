import { and, asc, count, desc, eq, gte, lt, type AnyColumn, type SQL } from 'drizzle-orm';
import { ausencia, bloqueio, folga } from '../../../../infrastructure/esquema/horario.js';
import { violaRestricaoUnica } from '../../../../infrastructure/erro-postgres.js';
import type { TransacaoBanco } from '../../../../shared/executor-transacional.js';
import {
  RepositorioAusencias,
  RepositorioBloqueios,
  RepositorioFolgas,
  type ConsultaExcecoes,
  type Periodo,
  type Registro,
} from '../../application/horarios/portas-excecoes.js';
import { FolgaRepetidaError } from '../../domain/erros.js';
import type { DadosAusencia, DadosBloqueio, DadosFolga } from '../../domain/horarios/excecoes.js';

const COLUNAS_FOLGA = {
  id: folga.id,
  data: folga.data,
  criadoEm: folga.criadoEm,
  atualizadoEm: folga.atualizadoEm,
};
const COLUNAS_AUSENCIA = {
  id: ausencia.id,
  tipo: ausencia.tipo,
  dataInicio: ausencia.dataInicio,
  dataFim: ausencia.dataFim,
  motivo: ausencia.motivo,
  criadoEm: ausencia.criadoEm,
  atualizadoEm: ausencia.atualizadoEm,
};
const COLUNAS_BLOQUEIO = {
  id: bloqueio.id,
  data: bloqueio.data,
  inicioMinuto: bloqueio.inicioMinuto,
  fimMinuto: bloqueio.fimMinuto,
  motivo: bloqueio.motivo,
  criadoEm: bloqueio.criadoEm,
  atualizadoEm: bloqueio.atualizadoEm,
};

function inserida<T>(linha: T | undefined): T {
  if (!linha) throw new Error('excecao_nao_inserida');
  return linha;
}

/** `atuais` ainda não terminaram (inclui hoje); `passados` já terminaram. */
function filtroDoPeriodo(fim: AnyColumn, periodo: Periodo, hoje: string): SQL | undefined {
  if (periodo === 'todos') return undefined;
  return periodo === 'atuais' ? gte(fim, hoje) : lt(fim, hoje);
}

/** Os atuais começam pelo mais próximo; o histórico, pelo mais recente. */
function sentido(periodo: Periodo): typeof asc {
  return periodo === 'atuais' ? asc : desc;
}

function alterada<T>(linha: T | undefined): T {
  if (!linha) throw new Error('excecao_alterada_ausente');
  return linha;
}

const estaFolga = (barbeariaId: string, profissionalId: string, id: string) =>
  and(eq(folga.tenantId, barbeariaId), eq(folga.profissionalId, profissionalId), eq(folga.id, id));

const estaAusencia = (barbeariaId: string, profissionalId: string, id: string) =>
  and(
    eq(ausencia.tenantId, barbeariaId),
    eq(ausencia.profissionalId, profissionalId),
    eq(ausencia.id, id),
  );

const estaBloqueio = (barbeariaId: string, profissionalId: string, id: string) =>
  and(
    eq(bloqueio.tenantId, barbeariaId),
    eq(bloqueio.profissionalId, profissionalId),
    eq(bloqueio.id, id),
  );

/** A violação da unicidade de data vira o erro de domínio. */
async function semDataRepetida<T>(gravar: () => Promise<T>): Promise<T> {
  try {
    return await gravar();
  } catch (erro) {
    if (violaRestricaoUnica(erro, 'folga_data_unique')) throw new FolgaRepetidaError();
    throw erro;
  }
}

/** Filtros explícitos além da RLS (ADR 0004). */
export class RepositorioFolgasPostgres extends RepositorioFolgas {
  inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    dados: DadosFolga,
    agora: Date,
  ): Promise<Registro<DadosFolga>> {
    return semDataRepetida(async () => {
      const [linha] = await tx
        .insert(folga)
        .values({
          ...dados,
          tenantId: barbeariaId,
          profissionalId,
          criadoEm: agora,
          atualizadoEm: agora,
        })
        .returning(COLUNAS_FOLGA);
      return inserida(linha);
    });
  }

  async listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    { pagina, tamanho, periodo }: ConsultaExcecoes,
    hoje: string,
  ): Promise<{ itens: Registro<DadosFolga>[]; total: number }> {
    const recorte = and(
      eq(folga.tenantId, barbeariaId),
      eq(folga.profissionalId, profissionalId),
      filtroDoPeriodo(folga.data, periodo, hoje),
    );
    const [contagem] = await tx.select({ total: count() }).from(folga).where(recorte);
    const itens = await tx
      .select(COLUNAS_FOLGA)
      .from(folga)
      .where(recorte)
      .orderBy(sentido(periodo)(folga.data), asc(folga.id))
      .limit(tamanho)
      .offset((pagina - 1) * tamanho);
    return { itens, total: contagem?.total ?? 0 };
  }

  async buscar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<Registro<DadosFolga> | undefined> {
    const [linha] = await tx
      .select(COLUNAS_FOLGA)
      .from(folga)
      .where(estaFolga(barbeariaId, profissionalId, id));
    return linha;
  }

  atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
    dados: DadosFolga,
    agora: Date,
  ): Promise<Registro<DadosFolga>> {
    return semDataRepetida(async () => {
      const [linha] = await tx
        .update(folga)
        .set({ ...dados, atualizadoEm: agora })
        .where(estaFolga(barbeariaId, profissionalId, id))
        .returning(COLUNAS_FOLGA);
      return alterada(linha);
    });
  }

  async remover(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<void> {
    await tx.delete(folga).where(estaFolga(barbeariaId, profissionalId, id));
  }
}

export class RepositorioAusenciasPostgres extends RepositorioAusencias {
  async inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    dados: DadosAusencia,
    agora: Date,
  ): Promise<Registro<DadosAusencia>> {
    const [linha] = await tx
      .insert(ausencia)
      .values({
        ...dados,
        tenantId: barbeariaId,
        profissionalId,
        criadoEm: agora,
        atualizadoEm: agora,
      })
      .returning(COLUNAS_AUSENCIA);
    return inserida(linha);
  }

  async listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    { pagina, tamanho, periodo }: ConsultaExcecoes,
    hoje: string,
  ): Promise<{ itens: Registro<DadosAusencia>[]; total: number }> {
    const recorte = and(
      eq(ausencia.tenantId, barbeariaId),
      eq(ausencia.profissionalId, profissionalId),
      filtroDoPeriodo(ausencia.dataFim, periodo, hoje),
    );
    const [contagem] = await tx.select({ total: count() }).from(ausencia).where(recorte);
    const itens = await tx
      .select(COLUNAS_AUSENCIA)
      .from(ausencia)
      .where(recorte)
      .orderBy(sentido(periodo)(ausencia.dataFim), asc(ausencia.id))
      .limit(tamanho)
      .offset((pagina - 1) * tamanho);
    return { itens, total: contagem?.total ?? 0 };
  }

  async buscar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<Registro<DadosAusencia> | undefined> {
    const [linha] = await tx
      .select(COLUNAS_AUSENCIA)
      .from(ausencia)
      .where(estaAusencia(barbeariaId, profissionalId, id));
    return linha;
  }

  async atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
    dados: DadosAusencia,
    agora: Date,
  ): Promise<Registro<DadosAusencia>> {
    const [linha] = await tx
      .update(ausencia)
      .set({ ...dados, atualizadoEm: agora })
      .where(estaAusencia(barbeariaId, profissionalId, id))
      .returning(COLUNAS_AUSENCIA);
    return alterada(linha);
  }

  async remover(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<void> {
    await tx.delete(ausencia).where(estaAusencia(barbeariaId, profissionalId, id));
  }
}

export class RepositorioBloqueiosPostgres extends RepositorioBloqueios {
  async inserir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    dados: DadosBloqueio,
    agora: Date,
  ): Promise<Registro<DadosBloqueio>> {
    const [linha] = await tx
      .insert(bloqueio)
      .values({
        ...dados,
        tenantId: barbeariaId,
        profissionalId,
        criadoEm: agora,
        atualizadoEm: agora,
      })
      .returning(COLUNAS_BLOQUEIO);
    return inserida(linha);
  }

  async listar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    { pagina, tamanho, periodo }: ConsultaExcecoes,
    hoje: string,
  ): Promise<{ itens: Registro<DadosBloqueio>[]; total: number }> {
    const recorte = and(
      eq(bloqueio.tenantId, barbeariaId),
      eq(bloqueio.profissionalId, profissionalId),
      filtroDoPeriodo(bloqueio.data, periodo, hoje),
    );
    const [contagem] = await tx.select({ total: count() }).from(bloqueio).where(recorte);
    const itens = await tx
      .select(COLUNAS_BLOQUEIO)
      .from(bloqueio)
      .where(recorte)
      .orderBy(
        sentido(periodo)(bloqueio.data),
        sentido(periodo)(bloqueio.inicioMinuto),
        asc(bloqueio.id),
      )
      .limit(tamanho)
      .offset((pagina - 1) * tamanho);
    return { itens, total: contagem?.total ?? 0 };
  }

  async buscar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<Registro<DadosBloqueio> | undefined> {
    const [linha] = await tx
      .select(COLUNAS_BLOQUEIO)
      .from(bloqueio)
      .where(estaBloqueio(barbeariaId, profissionalId, id));
    return linha;
  }

  async atualizar(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
    dados: DadosBloqueio,
    agora: Date,
  ): Promise<Registro<DadosBloqueio>> {
    const [linha] = await tx
      .update(bloqueio)
      .set({ ...dados, atualizadoEm: agora })
      .where(estaBloqueio(barbeariaId, profissionalId, id))
      .returning(COLUNAS_BLOQUEIO);
    return alterada(linha);
  }

  async remover(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    id: string,
  ): Promise<void> {
    await tx.delete(bloqueio).where(estaBloqueio(barbeariaId, profissionalId, id));
  }
}
