import type { Paginacao } from '../../../shared/paginacao.js';
import type { LeituraAuditoriaAcesso, RegistroDeAcesso } from '../domain/repositorios.js';

export interface PaginaDeAuditoria extends Paginacao {
  itens: RegistroDeAcesso[];
  total: number;
}

export class ListarAuditoriaAcesso {
  constructor(private readonly leitura: LeituraAuditoriaAcesso) {}

  /** `barbeariaId` vem do vínculo validado pela guarda, nunca direto da requisição. */
  async executar(barbeariaId: string, paginacao: Paginacao): Promise<PaginaDeAuditoria> {
    const { itens, total } = await this.leitura.listar(barbeariaId, paginacao);
    return { itens, total, ...paginacao };
  }
}
