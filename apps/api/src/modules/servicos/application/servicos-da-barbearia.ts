import type { TransacaoBanco } from '../../../shared/executor-transacional.js';

export interface ServicoResumido {
  id: string;
  nome: string;
  ativo: boolean;
}

/** O que o agendamento congela de cada serviço (spec 0011). */
export interface ServicoParaAgendar {
  id: string;
  nome: string;
  precoCentavos: number;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
}

/** O que o cálculo de horários precisa (spec 0012). Não é copiado para o agendamento. */
export interface ServicoParaConsulta {
  id: string;
  duracaoMinutos: number;
  tempoAdicionalMinutos: number;
  intervaloInicioMinutos: number;
}

/**
 * Contrato público do módulo (ADR 0003): outros módulos consultam serviços por aqui, sempre na
 * transação (`comBarbearia`) que eles mesmos abriram.
 */
export abstract class ServicosDaBarbearia {
  /**
   * Devolve, dentre `ids`, os serviços ativos da barbearia e os trava (`FOR SHARE`, em ordem de id):
   * nenhum deles é desativado antes do fim da transação.
   */
  abstract travarAtivos(tx: TransacaoBanco, barbeariaId: string, ids: string[]): Promise<string[]>;
  /**
   * Como `travarAtivos` (mesma trava e ordem), com o que o agendamento precisa copiar de cada serviço.
   */
  abstract travarParaAgendar(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ServicoParaAgendar[]>;
  /**
   * Dentre `ids`, os serviços ativos, sem trava. `incluirInativos` serve aos que já são itens de um
   * agendamento (spec 0014).
   */
  abstract lerParaConsulta(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
    opcoes?: { incluirInativos: boolean },
  ): Promise<ServicoParaConsulta[]>;
  /** Os serviços da barbearia dentre `ids`, ativos ou não, em ordem de nome. */
  abstract resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ServicoResumido[]>;
}
