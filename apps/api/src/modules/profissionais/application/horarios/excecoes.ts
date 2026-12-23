import type { PublicadorEventos } from '../../../../shared/eventos.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../../shared/executor-transacional.js';
import type { ConsultarFusoDaBarbearia } from '../../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { dataLocal, minutoLocal, primeiroInstante } from '../../../../shared/fuso.js';
import type { Paginacao } from '../../../../shared/paginacao.js';
import type { Relogio } from '../../../../shared/relogio.js';
import { ehUuid } from '../../../../shared/uuid.js';
import {
  validarAusencia,
  validarBloqueio,
  validarFolga,
  type DadosAusencia,
  type DadosBloqueio,
  type DadosFolga,
  type EntradaExcecao,
  type TipoAusencia,
} from '../../domain/horarios/excecoes.js';
import { MINUTOS_DO_DIA, textoDoMinuto } from '../../domain/horarios/horario.js';
import { ProfissionalNaoEncontradoError } from '../erros.js';
import type { AgendamentosAfetados } from './afetados.js';
import { avisarDisponibilidade, type PeriodoAfetado } from './avisos.js';
import type { RepositorioProfissional } from '../portas.js';
import type {
  ConsultaExcecoes,
  Registro,
  RepositorioAusencias,
  RepositorioBloqueios,
  RepositorioExcecao,
  RepositorioFolgas,
} from './portas-excecoes.js';

export { PERIODOS, type Periodo, type ConsultaExcecoes } from './portas-excecoes.js';

export interface Identificada {
  id: string;
  criadoEm: Date;
  atualizadoEm: Date;
}
export type FolgaVista = Identificada & { data: string };
export type AusenciaVista = Identificada & {
  tipo: TipoAusencia;
  dataInicio: string;
  dataFim: string;
  motivo: string | null;
};
export type BloqueioVisto = Identificada & {
  data: string;
  inicio: string;
  fim: string;
  motivo: string | null;
};

/** Só identificador e início, para o aviso (spec 0014, R15). */
export interface AgendamentoNoAviso {
  id: string;
  inicio: Date;
  /** Data e hora locais da barbearia. */
  data: string;
  hora: string;
}

export type Criada<V> = V & { agendamentosAfetados: AgendamentoNoAviso[] };

/** Datas e minutos locais que a exceção cobre: `[dataInicio minutoInicio, dataFim minutoFim)`. */
export interface Cobertura {
  dataInicio: string;
  minutoInicio: number;
  dataFim: string;
  minutoFim: number;
}

const DIA_INTEIRO = (dataInicio: string, dataFim: string): Cobertura => ({
  dataInicio,
  minutoInicio: 0,
  dataFim,
  minutoFim: MINUTOS_DO_DIA,
});

export interface Alvo {
  barbeariaId: string;
  profissionalId: string;
}

/**
 * Exceções à jornada (folga, ausência, bloqueio), só para o administrador, inclusive de profissional
 * inativo. O motivo nunca vai para log nem auditoria.
 */
