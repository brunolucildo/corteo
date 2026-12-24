import { Global, Module } from '@nestjs/common';
import { AgendamentosAfetados } from '../profissionais/index.js';
import { AgendamentosAfetadosPostgres } from './infrastructure/agendamentos-afetados-postgres.js';

/**
 * Implementa a porta de `profissionais` (spec 0014, R15). Global e à parte: não importa
 * `ProfissionaisModule`, então não há ciclo.
 */
@Global()
@Module({
  providers: [
    { provide: AgendamentosAfetados, useFactory: () => new AgendamentosAfetadosPostgres() },
  ],
  exports: [AgendamentosAfetados],
})
export class AgendamentosAfetadosModule {}
