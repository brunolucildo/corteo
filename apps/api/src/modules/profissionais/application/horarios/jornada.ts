import type { PublicadorEventos } from '../../../../shared/eventos.js';
import type { ExecutorTransacional } from '../../../../shared/executor-transacional.js';
import type { Relogio } from '../../../../shared/relogio.js';
import { ehUuid } from '../../../../shared/uuid.js';
import {
  alterarDia,
  lerDiaSemana,
  mesmosTrechos,
  type DiaDeTrabalho,
  type EntradaDoDia,
} from '../../domain/horarios/jornada.js';
import { ProfissionalNaoEncontradoError } from '../erros.js';
import type { RepositorioProfissional } from '../portas.js';
import type { Jornada, RepositorioJornada } from './portas.js';
import { avisarDisponibilidade } from './avisos.js';
import { verDia, type DiaVisto } from './visao.js';

const DIAS_DA_SEMANA = 7;

function doDia(jornada: Jornada, dia: number): DiaDeTrabalho {
  return {
    faixas: jornada.faixas.filter((f) => f.diaSemana === dia),
    intervalos: jornada.intervalos.filter((i) => i.diaSemana === dia),
  };
}

/** Só o administrador chama; vale também para profissional inativo. */
export class ConsultarJornada {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly jornadas: RepositorioJornada,
  ) {}

  async executar(barbeariaId: string, profissionalId: string): Promise<{ dias: DiaVisto[] }> {
    if (!ehUuid(profissionalId)) throw new ProfissionalNaoEncontradoError();
    const id = profissionalId.toLowerCase();
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      if (!(await this.profissionais.buscarPorId(tx, barbeariaId, id))) {
        throw new ProfissionalNaoEncontradoError();
      }
      const jornada = await this.jornadas.ler(tx, barbeariaId, id);
      return {
        dias: Array.from({ length: DIAS_DA_SEMANA }, (_, dia) => verDia(dia, doDia(jornada, dia))),
      };
    });
  }
}

export interface PedidoAlteracaoDoDia {
  barbeariaId: string;
  profissionalId: string;
  diaSemana: string;
  entrada: EntradaDoDia;
}

export class AlterarDiaDaJornada {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly jornadas: RepositorioJornada,
    private readonly relogio: Relogio,
    private readonly publicador: PublicadorEventos,
  ) {}

  /** Trava o profissional, valida o estado resultante e só grava as listas que mudaram. */
  async executar(pedido: PedidoAlteracaoDoDia): Promise<DiaVisto> {
    const { barbeariaId } = pedido;
    if (!ehUuid(pedido.profissionalId)) throw new ProfissionalNaoEncontradoError();
    const id = pedido.profissionalId.toLowerCase();
    const dia = lerDiaSemana(pedido.diaSemana);
    const { visto, mudou } = await this.executor.comBarbearia(barbeariaId, async (tx) => {
      if (!(await this.profissionais.travar(tx, barbeariaId, id))) {
        throw new ProfissionalNaoEncontradoError();
      }
      const atual = doDia(await this.jornadas.ler(tx, barbeariaId, id), dia);
      const novo = alterarDia(atual, pedido.entrada);
      let mudou = false;
      for (const lista of ['faixas', 'intervalos'] as const) {
        if (mesmosTrechos(atual[lista], novo[lista])) continue;
        mudou = true;
        await this.jornadas.substituirDia(
          tx,
          barbeariaId,
          id,
          dia,
          lista,
          novo[lista],
          this.relogio.agora(),
        );
      }
      return { visto: verDia(dia, novo), mudou };
    });
    // Só depois do commit. A jornada é semanal: vale para qualquer data.
    if (mudou) await avisarDisponibilidade(this.publicador, barbeariaId, id, [null]);
    return visto;
  }
}
