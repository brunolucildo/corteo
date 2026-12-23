import { Module } from '@nestjs/common';
import { ExecutorTransacional } from '../../shared/executor-transacional.js';
import { ConsultarBarbeariaPorCodigo } from './application/consultar-barbearia-por-codigo.js';
import { ConsultarFusoDaBarbearia } from './application/consultar-fuso-da-barbearia.js';
import { FusoDaBarbearia, LeituraBarbearia } from './application/portas.js';
import { FusoDaBarbeariaPostgres } from './infrastructure/fuso-da-barbearia-postgres.js';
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
    { provide: FusoDaBarbearia, useFactory: () => new FusoDaBarbeariaPostgres() },
    {
      provide: ConsultarFusoDaBarbearia,
      useFactory: (fusos: FusoDaBarbearia): ConsultarFusoDaBarbearia =>
        new ConsultarFusoDaBarbearia(fusos),
      inject: [FusoDaBarbearia],
    },
  ],
  exports: [ConsultarBarbeariaPorCodigo, ConsultarFusoDaBarbearia],
})
export class BarbeariaModule {}
