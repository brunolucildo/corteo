import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { Agendamento, AgendamentoDaLista, MudancaDeStatus } from './portas.js';

interface Pessoas {
  cliente: { id?: string; nome: string };
  profissional: { id: string; nome: string };
}

export type AgendamentoResumido = Omit<AgendamentoDaLista, 'clienteId' | 'profissionalId'> &
  Pessoas;

type MudancaVisivel = Pick<MudancaDeStatus, 'statusAnterior' | 'statusNovo' | 'ocorridoEm'> &
  Partial<Pick<MudancaDeStatus, 'atorContaId' | 'atorPapel'>>;

export type AgendamentoDetalhado = AgendamentoResumido & {
  observacoes: string | null;
  motivoCancelamento?: string | null;
  historico: MudancaVisivel[];
};

/** O que cada papel enxerga: id do cliente, motivo e ator são só do administrador. */
export class VisaoDeAgendamentos {
  constructor(
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
  ) {}

  /** A lista não traz observações, motivo nem histórico. */
  async resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    papel: Papel,
    agendamentos: AgendamentoDaLista[],
  ): Promise<AgendamentoResumido[]> {
    const distintos = (ids: string[]): string[] => [...new Set(ids)];
    const clientes = await this.clientes.resumir(
      tx,
      barbeariaId,
      distintos(agendamentos.map((a) => a.clienteId)),
    );
    const profissionais = await this.profissionais.resumir(
      tx,
      barbeariaId,
      distintos(agendamentos.map((a) => a.profissionalId)),
    );
    const clientePorId = new Map(clientes.map((c) => [c.id, c.nome]));
    const profissionalPorId = new Map(profissionais.map((p) => [p.id, p.nome]));
    // Campo a campo: o que não está aqui não sai na resposta.
    return agendamentos.map((a) => {
      const cliente = clientePorId.get(a.clienteId);
      const profissional = profissionalPorId.get(a.profissionalId);
      if (cliente === undefined || profissional === undefined) {
        throw new Error('agendamento_sem_cliente_ou_profissional');
      }
      return {
        id: a.id,
        inicio: a.inicio,
        fim: a.fim,
        status: a.status,
        origem: a.origem,
        criadoEm: a.criadoEm,
        atualizadoEm: a.atualizadoEm,
        itens: a.itens,
        cliente: papel === 'administrador' ? { id: a.clienteId, nome: cliente } : { nome: cliente },
        profissional: { id: a.profissionalId, nome: profissional },
      };
    });
  }

  async detalhar(
    tx: TransacaoBanco,
    barbeariaId: string,
    papel: Papel,
    agendamento: Agendamento,
  ): Promise<AgendamentoDetalhado> {
    const [resumo] = await this.resumir(tx, barbeariaId, papel, [agendamento]);
    const administrador = papel === 'administrador';
    return {
      ...resumo!,
      observacoes: agendamento.observacoes,
      ...(administrador ? { motivoCancelamento: agendamento.motivoCancelamento } : {}),
      historico: agendamento.historico.map(({ atorContaId, atorPapel, ...mudanca }) =>
        administrador ? { ...mudanca, atorContaId, atorPapel } : mudanca,
      ),
    };
  }
}
