import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { configurarApp } from '../shared/configurar-app.js';
import { criarDocumentoOpenApi } from './documento.js';

/**
 * Escreve o OpenAPI em disco sem subir servidor e sem conectar ao banco:
 * `NestFactory.create` não escuta porta e o pool do Postgres conecta só na primeira consulta.
 */
async function gerar(): Promise<void> {
  const destino = resolve(process.argv[2] ?? 'openapi.json');
  // Garante que nenhuma conexão real seja sequer configurada durante a geração.
  delete process.env['DATABASE_URL'];
  const app = await NestFactory.create(AppModule, { logger: false });
  configurarApp(app);
  const documento = criarDocumentoOpenApi(app);
  await mkdir(dirname(destino), { recursive: true });
  await writeFile(destino, `${JSON.stringify(documento, null, 2)}\n`, 'utf8');
  await app.close();
}

void gerar();
