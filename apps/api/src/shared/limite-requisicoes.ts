import { HttpException, HttpStatus } from '@nestjs/common';

/** Regra de limite reutilizável (specs 0003, 0004, 0005 e 0007): escopo + janela + máximo + bloqueio. */
export interface RegraLimite {
  /** Nome curto do uso (ex.: `login`); entra na chave e na coluna `escopo`. */
  escopo: string;
  /** Falhas toleradas na janela; a tentativa seguinte é bloqueada. */
  maximo: number;
  /** Janela, em ms, contada a partir da primeira falha. */
  janelaMs: number;
  /** Duração do bloqueio, em ms, contada a partir da falha que atingiu o máximo. */
  bloqueioMs: number;
}

export interface ResultadoLimite {
  permitido: boolean;
  /** Presente só quando bloqueado: segundos (arredondados para cima) até poder tentar de novo. */
  retentarEmSegundos?: number;
}

/**
 * Porta do limite de tentativas. A chave é derivada das `partes` (ex.: e-mail normalizado e IP) por
 * HMAC com segredo da aplicação: o armazenamento nunca guarda dado pessoal em claro. Todo horário
 * vem do `agora` informado (relógio injetado), nunca do banco.
 */
export abstract class LimiteRequisicoes {
  /**
   * Reserva ATÔMICA de uma tentativa (conta antes de executar o trabalho caro). Permitida enquanto o
   * contador reservado for ≤ `maximo`; ao atingir o máximo, o bloqueio começa. Chamadas paralelas
   * nunca passam do limite.
   */
  abstract reservar(
    regra: RegraLimite,
    partes: readonly string[],
    agora: Date,
  ): Promise<ResultadoLimite>;

  /** Só lê: há bloqueio vigente? (pré-checagem barata, como no cadastro, que reserva só depois do conflito). */
  abstract consultar(
    regra: RegraLimite,
    partes: readonly string[],
    agora: Date,
  ): Promise<ResultadoLimite>;

  /** Zera o contador (sucesso). Idempotente. */
  abstract zerar(regra: RegraLimite, partes: readonly string[]): Promise<void>;
}

/** Limite excedido (camada de aplicação). A apresentação a traduz em 429 com `Retry-After`. */
export class LimiteExcedidoError extends Error {
  constructor(readonly retentarEmSegundos: number) {
    super('limite_excedido');
    this.name = 'LimiteExcedidoError';
  }
}

export const DETALHE_LIMITE_EXCEDIDO = 'Muitas tentativas. Tente novamente mais tarde.';

/** 429 padrão; o `FiltroProblema` acrescenta `Retry-After`. Mesma resposta para qualquer chave. */
export class LimiteExcedidoException extends HttpException {
  constructor(readonly retentarEmSegundos: number) {
    super(DETALHE_LIMITE_EXCEDIDO, HttpStatus.TOO_MANY_REQUESTS);
  }
}
