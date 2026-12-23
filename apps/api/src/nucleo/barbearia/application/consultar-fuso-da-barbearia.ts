import type { TransacaoBanco } from '../../../shared/executor-transacional.js';
import type { FusoDaBarbearia } from './portas.js';

/** Contrato interno: o fuso em que as regras de data e hora da barbearia são interpretadas. */
export class ConsultarFusoDaBarbearia {
  constructor(private readonly fusos: FusoDaBarbearia) {}

  async executar(tx: TransacaoBanco, barbeariaId: string): Promise<string> {
    const fuso = await this.fusos.ler(tx, barbeariaId);
    if (fuso === undefined) throw new Error('barbearia_sem_fuso');
    return fuso;
  }
}
