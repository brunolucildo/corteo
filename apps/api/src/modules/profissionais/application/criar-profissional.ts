import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import { MENSAGEM_SERVICOS_INVALIDOS, validarProfissional } from '../domain/profissional.js';
import type { EntradaProfissional } from '../domain/profissional.js';
import { DadosProfissionalInvalidosError } from './erros.js';
import type { RepositorioProfissional } from './portas.js';
import type { ProfissionalVisto, VisaoDeProfissionais } from './visao.js';

export class CriarProfissional {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly servicos: ServicosDaBarbearia,
    private readonly visao: VisaoDeProfissionais,
    private readonly relogio: Relogio,
  ) {}

  async executar(barbeariaId: string, entrada: EntradaProfissional): Promise<ProfissionalVisto> {
    const { dados, servicoIds } = validarProfissional(entrada);
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const ativos = await this.servicos.travarAtivos(tx, barbeariaId, servicoIds);
      if (ativos.length !== servicoIds.length) {
        throw new DadosProfissionalInvalidosError([
          { campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS },
        ]);
      }
      const agora = this.relogio.agora();
      const criado = await this.profissionais.inserir(tx, barbeariaId, dados, agora);
      await this.profissionais.adicionarServicos(tx, barbeariaId, criado.id, servicoIds, agora);
      return this.visao.montarUm(tx, barbeariaId, criado, 'administrador');
    });
  }
}
