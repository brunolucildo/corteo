import { Module } from '@nestjs/common';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { ConsultarBarbeariaPorCodigo } from './application/consultar-barbearia-por-codigo.js';
import { LeituraBarbearia } from './application/portas.js';
import { LeituraBarbeariaPostgres } from './infrastructure/leitura-barbearia-postgres.js';

/** Raiz de composição do núcleo da barbearia na API: só leitura (papel da aplicação). */
@Module({
  providers: [
    {
      provide: LeituraBarbearia,
      useFactory: (executor: ExecutorTransacional): LeituraBarbearia =>
        new LeituraBarbeariaPostgres(executor),
      inject: [ExecutorTransacional],
    },
    {
      provide: ConsultarBarbeariaPorCodigo,
      useFactory: (leitura: LeituraBarbearia): ConsultarBarbeariaPorCodigo =>
        new ConsultarBarbeariaPorCodigo(leitura),
      inject: [LeituraBarbearia],
    },
  ],
  exports: [ConsultarBarbeariaPorCodigo],
})
export class BarbeariaModule {}
