import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { primeiroInstante } from '../../../shared/fuso.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { StatusAgendamento } from '../domain/agendamento.js';
import { AgendamentoNaoEncontradoError } from '../domain/erros.js';
import { escopoDoPapel } from './escopo.js';
import type { RepositorioAgendamento } from './portas.js';
import type { AgendamentoDetalhado, AgendamentoResumido, VisaoDeAgendamentos } from './visao.js';

export type ConsultaDeAgendamentos = Paginacao & {
  direcao: 'asc' | 'desc';
  /** `AAAA-MM-DD`, dias inclusivos no fuso da barbearia, pelo início. */
  de?: string;
  ate?: string;
  profissionalId?: string;
  clienteId?: string;
  servicoId?: string;
  status?: StatusAgendamento[];
};

/** Um agendamento fora do alcance do papel é indistinguível de um inexistente (404). */
export class ConsultarAgendamento {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
    private readonly visao: VisaoDeAgendamentos,
  ) {}

  async executar(
    barbeariaId: string,
    contaId: string,
    papel: Papel,
    id: string,
  ): Promise<AgendamentoDetalhado> {
    if (!ehUuid(id)) throw new AgendamentoNaoEncontradoError();
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const escopo = await escopoDoPapel(
        tx,
        this.profissionais,
        this.clientes,
        barbeariaId,
        contaId,
        papel,
      );
      const achado = await this.agendamentos.buscar(tx, barbeariaId, id.toLowerCase());
      if (
        !escopo ||
        !achado ||
        (escopo.profissionalId ?? achado.profissionalId) !== achado.profissionalId ||
        (escopo.clienteId ?? achado.clienteId) !== achado.clienteId
      ) {
        throw new AgendamentoNaoEncontradoError();
      }
      return this.visao.detalhar(tx, barbeariaId, papel, achado);
    });
  }
}

function diaSeguinte(data: string): string {
  const instante = new Date(`${data}T00:00:00Z`);
  instante.setUTCDate(instante.getUTCDate() + 1);
  return instante.toISOString().slice(0, 10);
}

export class ListarAgendamentos {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
    private readonly visao: VisaoDeAgendamentos,
    private readonly fusoDaBarbearia: ConsultarFusoDaBarbearia,
  ) {}

  async executar(
    barbeariaId: string,
    contaId: string,
    papel: Papel,
    { de, ate, ...consulta }: ConsultaDeAgendamentos,
  ): Promise<Paginacao & { itens: AgendamentoResumido[]; total: number }> {
    const { pagina, tamanho } = consulta;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const escopo = await escopoDoPapel(
        tx,
        this.profissionais,
        this.clientes,
        barbeariaId,
        contaId,
        papel,
      );
      if (!escopo) return { itens: [], pagina, tamanho, total: 0 };
      const fuso = await this.fusoDaBarbearia.executar(tx, barbeariaId);
      const { itens, total } = await this.agendamentos.listar(tx, barbeariaId, {
        ...consulta,
        ...(de === undefined ? {} : { inicioDe: primeiroInstante(de, 0, fuso) }),
        ...(ate === undefined
          ? {}
          : { inicioAntesDe: primeiroInstante(diaSeguinte(ate), 0, fuso) }),
        escopo,
      });
      return {
        itens: await this.visao.resumir(tx, barbeariaId, papel, itens),
        pagina,
        tamanho,
        total,
      };
    });
  }
}
