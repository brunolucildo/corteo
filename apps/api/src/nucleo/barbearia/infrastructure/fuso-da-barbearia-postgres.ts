import { eq } from 'drizzle-orm';
import { barbearia } from '../../../infrastructure/esquema/barbearia.js';
import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import { FusoDaBarbearia } from '../application/portas.js';

export class FusoDaBarbeariaPostgres extends FusoDaBarbearia {
  async ler(tx: TransacaoBanco, barbeariaId: string): Promise<string | undefined> {
    const [linha] = await tx
      .select({ fusoHorario: barbearia.fusoHorario })
      .from(barbearia)
      .where(eq(barbearia.id, barbeariaId));
    return linha?.fusoHorario;
  }
}
