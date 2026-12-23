import { and, eq } from 'drizzle-orm';
import { barbearia } from '../../../infrastructure/esquema/barbearia.js';
import { ExecutorTransacional } from '../../../shared/executor-transacional.js';
import { LeituraBarbearia, type BarbeariaPorCodigo } from '../application/portas.js';

/** Papel da aplicação (via executor, sem tenant): `barbearia` está fora da RLS e só dá SELECT. */
export class LeituraBarbeariaPostgres extends LeituraBarbearia {
  constructor(private readonly executor: ExecutorTransacional) {
    super();
  }

  buscarAtivaPorCodigo(codigoEntrada: string): Promise<BarbeariaPorCodigo | undefined> {
    return this.executor.semBarbearia(async (tx) => {
      const [linha] = await tx
        .select({ id: barbearia.id, nome: barbearia.nome, fusoHorario: barbearia.fusoHorario })
        .from(barbearia)
        .where(and(eq(barbearia.codigoEntrada, codigoEntrada), eq(barbearia.ativa, true)))
        .limit(1);
      return linha;
    });
  }
}
