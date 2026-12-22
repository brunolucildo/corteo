import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configurarApp } from './shared/configurar-app.js';

async function iniciar(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configurarApp(app);
  const porta = Number(process.env['PORT'] ?? 3000);
  await app.listen(porta);
}

void iniciar();
