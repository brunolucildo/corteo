import type { TransacaoBanco } from '../../../shared/executor-transacional.js';

export interface ProfissionalResumido {
  id: string;
  nome: string;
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
  /** Executa todos os serviços informados? Exige o profissional travado antes. */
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
