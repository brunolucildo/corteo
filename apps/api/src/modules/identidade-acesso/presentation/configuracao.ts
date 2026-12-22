export const CONFIGURACAO_IDENTIDADE = Symbol('CONFIGURACAO_IDENTIDADE');

export interface ConfiguracaoIdentidade {
  /** Origem da web (`WEB_ORIGEM`); sem ela o modo cookie fica indisponível (403). */
  webOrigem: string | undefined;
}
