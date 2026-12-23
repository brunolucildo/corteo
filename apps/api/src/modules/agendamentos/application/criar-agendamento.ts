import { createHash } from 'node:crypto';
import type { AgendamentoCriado, PublicadorEventos } from '../../../shared/eventos.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import type { ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import {
  calcularFim,
  lerPedidoDeCriacao,
  type EntradaAgendamento,
  type OrigemAgendamento,
  type PedidoDeAgendamento,
} from '../domain/agendamento.js';
import { AgendamentoNaoPermitidoError, RegraVioladaError } from '../domain/erros.js';
import { eventoDeAgendamento } from './eventos.js';
import type { Agendamento, RepositorioAgendamento } from './portas.js';
import type { AgendamentoDetalhado, VisaoDeAgendamentos } from './visao.js';

const INDISPONIVEL = 'Cliente, profissional ou serviço indisponível.';
const NAO_EXECUTA = 'O profissional não executa todos os serviços escolhidos.';
/** Uma só mensagem para jornada, folga, ausência e bloqueio: a causa não é revelada. */
const FORA_DO_HORARIO = 'O profissional não atende neste horário.';
const NO_PASSADO = 'O horário precisa ser no futuro.';
const CHAVE_REUTILIZADA = 'Esta Idempotency-Key já foi usada com outro conteúdo.';

export interface PedidoDeCriacao {
  barbeariaId: string;
  contaId: string;
  papel: Papel;
  entrada: EntradaAgendamento;
}

type PedidoResolvido = PedidoDeAgendamento & { clienteId: string };

/** Identifica o conteúdo do pedido; a ordem dos serviços não o muda. */
function resumoDe(p: PedidoResolvido): string {
  const normalizado = [
    p.clienteId,
    p.profissionalId,
    [...p.servicoIds].sort(),
    p.inicio.toISOString(),
    p.observacoes,
  ];
  return createHash('sha256').update(JSON.stringify(normalizado)).digest('hex');
}

/**
 * Criação numa transação só (spec 0011). Ordem: trava da chave → profissional → serviços → cliente
 * (ADR 0029) → relógio → regras → gravação. A sobreposição não é consultada antes: o banco decide.
 */
