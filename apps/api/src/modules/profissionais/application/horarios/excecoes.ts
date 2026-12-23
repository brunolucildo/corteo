import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../../shared/executor-transacional.js';
import type { ConsultarFusoDaBarbearia } from '../../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { dataLocal } from '../../../../shared/fuso.js';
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
import { textoDoMinuto } from '../../domain/horarios/horario.js';
import { ProfissionalNaoEncontradoError } from '../erros.js';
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
  ) {}

  async criar(alvo: Alvo, entrada: EntradaExcecao): Promise<V> {
    const dados = this.validar(entrada);
    return this.escrever(alvo, async (tx, id) =>
      this.ver(
        await this.repositorio.inserir(tx, alvo.barbeariaId, id, dados, this.relogio.agora()),
      ),
    );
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
      if (!mudou) return this.ver(atual);
      return this.ver(
        await this.repositorio.atualizar(
          tx,
          alvo.barbeariaId,
          id,
          atual.id,
          dados,
          this.relogio.agora(),
        ),
      );
    });
  }

  async remover(alvo: Alvo, regraId: string): Promise<void> {
    await this.escrever(alvo, async (tx, id) => {
      const atual = await this.exigir(tx, alvo.barbeariaId, id, regraId);
      await this.repositorio.remover(tx, alvo.barbeariaId, id, atual.id);
    });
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

  /** Toda escrita trava o profissional antes, na mesma transação. */
  private async escrever<T>(
    alvo: Alvo,
    trabalho: (tx: TransacaoBanco, profissionalId: string) => Promise<T>,
  ): Promise<T> {
    const id = this.idDe(alvo);
    return this.executor.comBarbearia(alvo.barbeariaId, async (tx) => {
      if (!(await this.profissionais.travar(tx, alvo.barbeariaId, id))) {
        throw new ProfissionalNaoEncontradoError();
      }
      return trabalho(tx, id);
    });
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
  ) {
    super(executor, profissionais, folgas, relogio, fuso, validarFolga, (r) => ({
      ...identificacao(r),
      data: r.data,
    }));
  }
}

export class GerirAusencias extends ExcecoesDoProfissional<DadosAusencia, AusenciaVista> {
  constructor(
    executor: ExecutorTransacional,
    profissionais: RepositorioProfissional,
    ausencias: RepositorioAusencias,
    relogio: Relogio,
    fuso: ConsultarFusoDaBarbearia,
  ) {
    super(executor, profissionais, ausencias, relogio, fuso, validarAusencia, (r) => ({
      ...identificacao(r),
      tipo: r.tipo,
      dataInicio: r.dataInicio,
      dataFim: r.dataFim,
      motivo: r.motivo,
    }));
  }
}

export class GerirBloqueios extends ExcecoesDoProfissional<DadosBloqueio, BloqueioVisto> {
  constructor(
    executor: ExecutorTransacional,
    profissionais: RepositorioProfissional,
    bloqueios: RepositorioBloqueios,
    relogio: Relogio,
    fuso: ConsultarFusoDaBarbearia,
  ) {
    super(executor, profissionais, bloqueios, relogio, fuso, validarBloqueio, (r) => ({
      ...identificacao(r),
      data: r.data,
      inicio: textoDoMinuto(r.inicioMinuto),
      fim: textoDoMinuto(r.fimMinuto),
      motivo: r.motivo,
    }));
  }
}
