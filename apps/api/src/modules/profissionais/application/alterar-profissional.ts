import type {
  ExecutorTransacional,
  TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type { ServicosDaBarbearia } from '../../servicos/index.js';
import {
  diferencaDeServicos,
  diferencasProfissional,
  MENSAGEM_SERVICOS_INVALIDOS,
  validarAlteracaoProfissional,
  type EntradaProfissional,
} from '../domain/profissional.js';
import { DadosProfissionalInvalidosError, ProfissionalNaoEncontradoError } from './erros.js';
import type { RepositorioProfissional } from './portas.js';
import type { ProfissionalVisto, VisaoDeProfissionais } from './visao.js';

export interface PedidoAlteracaoProfissional {
  barbeariaId: string;
  atorContaId: string;
  id: string;
  entrada: EntradaProfissional;
}

export class AlterarProfissional {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly servicos: ServicosDaBarbearia,
    private readonly visao: VisaoDeProfissionais,
    private readonly relogio: Relogio,
  ) {}

  /** Sem mudança real, devolve o estado atual sem tocar em `atualizadoEm` nem auditar. */
  async executar(pedido: PedidoAlteracaoProfissional): Promise<ProfissionalVisto> {
    const { barbeariaId, atorContaId } = pedido;
    if (!ehUuid(pedido.id)) throw new ProfissionalNaoEncontradoError();
    const id = pedido.id.toLowerCase();
    const alteracao = validarAlteracaoProfissional(pedido.entrada);
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      const atual = await this.profissionais.travar(tx, barbeariaId, id);
      if (!atual) throw new ProfissionalNaoEncontradoError();
      const mudancas = diferencasProfissional(atual, alteracao.dados);
      const { adicionar, remover } = await this.diferencaDosServicos(
        tx,
        barbeariaId,
        id,
        alteracao.servicoIds,
      );
      if (Object.keys(mudancas).length + adicionar.length + remover.length === 0) {
        return this.visao.montarUm(tx, barbeariaId, atual, 'administrador');
      }
      // Só os novos precisam estar ativos (e ficam travados até o fim).
      const ativos = await this.servicos.travarAtivos(tx, barbeariaId, adicionar);
      if (ativos.length !== adicionar.length) {
        throw new DadosProfissionalInvalidosError([
          { campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS },
        ]);
      }
      const agora = this.relogio.agora();
      const alterado = await this.profissionais.atualizar(tx, barbeariaId, id, mudancas, agora);
      await this.profissionais.adicionarServicos(tx, barbeariaId, id, adicionar, agora);
      await this.profissionais.removerServicos(tx, barbeariaId, id, remover);
      if (mudancas.ativo !== undefined) {
        await this.profissionais.auditar(tx, barbeariaId, {
          acao: mudancas.ativo ? 'profissional.ativado' : 'profissional.desativado',
          profissionalId: id,
          atorContaId,
          ocorridaEm: agora,
        });
      }
      return this.visao.montarUm(tx, barbeariaId, alterado, 'administrador');
    });
  }

  private async diferencaDosServicos(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    pedidos: string[] | undefined,
  ): Promise<{ adicionar: string[]; remover: string[] }> {
    if (pedidos === undefined) return { adicionar: [], remover: [] };
    const atuais = await this.profissionais.servicoIdsDe(tx, barbeariaId, [profissionalId]);
    return diferencaDeServicos(atuais.get(profissionalId) ?? [], pedidos);
  }
}
