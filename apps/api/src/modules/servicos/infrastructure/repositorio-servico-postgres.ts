import { and, asc, count, eq } from 'drizzle-orm';
import { violaRestricaoUnica } from '../../../infrastructure/erro-postgres.js';
import { categoriaServico } from '../../../infrastructure/esquema/categoria-servico.js';
import { servico } from '../../../infrastructure/esquema/servico.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import {
  AlteracaoServico,
  RepositorioServico,
  type ConsultaServicos,
  type Pagina,
  type ResultadoAlteracaoServico,
  type ResultadoCriacaoServico,
} from '../domain/repositorios.js';
import {
  emDirecao,
  filtroDeBusca,
  filtroDeEstado,
  porNome,
} from '../../../infrastructure/listagem-sql.js';
import {
  categoriaAExigir,
  diferencasServico,
  type AlteracaoDeServico,
  type DadosServico,
  type Servico,
} from '../domain/servico.js';

function selecionar(tx: TransacaoBanco) {
  return tx
    .select({
      id: servico.id,
      nome: servico.nome,
      descricao: servico.descricao,
      categoria: { id: categoriaServico.id, nome: categoriaServico.nome },
      precoCentavos: servico.precoCentavos,
      duracaoMinutos: servico.duracaoMinutos,
      tempoAdicionalMinutos: servico.tempoAdicionalMinutos,
      intervaloInicioMinutos: servico.intervaloInicioMinutos,
      ativo: servico.ativo,
      criadoEm: servico.criadoEm,
      atualizadoEm: servico.atualizadoEm,
    })
    .from(servico)
    .innerJoin(
      categoriaServico,
      and(
        eq(categoriaServico.tenantId, servico.tenantId),
        eq(categoriaServico.id, servico.categoriaId),
      ),
    );
}

/** `FOR SHARE`: a categoria não pode ser desativada até o fim da transação. */
async function travarCategoriaAtiva(tx: TransacaoBanco, barbeariaId: string, categoriaId: string) {
  const [categoria] = await tx
    .select({ id: categoriaServico.id, nome: categoriaServico.nome })
    .from(categoriaServico)
    .where(
      and(
        eq(categoriaServico.tenantId, barbeariaId),
        eq(categoriaServico.id, categoriaId),
        eq(categoriaServico.ativa, true),
      ),
    )
    .for('share');
  return categoria;
}

export class RepositorioServicoPostgres extends RepositorioServico {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  async criar(
    barbeariaId: string,
    dados: DadosServico,
    agora: Date,
  ): Promise<ResultadoCriacaoServico> {
    try {
      return await this.executor.comBarbearia(
        barbeariaId,
        async (tx): Promise<ResultadoCriacaoServico> => {
          const categoria = await travarCategoriaAtiva(tx, barbeariaId, dados.categoriaId);
          if (!categoria) return { tipo: 'categoria_invalida' };
          const [criado] = await tx
            .insert(servico)
            .values({
              ...dados,
              tenantId: barbeariaId,
              ativo: true,
              criadoEm: agora,
              atualizadoEm: agora,
            })
            .returning({ id: servico.id });
          if (!criado) throw new Error('servico_nao_inserido');
          return {
            tipo: 'criado',
            servico: {
              id: criado.id,
              nome: dados.nome,
              descricao: dados.descricao,
              precoCentavos: dados.precoCentavos,
              duracaoMinutos: dados.duracaoMinutos,
              tempoAdicionalMinutos: dados.tempoAdicionalMinutos,
              intervaloInicioMinutos: dados.intervaloInicioMinutos,
              categoria,
              ativo: true,
              criadoEm: agora,
              atualizadoEm: agora,
            },
          };
        },
      );
    } catch (erro) {
      // Traduzido fora da transação: depois do 23505 ela já está abortada.
      if (violaRestricaoUnica(erro, 'servico_nome_ativo_unique')) return { tipo: 'nome_duplicado' };
      throw erro;
    }
  }

  buscarPorId(barbeariaId: string, id: string): Promise<Servico | undefined> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Filtro explícito além da RLS (ADR 0004).
      const [linha] = await selecionar(tx).where(
        and(eq(servico.tenantId, barbeariaId), eq(servico.id, id)),
      );
      return linha;
    });
  }

  listarAtivos(
    barbeariaId: string,
    { pagina, tamanho, busca, estado = 'ativos', ordenacao, categoriaId }: ConsultaServicos,
  ): Promise<Pagina<Servico>> {
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const recorte = and(
        eq(servico.tenantId, barbeariaId),
        filtroDeEstado(servico.ativo, estado),
        filtroDeBusca(servico.nome, busca),
        categoriaId === undefined ? undefined : eq(servico.categoriaId, categoriaId),
      );
      const [contagem] = await tx.select({ total: count() }).from(servico).where(recorte);
      const ordens = {
        nome: porNome(servico.nome),
        precoCentavos: servico.precoCentavos,
        duracaoMinutos: servico.duracaoMinutos,
        atualizadoEm: servico.atualizadoEm,
      };
      const itens = await selecionar(tx)
        .where(recorte)
        .orderBy(emDirecao(ordens[ordenacao?.campo ?? 'nome'], ordenacao?.direcao), asc(servico.id))
        .limit(tamanho)
        .offset((pagina - 1) * tamanho);
      return { itens, total: contagem?.total ?? 0 };
    });
  }
}

export class AlteracaoServicoPostgres extends AlteracaoServico {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  async alterar(
    barbeariaId: string,
    id: string,
    alteracao: AlteracaoDeServico,
    agora: Date,
  ): Promise<ResultadoAlteracaoServico> {
    try {
      return await this.executor.comBarbearia(
        barbeariaId,
        async (tx): Promise<ResultadoAlteracaoServico> => {
          const este = and(eq(servico.tenantId, barbeariaId), eq(servico.id, id));
          // Ordem das travas: serviço, depois categoria.
          const [atual] = await tx
            .select({
              categoriaId: servico.categoriaId,
              nome: servico.nome,
              descricao: servico.descricao,
              precoCentavos: servico.precoCentavos,
              duracaoMinutos: servico.duracaoMinutos,
              tempoAdicionalMinutos: servico.tempoAdicionalMinutos,
              intervaloInicioMinutos: servico.intervaloInicioMinutos,
              ativo: servico.ativo,
            })
            .from(servico)
            .where(este)
            .for('no key update');
          if (!atual) return { tipo: 'nao_encontrado' };
          const mudancas = diferencasServico(atual, alteracao);
          const exigida = categoriaAExigir(atual, mudancas);
          if (exigida && !(await travarCategoriaAtiva(tx, barbeariaId, exigida.categoriaId))) {
            return {
              tipo: exigida.motivo === 'troca' ? 'categoria_invalida' : 'categoria_inativa',
            };
          }
          if (Object.keys(mudancas).length > 0) {
            await tx
              .update(servico)
              .set({ ...mudancas, atualizadoEm: agora })
              .where(este);
          }
          const [alterado] = await selecionar(tx).where(este);
          if (!alterado) throw new Error('servico_alterado_ausente');
          return { tipo: 'alterado', servico: alterado };
        },
      );
    } catch (erro) {
      if (violaRestricaoUnica(erro, 'servico_nome_ativo_unique')) return { tipo: 'nome_duplicado' };
      throw erro;
    }
  }
}
