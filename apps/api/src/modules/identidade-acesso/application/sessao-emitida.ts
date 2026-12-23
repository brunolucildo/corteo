export interface SessaoEmitida {
  tokenAcesso: string;
  acessoExpiraEm: Date;
  /** Duração fixa do acesso (15 minutos), independente do relógio no momento da resposta. */
  acessoDuracaoSegundos: number;
  /** Refresh opaco; a camada de apresentação decide se vai em cookie ou no corpo. */
  refresh: string;
  refreshExpiraEm: Date;
}
