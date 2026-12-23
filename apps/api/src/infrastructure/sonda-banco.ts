import { sql } from 'drizzle-orm';
import type { Banco } from './banco.js';

/** Porta que o módulo de saúde usa para saber se o banco responde. Lança se estiver indisponível. */
export abstract class SondaBanco {
  abstract verificar(): Promise<void>;
}

export class SondaBancoPostgres extends SondaBanco {
  constructor(private readonly banco: Banco | undefined) {
    super();
  }

  async verificar(): Promise<void> {
    if (!this.banco) throw new Error('banco_nao_configurado');
    await this.banco.execute(sql`select 1`);
  }
}
