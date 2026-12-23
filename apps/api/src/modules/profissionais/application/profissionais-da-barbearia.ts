import type { TransacaoBanco } from '../../../shared/executor-transacional.js';

export interface ProfissionalResumido {
  id: string;
  nome: string;
}

/** O dia de um profissional: de onde partem os inícios e o que está livre na configuração. */
export interface DiaDeHorarios {
  /** Faixas da jornada em minutos locais, com as contíguas unidas. */
  faixas: { inicioMinuto: number; fimMinuto: number }[];
  /** Livre de intervalo, folga, ausência e bloqueio. Não olha agendamentos. */
  janelas: { inicioEm: Date; fimEm: Date }[];
}

/**
 * Contrato público do módulo (ADR 0003): outros módulos consultam profissionais por aqui, sempre na
 * transação (`comBarbearia`) que eles mesmos abriram.
 */
export abstract class ProfissionaisDaBarbearia {
  /**
   * Trava a linha (`FOR NO KEY UPDATE`) até o fim da transação. É a mesma trava de quem escreve
   * jornada e exceções (ADR 0030): quem agenda e quem cria folga se enxergam.
   */
  abstract travar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<{ ativo: boolean } | undefined>;
  /** Como `travar`, sem trava: para consultas. */
  abstract consultar(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
  ): Promise<{ ativo: boolean } | undefined>;
  /** Ids dos ativos que executam todos os serviços, por ordem de cadastro. Sem trava. */
  abstract candidatos(
    tx: TransacaoBanco,
    barbeariaId: string,
    servicoIds: string[],
  ): Promise<string[]>;
  /** Por profissional e por data de `[de, ate]`, numa leitura em lote. Sem trava. */
  abstract horariosDe(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
    de: string,
    ate: string,
  ): Promise<Map<string, Map<string, DiaDeHorarios>>>;
  /** Executa todos os serviços informados? Para gravar, trave o profissional antes. */
  abstract executaTodos(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    servicoIds: string[],
  ): Promise<boolean>;
  /**
   * `[inicio, fim)` cabe na jornada da data local do início, sem folga, ausência nem bloqueio? Não
   * olha agendamentos. Exige o profissional travado antes.
   */
  abstract estaDisponivel(
    tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    inicio: Date,
    fim: Date,
  ): Promise<boolean>;
  /** O profissional associado à conta, se houver. */
  abstract idDaConta(
    tx: TransacaoBanco,
    barbeariaId: string,
    contaId: string,
  ): Promise<string | undefined>;
  /** Id e nome dos profissionais dentre `ids`, ativos ou não. */
  abstract resumir(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: string[],
  ): Promise<ProfissionalResumido[]>;
}
