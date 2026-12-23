import { LeituraVinculosProprios, type VinculoProprio } from '../domain/repositorios.js';

export class ConsultarVinculosAtivos {
  constructor(private readonly leitura: LeituraVinculosProprios) {}

  /** `contaId` vem do token, nunca da entrada da requisição (spec 0005, R13). */
  executar(contaId: string): Promise<VinculoProprio[]> {
    return this.leitura.listarAtivos(contaId);
  }
}
