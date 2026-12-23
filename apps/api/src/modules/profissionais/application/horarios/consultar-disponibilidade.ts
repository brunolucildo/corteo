import type { ConsultarFusoDaBarbearia } from '../../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { Papel } from '../../../../shared/autenticacao/papel.js';
import type { ExecutorTransacional } from '../../../../shared/executor-transacional.js';
import { dataLocal } from '../../../../shared/fuso.js';
import type { Relogio } from '../../../../shared/relogio.js';
import { ehUuid } from '../../../../shared/uuid.js';
import { calcularDisponibilidadeConfigurada } from '../../domain/horarios/disponibilidade.js';
import { somarDias } from '../../domain/horarios/horario.js';
import { lerPedidoDeDias } from '../../domain/horarios/pedido-de-dias.js';
import { ProfissionalNaoEncontradoError } from '../erros.js';
import type { RepositorioProfissional } from '../portas.js';
import type { ExcecoesNoPeriodo } from './portas-excecoes.js';
import type { RepositorioJornada } from './portas.js';

export { DIAS_MAXIMOS } from '../../domain/horarios/pedido-de-dias.js';

export interface PedidoDisponibilidade {
  barbeariaId: string;
  papel: Papel;
  profissionalId: string;
  data: unknown;
  dias: unknown;
}

export interface Disponibilidade {
  fuso: string;
  dias: {
    data: string;
    janelas: { inicio: string; fim: string; inicioEm: Date; fimEm: Date }[];
  }[];
}

export class ConsultarDisponibilidade {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly jornadas: RepositorioJornada,
    private readonly excecoes: ExcecoesNoPeriodo,
    private readonly fusoDaBarbearia: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  /** Só o administrador consulta profissional inativo. Sem `data`, começa hoje no fuso. */
  async executar(pedido: PedidoDisponibilidade): Promise<Disponibilidade> {
    const { barbeariaId, papel } = pedido;
    if (!ehUuid(pedido.profissionalId)) throw new ProfissionalNaoEncontradoError();
    const id = pedido.profissionalId.toLowerCase();
    const { data, dias } = lerPedidoDeDias(pedido.data, pedido.dias);
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const achado = await this.profissionais.buscarPorId(tx, barbeariaId, id);
      if (!achado || (!achado.ativo && papel !== 'administrador')) {
        throw new ProfissionalNaoEncontradoError();
      }
      const fuso = await this.fusoDaBarbearia.executar(tx, barbeariaId);
      const de = data ?? dataLocal(this.relogio.agora(), fuso);
      const datas = Array.from({ length: dias }, (_, i) => somarDias(de, i));
      const jornada = await this.jornadas.ler(tx, barbeariaId, id);
      const excecoes = await this.excecoes.ler(tx, barbeariaId, id, de, somarDias(de, dias - 1));
      const regras = { ...jornada, ...excecoes };
      return {
        fuso,
        dias: datas.map((dia) => ({
          data: dia,
          janelas: calcularDisponibilidadeConfigurada(regras, dia, fuso),
        })),
      };
    });
  }
}
