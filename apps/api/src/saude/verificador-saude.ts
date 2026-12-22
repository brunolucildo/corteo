import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { SondaBanco } from '../infrastructure/sonda-banco.js';

export type EstadoComponente = 'ok' | 'indisponivel';

export interface RespostaSaude {
  estado: 'ok';
  componentes: {
    api: 'ok';
    banco: 'ok';
  };
}

@Injectable()
export class VerificadorSaude {
  constructor(private readonly sondaBanco: SondaBanco) {}

  async verificar(): Promise<RespostaSaude> {
    try {
      await this.sondaBanco.verificar();
    } catch {
      // Sem retry e sem repassar a causa: ela pode conter host ou string de conexão.
      throw new HttpException(
        {
          componentes: { api: 'ok', banco: 'indisponivel' } satisfies Record<
            string,
            EstadoComponente
          >,
        },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    return { estado: 'ok', componentes: { api: 'ok', banco: 'ok' } };
  }
}
