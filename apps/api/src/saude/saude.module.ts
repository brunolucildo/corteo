import { Module } from '@nestjs/common';
import { SaudeController } from './saude.controller.js';
import { VerificadorSaude } from './verificador-saude.js';

@Module({
  controllers: [SaudeController],
  providers: [VerificadorSaude],
})
export class SaudeModule {}