export abstract class ExcecoesDoProfissional<D, V extends Identificada> {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly repositorio: RepositorioExcecao<D>,
    private readonly relogio: Relogio,
    private readonly fusoDaBarbearia: ConsultarFusoDaBarbearia,
    private readonly validar: (entrada: EntradaExcecao, atual?: D) => D,
    private readonly ver: (registro: Registro<D>) => V,
    private readonly publicador: PublicadorEventos,
    private readonly cobertura: (dados: D) => Cobertura,
    private readonly agendamentos: AgendamentosAfetados,
  ) {}

  /** Só avisa: a exceção é criada mesmo sobre agendamentos, que ficam como estão (R15). */
  async criar(alvo: Alvo, entrada: EntradaExcecao): Promise<Criada<V>> {
    const dados = this.validar(entrada);
    return this.escrever(alvo, async (tx, id) => {
      const gravado = await this.repositorio.inserir(
        tx,
        alvo.barbeariaId,
        id,
        dados,
        this.relogio.agora(),
      );
      const agendamentosAfetados = await this.cobertos(tx, alvo.barbeariaId, id, dados);
      return {
        resultado: { ...this.ver(gravado), agendamentosAfetados },
        afetados: [this.periodo(dados)],
      };
    });
  }

  private async cobertos(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    dados: D,
  ): Promise<AgendamentoNoAviso[]> {
    const { dataInicio, minutoInicio, dataFim, minutoFim } = this.cobertura(dados);
    const fuso = await this.fusoDaBarbearia.executar(tx, barbeariaId);
    const de = primeiroInstante(dataInicio, minutoInicio, fuso);
    const ate = primeiroInstante(dataFim, minutoFim, fuso);
    // Trecho inteiro dentro de um salto de horário de verão não cobre nada.
    if (de >= ate) return [];
    const achados = await this.agendamentos.noPeriodo(tx, barbeariaId, profissionalId, de, ate);
    return achados.map(({ id, inicio }) => {
      const data = dataLocal(inicio, fuso);
      return { id, inicio, data, hora: textoDoMinuto(minutoLocal(data, inicio, fuso)) };
    });
  }

  private periodo(dados: D): NonNullable<PeriodoAfetado> {
    const { dataInicio, dataFim } = this.cobertura(dados);
    return { dataInicio, dataFim };
  }

  async listar(
    alvo: Alvo,
    consulta: ConsultaExcecoes,
  ): Promise<{ itens: V[]; total: number } & Paginacao> {
    const id = this.idDe(alvo);
    const { barbeariaId } = alvo;
    const { pagina, tamanho } = consulta;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      if (!(await this.profissionais.buscarPorId(tx, barbeariaId, id))) {
        throw new ProfissionalNaoEncontradoError();
      }
      const fuso = await this.fusoDaBarbearia.executar(tx, barbeariaId);
      const hoje = dataLocal(this.relogio.agora(), fuso);
      const { itens, total } = await this.repositorio.listar(tx, barbeariaId, id, consulta, hoje);
      return { pagina, tamanho, itens: itens.map((item) => this.ver(item)), total };
    });
  }

  /** Altera só o enviado; sem mudança, não grava. */
  async alterar(alvo: Alvo, regraId: string, entrada: EntradaExcecao): Promise<V> {
    return this.escrever(alvo, async (tx, id) => {
      const atual = await this.exigir(tx, alvo.barbeariaId, id, regraId);
      const dados = this.validar(entrada, atual);
      const mudou = (Object.keys(dados as object) as (keyof D)[]).some(
        (campo) => dados[campo] !== atual[campo],
      );
      if (!mudou) return { resultado: this.ver(atual), afetados: [] };
      const gravado = await this.repositorio.atualizar(
        tx,
        alvo.barbeariaId,
        id,
        atual.id,
        dados,
        this.relogio.agora(),
      );
      return { resultado: this.ver(gravado), afetados: this.afetadosPor(atual, dados) };
    });
  }

  async remover(alvo: Alvo, regraId: string): Promise<void> {
    await this.escrever(alvo, async (tx, id) => {
      const atual = await this.exigir(tx, alvo.barbeariaId, id, regraId);
      await this.repositorio.remover(tx, alvo.barbeariaId, id, atual.id);
      return { resultado: undefined, afetados: [this.periodo(atual)] };
    });
  }

  /** A data antiga e a nova. Mudar só o motivo ou o tipo não mexe na agenda. */
  private afetadosPor(antes: D, depois: D): NonNullable<PeriodoAfetado>[] {
    const naAgenda = (Object.keys(depois as object) as (keyof D)[]).filter(
      (campo) => campo !== 'motivo' && campo !== 'tipo',
    );
    if (naAgenda.every((campo) => depois[campo] === antes[campo])) return [];
    const antigo = this.periodo(antes);
    const novo = this.periodo(depois);
    const mesmo = antigo.dataInicio === novo.dataInicio && antigo.dataFim === novo.dataFim;
    return mesmo ? [novo] : [antigo, novo];
  }

  /** Inexistente, alheia ou de outro profissional: o mesmo erro. */
  private async exigir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    regraId: string,
  ): Promise<Registro<D>> {
    const achado = ehUuid(regraId)
      ? await this.repositorio.buscar(tx, barbeariaId, profissionalId, regraId.toLowerCase())
      : undefined;
    if (!achado) throw new ProfissionalNaoEncontradoError();
    return achado;
  }

  private idDe({ profissionalId }: Alvo): string {
    if (!ehUuid(profissionalId)) throw new ProfissionalNaoEncontradoError();
    return profissionalId.toLowerCase();
  }

  /**
   * Toda escrita trava o profissional antes, na mesma transação. O aviso sai só depois do commit.
   */
  private async escrever<T>(
    alvo: Alvo,
    trabalho: (
      tx: TransacaoBanco,
      profissionalId: string,
    ) => Promise<{ resultado: T; afetados: PeriodoAfetado[] }>,
  ): Promise<T> {
    const id = this.idDe(alvo);
    const { resultado, afetados } = await this.executor.comBarbearia(
      alvo.barbeariaId,
      async (tx) => {
        if (!(await this.profissionais.travar(tx, alvo.barbeariaId, id))) {
          throw new ProfissionalNaoEncontradoError();
        }
        return trabalho(tx, id);
      },
    );
    await avisarDisponibilidade(this.publicador, alvo.barbeariaId, id, afetados);
    return resultado;
  }
}

