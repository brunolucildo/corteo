// Verificação de marcação de rotas (spec 0005, R4): TODA rota precisa de EXATAMENTE uma marcação entre
// `@Publica()`, `@SemBarbearia()` e `@Papeis(...)`, somando a marcação do handler e a da classe.
// Enumera os controllers pelo `ModulesContainer` do Nest; o verificador é reutilizado pelo teste do
// app real e pelo teste com controllers fictícios (que prova que ele acusa a falta e o excesso).
import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { MetadataScanner, ModulesContainer } from '@nestjs/core';
import {
  CHAVE_PAPEIS,
  CHAVE_ROTA_SEM_BARBEARIA,
} from '../src/shared/autenticacao/marcacoes-barbearia.js';
import { CHAVE_ROTA_PUBLICA } from '../src/shared/autenticacao/publica.js';

const CHAVES_MARCACAO = [CHAVE_ROTA_PUBLICA, CHAVE_ROTA_SEM_BARBEARIA, CHAVE_PAPEIS] as const;

export interface RotaEnumerada {
  /** `Controller.metodo`, só para o relatório. */
  nome: string;
  /** Quantas marcações valem para a rota, somando handler e classe. */
  marcacoes: number;
}

export interface ProblemaMarcacao {
  rota: string;
  problema: string;
}

/** Lista todas as rotas (handlers com `@Get`, `@Post`, ...) de todos os módulos do contexto. */
export function enumerarRotas(contexto: INestApplicationContext): RotaEnumerada[] {
  const modulos = contexto.get(ModulesContainer);
  const varredor = new MetadataScanner();
  const rotas: RotaEnumerada[] = [];
  for (const modulo of modulos.values()) {
    for (const wrapper of modulo.controllers.values()) {
      const classe = wrapper.metatype;
      if (!classe) continue;
      const proto = classe.prototype as Record<string, unknown>;
      for (const metodo of varredor.getAllMethodNames(proto)) {
        const handler = proto[metodo] as object;
        if (Reflect.getMetadata(METHOD_METADATA, handler) === undefined) continue;
        if (Reflect.getMetadata(PATH_METADATA, handler) === undefined) continue;
        const marcacoes = CHAVES_MARCACAO.reduce(
          (total, chave) =>
            total +
            [handler, classe].filter((alvo) => Reflect.getMetadata(chave, alvo) !== undefined)
              .length,
          0,
        );
        rotas.push({ nome: `${classe.name}.${metodo}`, marcacoes });
      }
    }
  }
  return rotas;
}

/** Devolve um problema por rota sem exatamente uma marcação. Lista vazia = toda rota marcada. */
export function auditarMarcacoes(contexto: INestApplicationContext): ProblemaMarcacao[] {
  return enumerarRotas(contexto)
    .filter((rota) => rota.marcacoes !== 1)
    .map((rota) => ({
      rota: rota.nome,
      problema:
        rota.marcacoes === 0
          ? 'sem marcação (exige @Publica(), @SemBarbearia() ou @Papeis(...))'
          : `${rota.marcacoes} marcações (exige exatamente uma)`,
    }));
}
