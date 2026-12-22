import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BancoModule } from './infrastructure/banco.module.js';
import { LimiteRequisicoesModule } from './infrastructure/limite-requisicoes-postgres.js';
import { RelogioModule } from './infrastructure/relogio-sistema.js';
import { TrabalhoSegundoPlanoModule } from './infrastructure/trabalho-segundo-plano-em-processo.js';
import { IdentidadeAcessoModule } from './modules/identidade-acesso/index.js';
import { BarbeariaModule } from './nucleo/barbearia/barbearia.module.js';
import { SaudeModule } from './saude/saude.module.js';
import { GuardaAutenticacao } from './shared/autenticacao/index.js';

@Module({
  imports: [
    RelogioModule,
    BancoModule,
    LimiteRequisicoesModule,
    TrabalhoSegundoPlanoModule,
    BarbeariaModule,
    IdentidadeAcessoModule,
    SaudeModule,
  ],
  // Guarda global: nega por padrão; rotas abertas declaram `@Publica()`.
  providers: [{ provide: APP_GUARD, useClass: GuardaAutenticacao }],
})
export class AppModule {}
