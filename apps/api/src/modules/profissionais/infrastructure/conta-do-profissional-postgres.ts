import { and, eq } from 'drizzle-orm';
import { violaRestricaoUnica } from '../../../infrastructure/erro-postgres.js';
import { profissional } from '../../../infrastructure/esquema/profissional.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { ContaJaAssociadaError } from '../application/erros.js';
import { ContaDoProfissional } from '../application/portas.js';
import type { Profissional } from '../domain/profissional.js';
import { COLUNAS_PROFISSIONAL } from './repositorio-profissional-postgres.js';

export class ContaDoProfissionalPostgres extends ContaDoProfissional {
  async definir(
    tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    contaId: string | null,
    agora: Date,
  ): Promise<Profissional> {
    try {
      const [alterado] = await tx
        .update(profissional)
        .set({ contaId, atualizadoEm: agora })
        .where(and(eq(profissional.tenantId, barbeariaId), eq(profissional.id, profissionalId)))
        .returning(COLUNAS_PROFISSIONAL);
      if (!alterado) throw new Error('profissional_alterado_ausente');
      return alterado;
    } catch (erro) {
      // Relançado: a transação está abortada e o executor desfaz tudo (inclusive o vínculo).
      if (violaRestricaoUnica(erro, 'profissional_conta_unique')) throw new ContaJaAssociadaError();
      throw erro;
    }
  }
}
