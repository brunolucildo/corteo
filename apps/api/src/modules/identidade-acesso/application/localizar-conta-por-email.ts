import { LimiteExcedidoError, type LimiteRequisicoes } from '../../../shared/limite-requisicoes.js';
import type { Relogio } from '../../../shared/relogio.js';
import { normalizarEmail } from '../../../shared/email.js';
import { REGRA_LIMITE_BUSCA_CONTA } from '../domain/limites.js';
import type { RepositorioConta } from '../domain/repositorios.js';

export type ContaLocalizada =
  { tipo: 'encontrada'; contaId: string } | { tipo: 'nao_encontrada' } | { tipo: 'email_invalido' };

/**
 * Contrato público do módulo (spec 0007): só para administrador, devolve no máximo o id da conta.
 * Abre conexão própria: nunca chame de dentro de `comBarbearia`.
 */
export class LocalizarContaPorEmail {
  constructor(
    private readonly contas: RepositorioConta,
    private readonly limite: LimiteRequisicoes,
    private readonly relogio: Relogio,
  ) {}

  /** E-mail malformado não consome tentativa. Lança `LimiteExcedidoError`. */
  async executar({
    email,
    atorContaId,
  }: {
    email: string | undefined;
    atorContaId: string;
  }): Promise<ContaLocalizada> {
    const normalizado = email === undefined ? undefined : normalizarEmail(email);
    if (normalizado === undefined) return { tipo: 'email_invalido' };
    const reserva = await this.limite.reservar(
      REGRA_LIMITE_BUSCA_CONTA,
      [atorContaId],
      this.relogio.agora(),
    );
    if (!reserva.permitido) throw new LimiteExcedidoError(reserva.retentarEmSegundos ?? 1);
    const conta = await this.contas.buscarPorEmail(normalizado);
    return conta ? { tipo: 'encontrada', contaId: conta.id } : { tipo: 'nao_encontrada' };
  }
}
