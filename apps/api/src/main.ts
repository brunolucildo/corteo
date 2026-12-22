import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarApp } from './shared/configurar-app.js';
import { validarSegredos } from './shared/configuracao.js';

async function iniciar(): Promise<void> {
  // Segredos faltando ou curtos derrubam o processo antes de aceitar qualquer requisição.
  validarSegredos(process.env);
  const app = await NestFactory.create(AppModule);
  configurarApp(app);
  const porta = Number(process.env['PORT'] ?? 3000);
  await app.listen(porta);
}

void iniciar();
