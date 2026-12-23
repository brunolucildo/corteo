import { and, asc, count, eq } from 'drizzle-orm';
import { violaRestricaoUnica } from '../../../infrastructure/erro-postgres.js';
import { categoriaServico } from '../../../infrastructure/esquema/categoria-servico.js';
import { servico } from '../../../infrastructure/esquema/servico.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import {
  diferencasCategoria,
  podeDesativarCategoria,
  type AlteracaoDeCategoria,
  type Categoria,
  type DadosCategoria,
} from '../domain/categoria.js';
import {
  AlteracaoCategoria,
  RepositorioCategoria,
  type ConsultaCategorias,
  type Pagina,
  type ResultadoAlteracaoCategoria,
  type ResultadoCriacaoCategoria,
} from '../domain/repositorios.js';
import {
  emDirecao,
  filtroDeBusca,
  filtroDeEstado,
  porNome,
} from '../../../infrastructure/listagem-sql.js';

const COLUNAS = {
  id: categoriaServico.id,
  nome: categoriaServico.nome,
  ativa: categoriaServico.ativa,
  criadoEm: categoriaServico.criadoEm,
  atualizadoEm: categoriaServico.atualizadoEm,
};

export class RepositorioCategoriaPostgres extends RepositorioCategoria {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  async criar(
    barbeariaId: string,
    dados: DadosCategoria,
    agora: Date,
  ): Promise<ResultadoCriacaoCategoria> {
    try {
      return await this.executor.comBarbearia(
        barbeariaId,
        async (tx): Promise<ResultadoCriacaoCategoria> => {
          const [categoria] = await tx
            .insert(categoriaServico)
            .values({
              tenantId: barbeariaId,
              nome: dados.nome,
              ativa: true,
              criadoEm: agora,
              atualizadoEm: agora,
            })
            .returning(COLUNAS);
          if (!categoria) throw new Error('categoria_nao_inserida');
          return { tipo: 'criada', categoria };
        },
      );
    } catch (erro) {
      // Traduzido fora da transação: depois do 23505 ela já está abortada.
      if (violaRestricaoUnica(erro, 'categoria_servico_nome_ativa_unique')) {
        return { tipo: 'nome_duplicado' };
      }
      throw erro;
    }
  }

  buscarPorId(barbeariaId: string, id: string): Promise<Categoria | undefined> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Filtro explícito além da RLS (ADR 0004).
      const [categoria] = await tx
        .select(COLUNAS)
        .from(categoriaServico)
        .where(and(eq(categoriaServico.tenantId, barbeariaId), eq(categoriaServico.id, id)));
      return categoria;
    });
  }

  listarAtivas(
    barbeariaId: string,
    { pagina, tamanho, busca, estado = 'ativos', ordenacao }: ConsultaCategorias,
  ): Promise<Pagina<Categoria>> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const recorte = and(
        eq(categoriaServico.tenantId, barbeariaId),
        filtroDeEstado(categoriaServico.ativa, estado),
        filtroDeBusca(categoriaServico.nome, busca),
      );
      const [contagem] = await tx.select({ total: count() }).from(categoriaServico).where(recorte);
      const ordens = {
        nome: porNome(categoriaServico.nome),
        atualizadoEm: categoriaServico.atualizadoEm,
      };
      const itens = await tx
        .select(COLUNAS)
        .from(categoriaServico)
        .where(recorte)
        .orderBy(
          emDirecao(ordens[ordenacao?.campo ?? 'nome'], ordenacao?.direcao),
          asc(categoriaServico.id),
        )
        .limit(tamanho)
        .offset((pagina - 1) * tamanho);
      return { itens, total: contagem?.total ?? 0 };
    });
  }
}

export class AlteracaoCategoriaPostgres extends AlteracaoCategoria {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  async alterar(
    barbeariaId: string,
    id: string,
    alteracao: AlteracaoDeCategoria,
    agora: Date,
  ): Promise<ResultadoAlteracaoCategoria> {
    try {
      return await this.executor.comBarbearia(
        barbeariaId,
        async (tx): Promise<ResultadoAlteracaoCategoria> => {
          const esta = and(eq(categoriaServico.tenantId, barbeariaId), eq(categoriaServico.id, id));
          const [atual] = await tx
            .select(COLUNAS)
            .from(categoriaServico)
            .where(esta)
            .for('no key update');
          if (!atual) return { tipo: 'nao_encontrada' };
          const mudancas = diferencasCategoria(atual, alteracao);
          if (Object.keys(mudancas).length === 0) return { tipo: 'alterada', categoria: atual };
          if (mudancas.ativa === false) {
            // Contado DEPOIS da trava: criações e reativações em andamento (FOR SHARE) já terminaram.
            const [contagem] = await tx
              .select({ total: count() })
              .from(servico)
              .where(
                and(
                  eq(servico.tenantId, barbeariaId),
                  eq(servico.categoriaId, id),
                  eq(servico.ativo, true),
                ),
              );
            if (!podeDesativarCategoria(contagem?.total ?? 0)) return { tipo: 'servicos_ativos' };
          }
          await tx
            .update(categoriaServico)
            .set({ ...mudancas, atualizadoEm: agora })
            .where(esta);
          return { tipo: 'alterada', categoria: { ...atual, ...mudancas, atualizadoEm: agora } };
        },
      );
    } catch (erro) {
      if (violaRestricaoUnica(erro, 'categoria_servico_nome_ativa_unique')) {
        return { tipo: 'nome_duplicado' };
      }
      throw erro;
    }
  }
}
