import type { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import type { Relogio } from '../../../shared/relogio.js';
import { ehUuid } from '../../../shared/uuid.js';
import type {
  GarantirVinculoBarbeiro,
  LocalizarContaPorEmail,
} from '../../identidade-acesso/index.js';
import {
  AtorSemPermissaoError,
  ConflitoDeContaError,
  EmailDeContaError,
  ProfissionalNaoEncontradoError,
} from './erros.js';
import type { ContaDoProfissional, RepositorioProfissional } from './portas.js';
import type { ProfissionalVisto, VisaoDeProfissionais } from './visao.js';

export interface PedidoAssociacaoConta {
  barbeariaId: string;
  atorContaId: string;
  id: string;
  email: string | undefined;
}

export class AssociarConta {
  constructor(
    private readonly executor: ExecutorTransacional,
    private readonly profissionais: RepositorioProfissional,
    private readonly contas: ContaDoProfissional,
    private readonly localizarConta: LocalizarContaPorEmail,
    private readonly garantirVinculo: GarantirVinculoBarbeiro,
    private readonly visao: VisaoDeProfissionais,
    private readonly relogio: Relogio,
  ) {}

  /** A mesma conta já associada devolve o estado atual, sem mudar nem reativar nada. */
  async executar(pedido: PedidoAssociacaoConta): Promise<ProfissionalVisto> {
    const { barbeariaId, atorContaId } = pedido;
    if (!ehUuid(pedido.id)) throw new ProfissionalNaoEncontradoError();
    const id = pedido.id.toLowerCase();
    // Fora da transação: a busca usa conexão própria.
    const conta = await this.localizarConta.executar({ email: pedido.email, atorContaId });
    if (conta.tipo !== 'encontrada') throw new EmailDeContaError(conta.tipo);
    const { contaId } = conta;
    return this.executor.comBarbearia(barbeariaId, async (tx) => {
      // Ordem das travas: profissional, depois vínculos.
      const atual = await this.profissionais.travar(tx, barbeariaId, id);
      if (!atual) throw new ProfissionalNaoEncontradoError();
      if (atual.contaId === contaId) {
        return this.visao.montarUm(tx, barbeariaId, atual, 'administrador');
      }
      if (atual.contaId !== null) throw new ConflitoDeContaError('profissional_com_outra_conta');
      const vinculo = await this.garantirVinculo.executar(tx, {
        contaId,
        barbeariaId,
        atorContaId,
      });
      if (vinculo === 'ator_sem_permissao') throw new AtorSemPermissaoError();
      if (vinculo !== 'garantido') throw new ConflitoDeContaError(vinculo);
      const agora = this.relogio.agora();
      const associado = await this.contas.definir(tx, barbeariaId, id, contaId, agora);
      await this.profissionais.auditar(tx, barbeariaId, {
        acao: 'profissional.conta_associada',
        profissionalId: id,
        atorContaId,
        contaId,
        ocorridaEm: agora,
      });
      return this.visao.montarUm(tx, barbeariaId, associado, 'administrador');
    });
  }
}
