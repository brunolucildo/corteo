import 'reflect-metadata';
import type { INestApplicationContext } from '@nestjs/common';
import { Controller, Get } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { LimiteMemoria } from '../../../test/limite-memoria.js';
import { RelogioFixo } from '../../../test/relogio-fixo.js';
import {
  RepositorioContaMemoria,
  RepositorioSessaoMemoria,
} from '../../../test/repositorios-memoria.js';
import { auditarMarcacoes, enumerarRotas } from '../../../test/verificar-marcacoes.js';
import { AppModule } from '../../app.module.js';
import { HashSenha } from '../../modules/identidade-acesso/application/portas.js';
import {
  RepositorioConta,
  RepositorioSessao,
} from '../../modules/identidade-acesso/domain/repositorios.js';
import { HashSenhaArgon2 } from '../../modules/identidade-acesso/infrastructure/hash-senha-argon2.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { LimiteRequisicoes } from '../limite-requisicoes.js';
import { Relogio } from '../relogio.js';
import { Papeis, SemBarbearia } from './marcacoes-barbearia.js';
import { Publica } from './publica.js';

// Controllers FICTÍCIOS: provam que o verificador acusa a falta e o excesso de marcação.
@Controller('ficticio-sem-marcacao')
class ControllerSemMarcacao {
  @Get()
  listar(): void {}
}

@Controller('ficticio-duas-marcacoes')
@Papeis('administrador')
class ControllerDuasMarcacoes {
  @SemBarbearia()
  @Get()
  listar(): void {}
}

@Controller('ficticio-marcacao-na-classe')
@Publica()
class ControllerMarcadoNaClasse {
  @Get()
  listar(): void {}
}

describe('marcação obrigatória das rotas (app, sem Docker)', () => {
  const ambienteAnterior = { ...process.env };

  beforeAll(() => {
    process.env['JWT_SEGREDO'] = 'segredo-jwt-ficticio-de-teste-com-mais-de-32-bytes';
    process.env['WEB_ORIGEM'] = 'http://127.0.0.1:3200';
  });

  afterAll(() => {
    for (const chave of ['JWT_SEGREDO', 'WEB_ORIGEM']) {
      const antes = ambienteAnterior[chave];
      if (antes === undefined) delete process.env[chave];
      else process.env[chave] = antes;
    }
  });

  async function compilarApp(): Promise<INestApplicationContext> {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(RepositorioConta)
      .useValue(new RepositorioContaMemoria())
      .overrideProvider(RepositorioSessao)
      .useValue(new RepositorioSessaoMemoria())
      .overrideProvider(Relogio)
      .useValue(new RelogioFixo())
      .overrideProvider(LimiteRequisicoes)
      .useValue(new LimiteMemoria())
      .overrideProvider(HashSenha)
      .useValue(new HashSenhaArgon2({ memoriaKiB: 64, iteracoes: 1, paralelismo: 1 }))
      .compile();
    return modulo;
  }

  it('toda rota da aplicação real tem exatamente uma marcação', async () => {
    const contexto = await compilarApp();
    try {
      const rotas = enumerarRotas(contexto);
      // Garante que a enumeração viu as rotas reais (não passou em branco).
      const nomes = rotas.map((r) => r.nome);
      expect(nomes).toEqual(
        expect.arrayContaining([
          'AcessosController.listar',
          'AutenticacaoController.fazerLogin',
          'AutenticacaoController.conta',
          'AutenticacaoController.sessoes',
          'SaudeController.obter',
        ]),
      );
      expect(rotas.length).toBeGreaterThanOrEqual(10);
      expect(auditarMarcacoes(contexto)).toEqual([]);
    } finally {
      await contexto.close();
    }
  });

  it('GET /v1/acessos tem exatamente uma marcação (contagem; o papel exigido é provado no acessos.app.spec.ts)', async () => {
    const contexto = await compilarApp();
    try {
      const acessos = enumerarRotas(contexto).find((r) => r.nome === 'AcessosController.listar');
      expect(acessos).toEqual({ nome: 'AcessosController.listar', marcacoes: 1 });
    } finally {
      await contexto.close();
    }
  });

  it('acusa um controller fictício sem marcação', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ControllerSemMarcacao],
    }).compile();
    try {
      expect(auditarMarcacoes(modulo)).toEqual([
        {
          rota: 'ControllerSemMarcacao.listar',
          problema: expect.stringContaining('sem marcação'),
        },
      ]);
    } finally {
      await modulo.close();
    }
  });

  it('acusa um controller fictício com duas marcações (classe + handler)', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ControllerDuasMarcacoes],
    }).compile();
    try {
      expect(auditarMarcacoes(modulo)).toEqual([
        {
          rota: 'ControllerDuasMarcacoes.listar',
          problema: '2 marcações (exige exatamente uma)',
        },
      ]);
    } finally {
      await modulo.close();
    }
  });

  it('aceita uma única marcação na classe (vale para o handler)', async () => {
    const modulo = await Test.createTestingModule({
      controllers: [ControllerMarcadoNaClasse],
    }).compile();
    try {
      expect(enumerarRotas(modulo)).toEqual([
        { nome: 'ControllerMarcadoNaClasse.listar', marcacoes: 1 },
      ]);
      expect(auditarMarcacoes(modulo)).toEqual([]);
    } finally {
      await modulo.close();
    }
  });
});
