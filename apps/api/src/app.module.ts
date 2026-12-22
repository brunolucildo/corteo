import { Module } from '@nestjs/common';
import { BancoModule } from './infrastructure/banco.module.js';
import { SaudeModule } from './saude/saude.module.js';

@Module({ imports: [BancoModule, SaudeModule] })
export class AppModule {}