export class CriarAgendamento {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly servicos: ServicosDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
    private readonly visao: VisaoDeAgendamentos,
    private readonly publicador: PublicadorEventos,
    private readonly relogio: Relogio,
  ) {}

  async executar({
    barbeariaId,
    contaId,
    papel,
    entrada,
  }: PedidoDeCriacao): Promise<AgendamentoDetalhado> {
    if (papel === 'barbeiro') throw new AgendamentoNaoPermitidoError();
    const pedido = lerPedidoDeCriacao(entrada, papel);
    const { detalhe, evento } = await this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Antes de ler a chave: a repetição simultânea espera a primeira em vez de colidir com ela.
      if (pedido.chave !== undefined) {
        await this.agendamentos.travarChave(tx, barbeariaId, contaId, pedido.chave);
      }
      const clienteId = await this.resolverCliente(tx, barbeariaId, contaId, papel, pedido);
      const resolvido = { ...pedido, clienteId };
      const repetido = await this.repetido(tx, barbeariaId, contaId, resolvido);
      const id = repetido ?? (await this.gravar(tx, barbeariaId, contaId, papel, resolvido));
      const gravado = await this.agendamentos.buscar(tx, barbeariaId, id);
      if (!gravado) throw new Error('agendamento_gravado_ausente');
      return {
        detalhe: await this.visao.detalhar(tx, barbeariaId, papel, gravado),
        // A repetição não é uma criação: nada a registrar nem a publicar.
        evento:
          repetido === undefined
            ? await this.registrar(tx, barbeariaId, contaId, papel, gravado)
            : undefined,
      };
    });
    // Só depois do commit.
    if (evento) await this.publicador.publicar(evento);
    return detalhe;
  }

  /** Evento na mesma transação do dado; auditoria só quando quem cria é o administrador. */
  private async registrar(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    papel: OrigemAgendamento,
    criado: Agendamento,
  ): Promise<AgendamentoCriado> {
    const evento: AgendamentoCriado = {
      nome: 'AgendamentoCriado',
      ...eventoDeAgendamento(barbeariaId, criado, contaId, papel),
    };
    await this.agendamentos.registrarEvento(tx, evento, criado.criadoEm);
    if (papel === 'administrador') {
      await this.agendamentos.auditar(tx, barbeariaId, {
        acao: 'agendamento.criado',
        agendamentoId: criado.id,
        atorContaId: contaId,
        ocorridaEm: criado.criadoEm,
      });
    }
    return evento;
  }

  /** O cliente só agenda para o cadastro ligado à própria conta. */
  private async resolverCliente(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    papel: OrigemAgendamento,
    { clienteId }: PedidoDeAgendamento,
  ): Promise<string> {
    if (papel === 'administrador') return clienteId!;
    const proprio = await this.clientes.idDaConta(tx, barbeariaId, contaId);
    if (proprio === undefined) throw new RegraVioladaError(INDISPONIVEL);
    if (clienteId !== undefined && clienteId !== proprio) throw new AgendamentoNaoPermitidoError();
    return proprio;
  }

  /** O agendamento já criado com esta chave, se houver (R13). */
  private async repetido(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    pedido: PedidoResolvido,
  ): Promise<string | undefined> {
    if (pedido.chave === undefined) return undefined;
    const achado = await this.agendamentos.buscarPorChave(tx, barbeariaId, contaId, pedido.chave);
    if (achado && achado.resumoPedido !== resumoDe(pedido)) {
      throw new RegraVioladaError(CHAVE_REUTILIZADA);
    }
    return achado?.id;
  }

  private async gravar(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    papel: OrigemAgendamento,
    pedido: PedidoResolvido,
  ): Promise<string> {
    const { clienteId, profissionalId, servicoIds, inicio, observacoes, chave } = pedido;
    const profissional = await this.profissionais.travar(tx, barbeariaId, profissionalId);
    const ativos = await this.servicos.travarParaAgendar(tx, barbeariaId, servicoIds);
    const clienteAtivo = await this.clientes.travarAtivo(tx, barbeariaId, clienteId);
    const porId = new Map(ativos.map((servico) => [servico.id, servico]));
    const escolhidos = servicoIds.flatMap((id) => porId.get(id) ?? []);
    if (!profissional?.ativo || !clienteAtivo || escolhidos.length !== servicoIds.length) {
      throw new RegraVioladaError(INDISPONIVEL);
    }

    // Depois das travas: a espera por elas não pode deixar passar um horário que já venceu.
    const agora = this.relogio.agora();
    if (inicio <= agora) {
      throw new RegraVioladaError(NO_PASSADO, [{ campo: 'inicio', mensagem: NO_PASSADO }]);
    }
    if (!(await this.profissionais.executaTodos(tx, barbeariaId, profissionalId, servicoIds))) {
      throw new RegraVioladaError(NAO_EXECUTA);
    }
    const fim = calcularFim(inicio, escolhidos);
    if (!(await this.profissionais.estaDisponivel(tx, barbeariaId, profissionalId, inicio, fim))) {
      throw new RegraVioladaError(FORA_DO_HORARIO);
    }

    return this.agendamentos.inserir(tx, barbeariaId, {
      clienteId,
      profissionalId,
      inicio,
      fim,
      status: 'agendado',
      origem: papel,
      observacoes,
      criadoPorContaId: contaId,
      chaveIdempotencia: chave ?? null,
      resumoPedido: chave === undefined ? null : resumoDe(pedido),
      criadoEm: agora,
      itens: escolhidos.map(({ id, ...copia }) => ({ servicoId: id, ...copia })),
      mudanca: {
        statusAnterior: null,
        statusNovo: 'agendado',
        atorContaId: contaId,
        atorPapel: papel,
        ocorridoEm: agora,
      },
    });
  }
}
