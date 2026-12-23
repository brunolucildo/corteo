import type { Papel } from '../../../shared/autenticacao/papel.js';
import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Paginacao } from '../../../shared/paginacao.js';
import { FiltroRestritoError } from './erros.js';
import type { ConsultaProfissionais, RepositorioProfissional } from './portas.js';
import type { ProfissionalVisto, VisaoDeProfissionais } from './visao.js';

export { ORDENACOES_PROFISSIONAL } from './portas.js';

export class ListarProfissionais {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly visao: VisaoDeProfissionais,
  ) {}

  async executar(
    barbeariaId: string,
    consulta: ConsultaProfissionais,
    papel: Papel,
  ): Promise<{ itens: ProfissionalVisto[]; total: number } & Paginacao> {
    const administrador = papel === 'administrador';
    if ((consulta.estado ?? 'ativos') !== 'ativos' && !administrador) {
      throw new FiltroRestritoError();
    }
    const { pagina, tamanho, servicoId } = consulta;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Quem não é administrador não descobre quem executava um serviço inativo.
      if (
        servicoId !== undefined &&
        !administrador &&
        !(await this.visao.servicoEstaAtivo(tx, barbeariaId, servicoId))
      ) {
        return { itens: [], total: 0, pagina, tamanho };
      }
      const { itens, total } = await this.profissionais.listarAtivos(tx, barbeariaId, consulta);
      return {
        itens: await this.visao.montar(tx, barbeariaId, itens, papel),
        total,
        pagina,
        tamanho,
      };
    });
  }
}
