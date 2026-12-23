import type { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import { dataLocal } from '../../../shared/fuso.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { ClientesDaBarbearia } from '../../clientes/index.js';
import { somarDias, type ProfissionaisDaBarbearia } from '../../profissionais/index.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { QUALQUER_PROFISSIONAL } from '../domain/agendamento.js';
import {
  calcularGrade,
  inicioLivre,
  type Faixa,
  type InicioDaGrade,
} from '../domain/disponibilidade/grade.js';
import {
  DIAS_DA_JANELA_DO_CLIENTE,
  inicioPermitido,
  MENSAGEM_JANELA,
} from '../domain/disponibilidade/janela.js';
import {
  AgendamentoNaoEncontradoError,
  AgendamentoNaoPermitidoError,
  RegraVioladaError,
} from '../domain/erros.js';
import type { AgendaDoProfissional, LeituraDaAgenda } from './agenda.js';
import { DATA_NO_PASSADO, INDISPONIVEL, NAO_EXECUTA } from './mensagens.js';
import type { RepositorioAgendamento } from './portas.js';

export interface FiltroDeHorarios {
  data: string;
  servicoIds: string[];
  /** Um id ou "qualquer". */
  profissionalId: string;
  desconsiderarAgendamentoId?: string;
}

export interface PedidoDeHorarios {
  barbeariaId: string;
  contaId: string;
  papel: Papel;
  filtro: FiltroDeHorarios;
}

export interface HorariosDisponiveis {
  data: string;
  fuso: string;
  inicios: { inicio: Date; hora: string }[];
  /** Só quando a data pedida não tem início. */
  proximoDiaDisponivel: string | null;
}

const hora = (minuto: number): string =>
  [Math.floor(minuto / 60), minuto % 60].map((n) => String(n).padStart(2, '0')).join(':');

/**
 * Inícios livres (spec 0012). Não grava nada nem trava: um horário oferecido pode ser ocupado antes
 * da confirmação (409). A resposta não traz cliente, agendamento, causa nem quem está livre.
 */
export class ConsultarHorarios {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly agendamentos: RepositorioAgendamento,
    private readonly profissionais: ProfissionaisDaBarbearia,
    private readonly servicos: ServicosDaBarbearia,
    private readonly clientes: ClientesDaBarbearia,
    private readonly agenda: LeituraDaAgenda,
    private readonly fusos: ConsultarFusoDaBarbearia,
    private readonly relogio: Relogio,
  ) {}

  executar({
    barbeariaId,
    contaId,
    papel,
    filtro,
  }: PedidoDeHorarios): Promise<HorariosDisponiveis> {
    const { data, servicoIds, desconsiderarAgendamentoId: exceto } = filtro;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      await this.conferirQuemPede(tx, barbeariaId, contaId, papel, exceto);
      const fuso = await this.fusos.executar(tx, barbeariaId);
      const agora = this.relogio.agora();
      const hoje = dataLocal(agora, fuso);
      if (data < hoje) throw recusaDeData(DATA_NO_PASSADO);
      const limiteDoCliente = somarDias(hoje, DIAS_DA_JANELA_DO_CLIENTE);
      const cliente = papel === 'cliente';
      if (cliente && data > limiteDoCliente) throw recusaDeData(MENSAGEM_JANELA);

      const servicos = await this.servicos.lerParaConsulta(tx, barbeariaId, servicoIds);
      if (servicos.length !== servicoIds.length) throw new RegraVioladaError(INDISPONIVEL);
      const ids = await this.profissionaisDe(tx, barbeariaId, filtro);
      const ate = cliente ? limiteDoCliente : somarDias(data, DIAS_DA_JANELA_DO_CLIENTE);
      const agenda = await this.agenda.ler(tx, barbeariaId, {
        fuso,
        profissionalIds: ids,
        de: data,
        ate,
        ...(exceto === undefined ? {} : { exceto }),
      });

      const intervalo = Math.max(...servicos.map((s) => s.intervaloInicioMinutos));
      const grades = new Map<string, InicioDaGrade[]>();
      // Uma vez por âncora e data: profissionais costumam ter a mesma jornada.
      const grade = (dia: string, faixa: Faixa): InicioDaGrade[] => {
        const chave = `${dia}|${faixa.inicioMinuto}|${faixa.fimMinuto}`;
        const pronta = grades.get(chave) ?? calcularGrade(dia, faixa, intervalo, fuso);
        grades.set(chave, pronta);
        return pronta;
      };
      /** União dos inícios livres dos profissionais, por hora. */
      const livres = (dia: string): { inicio: Date; hora: string }[] => {
        const porMinuto = new Map<number, Date>();
        const somar = (profissional: AgendaDoProfissional): void => {
          const regras = profissional.regras(dia, servicos);
          for (const faixa of profissional.dia(dia).faixas) {
            for (const { inicio, minuto } of grade(dia, faixa)) {
              if (porMinuto.has(minuto) || !inicioPermitido(inicio, agora, papel)) continue;
              if (inicioLivre(inicio, regras)) porMinuto.set(minuto, inicio);
            }
          }
        };
        agenda.forEach(somar);
        return [...porMinuto]
          .sort(([a], [b]) => a - b)
          .map(([minuto, inicio]) => ({ inicio, hora: hora(minuto) }));
      };

      const inicios = livres(data);
      let proximoDiaDisponivel: string | null = null;
      if (inicios.length === 0 && ids.length > 0) {
        for (let dia = somarDias(data, 1); dia <= ate; dia = somarDias(dia, 1)) {
          if (livres(dia).length > 0) {
            proximoDiaDisponivel = dia;
            break;
          }
        }
      }
      return { data, fuso, inicios, proximoDiaDisponivel };
    });
  }

  /** O cliente precisa de cadastro ativo; só o administrador e o dono desconsideram (R11). */
  private async conferirQuemPede(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
    papel: Papel,
    exceto: string | undefined,
  ): Promise<void> {
    if (exceto !== undefined && papel === 'barbeiro') throw new AgendamentoNaoPermitidoError();
    let proprio: string | undefined;
    if (papel === 'cliente') {
      proprio = await this.clientes.idDaConta(tx, barbeariaId, contaId);
      if (proprio === undefined || !(await this.clientes.estaAtivo(tx, barbeariaId, proprio))) {
        throw new RegraVioladaError(INDISPONIVEL);
      }
    }
    if (exceto === undefined) return;
    const agendamento = await this.agendamentos.buscar(tx, barbeariaId, exceto);
    if (!agendamento) throw new AgendamentoNaoEncontradoError();
    if (papel === 'cliente' && agendamento.clienteId !== proprio) {
      throw new AgendamentoNaoPermitidoError();
    }
  }

  /** "Qualquer": quem executa tudo (talvez ninguém). Um id: precisa estar ativo e executar. */
  private async profissionaisDe(
    tx: TransacaoBanco,
    barbeariaId: string,
    { profissionalId, servicoIds }: FiltroDeHorarios,
  ): Promise<string[]> {
    if (profissionalId === QUALQUER_PROFISSIONAL) {
      return this.profissionais.candidatos(tx, barbeariaId, servicoIds);
    }
    const profissional = await this.profissionais.consultar(tx, barbeariaId, profissionalId);
    if (!profissional?.ativo) throw new RegraVioladaError(INDISPONIVEL);
    if (!(await this.profissionais.executaTodos(tx, barbeariaId, profissionalId, servicoIds))) {
      throw new RegraVioladaError(NAO_EXECUTA);
    }
    return [profissionalId];
  }
}

function recusaDeData(mensagem: string): RegraVioladaError {
  return new RegraVioladaError(mensagem, [{ campo: 'data', mensagem }]);
}
