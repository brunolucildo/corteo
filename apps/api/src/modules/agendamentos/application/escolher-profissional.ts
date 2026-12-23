import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { dataLocal, primeiroInstante } from '../../../shared/fuso.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { calcularFim, type OrigemAgendamento } from '../domain/agendamento.js';
import { estaOcupado } from '../domain/disponibilidade/grade.js';
import { dentroDaJanelaDoCliente, MENSAGEM_JANELA } from '../domain/disponibilidade/janela.js';
import { ConflitoDeHorarioError, RegraVioladaError } from '../domain/erros.js';
import type { LeituraDaAgenda } from './agenda.js';
import { INDISPONIVEL, NINGUEM_ATENDE, NINGUEM_EXECUTA, NO_PASSADO, noCampo } from './mensagens.js';
import type { RepositorioAgendamento } from './portas.js';

export interface PedidoSemProfissional {
  clienteId: string;
  servicoIds: string[];
  inicio: Date;
}

/** Recusa de início que vale para qualquer profissional: passado e janela do cliente. */
export function conferirInicio(inicio: Date, agora: Date, papel: OrigemAgendamento): void {
  if (inicio <= agora) {
    throw new RegraVioladaError(NO_PASSADO, [{ campo: 'inicio', mensagem: NO_PASSADO }]);
  }
  if (papel === 'cliente' && !dentroDaJanelaDoCliente(inicio, agora)) {
    throw new RegraVioladaError(MENSAGEM_JANELA, [{ campo: 'inicio', mensagem: MENSAGEM_JANELA }]);
  }
}

/** "Qualquer profissional" (spec 0012, R6 e R7): quem pode receber o pedido, e em que ordem. */
export class EscolherProfissional {
  constructor(
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly servicos: ServicosDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly agenda: LeituraDaAgenda,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  /**
   * Candidatos livres, por menos atendimentos no dia e, no empate, ordem de cadastro. Lista não
   * vazia; sem ninguém que execute ou atenda é 422, e todos ocupados é 409. Sem trava: cada
   * tentativa de gravar confere tudo de novo.
   */
  async candidatos(
    tx: TransacaoBanco,
    barbeariaId: string,
    papel: OrigemAgendamento,
    { clienteId, servicoIds, inicio }: PedidoSemProfissional,
  ): Promise<string[]> {
    const servicos = await this.servicos.lerParaConsulta(tx, barbeariaId, servicoIds);
    const clienteAtivo = await this.clientes.estaAtivo(tx, barbeariaId, clienteId);
    if (!clienteAtivo) throw new RegraVioladaError(...noCampo('clienteId', INDISPONIVEL));
    if (servicos.length !== servicoIds.length) {
      throw new RegraVioladaError(...noCampo('servicoIds', INDISPONIVEL));
    }
    conferirInicio(inicio, this.relogio.agora(), papel);

    const todos = await this.profissionais.candidatos(tx, barbeariaId, servicoIds);
    if (todos.length === 0) throw new RegraVioladaError(...noCampo('servicoIds', NINGUEM_EXECUTA));
    const fuso = await this.fusos.executar(tx, barbeariaId);
    const data = dataLocal(inicio, fuso);
    const agenda = await this.agenda.ler(tx, barbeariaId, {
      fuso,
      profissionalIds: todos,
      de: data,
      ate: data,
    });
    const fim = calcularFim(inicio, servicos);
    const regras = todos.map((id) => ({ id, ...agenda.get(id)!.regras(data, servicos) }));
    const noHorario = regras.filter((r) => r.cabe(inicio, fim));
    if (noHorario.length === 0) throw new RegraVioladaError(...noCampo('inicio', NINGUEM_ATENDE));
    const livres = noHorario.filter((r) => !estaOcupado(r.ocupacoes, inicio, fim)).map((r) => r.id);
    if (livres.length === 0) throw new ConflitoDeHorarioError();

    const carga = await this.agendamentos.cargaDoDia(
      tx,
      barbeariaId,
      livres,
      primeiroInstante(data, 0, fuso),
      primeiroInstante(data, 24 * 60, fuso),
    );
    // `sort` é estável: o empate mantém a ordem de cadastro.
    return livres.sort((a, b) => (carga.get(a) ?? 0) - (carga.get(b) ?? 0));
  }
}
