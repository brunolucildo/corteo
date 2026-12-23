import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';

export function criarDocumentoOpenApi(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Corteo API')
    .setDescription('API da plataforma Corteo.')
    .setVersion('0.0.0')
    .addBearerAuth()
    .build();
  return SwaggerModule.createDocument(app, config);
}
