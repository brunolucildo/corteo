import { Global, Module } from '@nestjs/common';
import { Relogio } from '../shared/relogio.js';

export class RelogioSistema extends Relogio {
  agora(): Date {
    return new Date();
  }
}

@Global()
@Module({
  providers: [{ provide: Relogio, useClass: RelogioSistema }],
  exports: [Relogio],
})
export class RelogioModule {}
