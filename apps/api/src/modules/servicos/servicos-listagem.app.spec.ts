import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import type { Papel } from '../../shared/autenticacao/papel.js';
import { configurarApp } from '../../shared/configurar-app.js';
import type { Categoria } from './domain/categoria.js';
import {
  RepositorioCategoria,
  RepositorioServico,
  type ConsultaCategorias,
  type ConsultaServicos,
  type Pagina,
} from './domain/repositorios.js';
import type { Servico } from './domain/servico.js';

// Dados FICTÍCIOS. Regras de listagem na borda HTTP (spec 0006, fatia 4). Os repositórios são dublês que
// devolvem página vazia: as recusas testadas acontecem antes da consulta. A consulta real está na integração.
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const CONTAS: Record<string, string> = {
  'token-admin': 'conta-admin',
  'token-cliente': 'conta-cliente',
  'token-barbeiro': 'conta-barbeiro',
};
const PAPEIS: Record<string, Papel> = {
  'conta-admin': 'administrador',
  'conta-cliente': 'cliente',
  'conta-barbeiro': 'barbeiro',
};

class ServicosVazios extends RepositorioServico {
  criar(): Promise<never> {
    return Promise.reject(new Error('nao_usado_nesta_suite'));
  }
  buscarPorId(): Promise<Servico | undefined> {
    return Promise.resolve(undefined);
  }
  listarAtivos(_barbeariaId: string, _consulta: ConsultaServicos): Promise<Pagina<Servico>> {
    return Promise.resolve({ itens: [], total: 0 });
  }
}

class CategoriasVazias extends RepositorioCategoria {
  criar(): Promise<never> {
    return Promise.reject(new Error('nao_usado_nesta_suite'));
  }
  buscarPorId(): Promise<Categoria | undefined> {
    return Promise.resolve(undefined);
  }
  listarAtivas(_barbeariaId: string, _consulta: ConsultaCategorias): Promise<Pagina<Categoria>> {
    return Promise.resolve({ itens: [], total: 0 });
  }
}

describe('listagem de serviços e categorias: regras HTTP (app, sem Docker)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({
        verificar: async (token: string) => {
          const contaId = CONTAS[token];
          return contaId
            ? { contaId, sessaoId: 'sessao-ficticia', expiraEm: new Date('2999-01-01') }
            : undefined;
        },
      })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async (contaId: string, barbeariaId: string) => {
          const papel = PAPEIS[contaId];
          return papel ? { vinculoId: `v-${contaId}`, barbeariaId, papel } : undefined;
        },
      })
      .overrideProvider(RepositorioServico)
      .useValue(new ServicosVazios())
      .overrideProvider(RepositorioCategoria)
      .useValue(new CategoriasVazias())
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  const admin = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA };
  const cliente = { Authorization: 'Bearer token-cliente', 'X-Barbearia': BARBEARIA };
  const barbeiro = { Authorization: 'Bearer token-barbeiro', 'X-Barbearia': BARBEARIA };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  /** Listagem de serviços; `query` já vem com `?` ou vazio. */
  const servicos = (query: string, cabecalhos = cliente) =>
    http().get(`/v1/servicos${query}`).set(cabecalhos);
  const categorias = (query: string, cabecalhos = cliente) =>
    http().get(`/v1/categorias-servico${query}`).set(cabecalhos);

  it('caminho feliz: cliente lista a primeira página padrão, sem cache', async () => {
    const r = await servicos('?busca=corte&ordenar=-precoCentavos');
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ itens: [], pagina: 1, tamanho: 20, total: 0 });
    expect(r.headers['cache-control']).toBe('no-store');
  });

  describe('400: paginação', () => {
    it('tamanho acima de 100 (101) e tamanho 0 são 400, nos dois recursos', async () => {
      for (const query of ['?tamanho=101', '?tamanho=0', '?pagina=0']) {
        expect((await servicos(query)).status, `servicos ${query}`).toBe(400);
        expect((await categorias(query)).status, `categorias ${query}`).toBe(400);
      }
    });

    it('tamanho=100 é aceito (limite exato)', async () => {
      expect((await servicos('?tamanho=100')).status).toBe(200);
    });

    it('parâmetro repetido é 400 (pagina, tamanho, busca, estado, ordenar)', async () => {
      for (const query of [
        '?pagina=1&pagina=2',
        '?tamanho=5&tamanho=5',
        '?busca=a&busca=b',
        '?estado=ativos&estado=todos',
        '?ordenar=nome&ordenar=nome',
        '?categoriaId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa&categoriaId=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      ]) {
        expect((await servicos(query)).status, query).toBe(400);
      }
      expect((await categorias('?busca=a&busca=b')).status).toBe(400);
    });

    it('busca acima de 120 caracteres ou com controle é 400 no campo busca', async () => {
      const longa = 'a'.repeat(121);
      const r = await servicos(`?busca=${longa}`);
      expect(r.status).toBe(400);
      expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toContain(
        'busca',
      );
      expect((await servicos('?busca=a%00b')).status).toBe(400);
    });

    it('categoriaId malformado é 400 no campo categoriaId', async () => {
      const r = await servicos('?categoriaId=nao-e-uuid');
      expect(r.status).toBe(400);
      expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toEqual([
        'categoriaId',
      ]);
    });
  });

  describe('400: ordenação e estado', () => {
    it('ordenar fora da lista permitida é 400 (serviço e categoria)', async () => {
      expect((await servicos('?ordenar=ativo')).status).toBe(400);
      expect((await servicos('?ordenar=-criadoEm')).status).toBe(400);
      expect((await servicos('?ordenar=--nome')).status).toBe(400);
      expect((await categorias('?ordenar=precoCentavos')).status).toBe(400);
    });

    it('ordenação permitida, com ou sem sinal de descendente, é 200', async () => {
      expect((await servicos('?ordenar=-precoCentavos')).status).toBe(200);
      expect((await servicos('?ordenar=duracaoMinutos')).status).toBe(200);
      expect((await categorias('?ordenar=-atualizadoEm')).status).toBe(200);
    });

    it('estado desconhecido é 400 no campo estado', async () => {
      const r = await servicos('?estado=arquivados', admin);
      expect(r.status).toBe(400);
      expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toEqual([
        'estado',
      ]);
    });
  });

  describe('403: estado diferente de ativos sem ser administrador', () => {
    it('cliente e barbeiro pedem inativos ou todos: 403, nos dois recursos', async () => {
      for (const estado of ['inativos', 'todos']) {
        for (const cabecalhos of [cliente, barbeiro]) {
          expect((await servicos(`?estado=${estado}`, cabecalhos)).status, estado).toBe(403);
          expect((await categorias(`?estado=${estado}`, cabecalhos)).status, estado).toBe(403);
        }
      }
    });

    it('estado=ativos explícito é aceito para qualquer vínculo', async () => {
      expect((await servicos('?estado=ativos', cliente)).status).toBe(200);
      expect((await servicos('?estado=ativos', barbeiro)).status).toBe(200);
    });

    it('administrador pede inativos e todos: 200', async () => {
      expect((await servicos('?estado=inativos', admin)).status).toBe(200);
      expect((await servicos('?estado=todos', admin)).status).toBe(200);
      expect((await categorias('?estado=todos', admin)).status).toBe(200);
    });

    it('a recusa por estado acontece mesmo com a paginação correta', async () => {
      expect((await servicos('?estado=inativos&pagina=1&tamanho=10', cliente)).status).toBe(403);
    });
  });
});