const identificacao = ({ id, criadoEm, atualizadoEm }: Identificada): Identificada => ({
  id,
  criadoEm,
  atualizadoEm,
});

export class GerirFolgas extends ExcecoesDoProfissional<DadosFolga, FolgaVista> {
  constructor(
    executor: ExecutorTransacional,
    profissionais: RepositorioProfissional,
    folgas: RepositorioFolgas,
    relogio: Relogio,
    fuso: ConsultarFusoDaBarbearia,
    publicador: PublicadorEventos,
    agendamentos: AgendamentosAfetados,
  ) {
    super(
      executor,
      profissionais,
      folgas,
      relogio,
      fuso,
      validarFolga,
      (r) => ({
        ...identificacao(r),
        data: r.data,
      }),
      publicador,
      (d) => DIA_INTEIRO(d.data, d.data),
      agendamentos,
    );
  }
}

export class GerirAusencias extends ExcecoesDoProfissional<DadosAusencia, AusenciaVista> {
  constructor(
    executor: ExecutorTransacional,
    profissionais: RepositorioProfissional,
    ausencias: RepositorioAusencias,
    relogio: Relogio,
    fuso: ConsultarFusoDaBarbearia,
    publicador: PublicadorEventos,
    agendamentos: AgendamentosAfetados,
  ) {
    super(
      executor,
      profissionais,
      ausencias,
      relogio,
      fuso,
      validarAusencia,
      (r) => ({
        ...identificacao(r),
        tipo: r.tipo,
        dataInicio: r.dataInicio,
        dataFim: r.dataFim,
        motivo: r.motivo,
      }),
      publicador,
      (d) => DIA_INTEIRO(d.dataInicio, d.dataFim),
      agendamentos,
    );
  }
}

export class GerirBloqueios extends ExcecoesDoProfissional<DadosBloqueio, BloqueioVisto> {
  constructor(
    executor: ExecutorTransacional,
    profissionais: RepositorioProfissional,
    bloqueios: RepositorioBloqueios,
    relogio: Relogio,
    fuso: ConsultarFusoDaBarbearia,
    publicador: PublicadorEventos,
    agendamentos: AgendamentosAfetados,
  ) {
    super(
      executor,
      profissionais,
      bloqueios,
      relogio,
      fuso,
      validarBloqueio,
      (r) => ({
        ...identificacao(r),
        data: r.data,
        inicio: textoDoMinuto(r.inicioMinuto),
        fim: textoDoMinuto(r.fimMinuto),
        motivo: r.motivo,
      }),
      publicador,
      (d) => ({
        dataInicio: d.data,
        minutoInicio: d.inicioMinuto,
        dataFim: d.data,
        minutoFim: d.fimMinuto,
      }),
      agendamentos,
    );
  }
}
