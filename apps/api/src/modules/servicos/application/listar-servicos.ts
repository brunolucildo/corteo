import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import type { Servico } from '../domain/servico.js';
import type { ConsultaServicos, Pagina, RepositorioServico } from '../domain/repositorios.js';
import { FiltroRestritoError } from './erros.js';

export { ORDENACOES_SERVICO } from '../domain/repositorios.js';

export class ListarServicos {
  constructor(private readonly servicos: RepositorioServico) {}

  /** Sem papel informado, vale o de menor privilégio. */
  async executar(
    barbeariaId: string,
    consulta: ConsultaServicos,
    papel: Papel = 'cliente',
  ): Promise<Pagina<Servico> & Paginacao> {
    if ((consulta.estado ?? 'ativos') !== 'ativos' && papel !== 'administrador') {
      throw new FiltroRestritoError();
    }
    const { itens, total } = await this.servicos.listarAtivos(barbeariaId, consulta);
    return { itens, total, pagina: consulta.pagina, tamanho: consulta.tamanho };
  }
}
