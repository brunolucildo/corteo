import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { BancoModule } from './infrastructure/banco.module.js';
import { LimiteRequisicoesModule } from './infrastructure/limite-requisicoes-postgres.js';
import { EventosModule } from './infrastructure/publicador-eventos-em-processo.js';
import { RelogioModule } from './infrastructure/relogio-sistema.js';
import { TrabalhoSegundoPlanoModule } from './infrastructure/trabalho-segundo-plano-em-processo.js';
import { AgendamentosAfetadosModule, AgendamentosModule } from './modules/agendamentos/index.js';
import { ClientesModule } from './modules/clientes/index.js';
import { IdentidadeAcessoModule } from './modules/identidade-acesso/index.js';
import { ProfissionaisModule } from './modules/profissionais/index.js';
import { ServicosModule } from './modules/servicos/index.js';
import { TempoRealModule } from './modules/tempo-real/index.js';
import { BarbeariaModule } from './nucleo/barbearia/barbearia.module.js';
import { SaudeModule } from './saude/saude.module.js';
import { GuardaAutenticacao, GuardaBarbearia } from './shared/autenticacao/index.js';

@Module({
  imports: [
    RelogioModule,
    BancoModule,
    LimiteRequisicoesModule,
    TrabalhoSegundoPlanoModule,
    EventosModule,
    BarbeariaModule,
    IdentidadeAcessoModule,
    ServicosModule,
    ProfissionaisModule,
    ClientesModule,
    AgendamentosAfetadosModule,
    AgendamentosModule,
    TempoRealModule,
    SaudeModule,
  ],
  // Guardas globais, nesta ordem, ambas negando por padrão: a de autenticação (só `@Publica()` abre) e
  // a de barbearia (só `@Publica()` e `@SemBarbearia()` dispensam `X-Barbearia`; o resto pede `@Papeis`).
  providers: [
    { provide: APP_GUARD, useClass: GuardaAutenticacao },
    { provide: APP_GUARD, useClass: GuardaBarbearia },
  ],
})
export class AppModule {}
