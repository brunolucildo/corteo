import type { Paginacao } from '../../../shared/paginacao.js';
import { RepositorioVinculo, type Acesso } from '../domain/repositorios.js';

export interface PaginaDeAcessos extends Paginacao {
  itens: Acesso[];
  total: number;
}

export class ListarAcessos {
  constructor(private readonly vinculos: RepositorioVinculo) {}

  /** `barbeariaId` vem do vínculo validado pela guarda, nunca direto da requisição. */
  async executar(barbeariaId: string, paginacao: Paginacao): Promise<PaginaDeAcessos> {
    const { itens, total } = await this.vinculos.listarDaBarbearia(barbeariaId, paginacao);
    return { itens, total, ...paginacao };
  }
}
