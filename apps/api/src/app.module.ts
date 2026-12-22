import { Module } from '@nestjs/common';
import { BancoModule } from './infrastructure/banco.module.js';
import { BarbeariaModule } from './nucleo/barbearia/barbearia.module.js';
import { SaudeModule } from './saude/saude.module.js';

@Module({ imports: [BancoModule, BarbeariaModule, SaudeModule] })
export class AppModule {}
