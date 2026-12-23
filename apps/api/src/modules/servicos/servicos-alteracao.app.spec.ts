import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import type { Papel } from '../../shared/autenticacao/papel.js';
import { configurarApp } from '../../shared/configurar-app.js';
import type { Categoria, DadosCategoria } from './domain/categoria.js';
import {
  AlteracaoCategoria,
  AlteracaoServico,
  type ResultadoAlteracaoCategoria,
  type ResultadoAlteracaoServico,
} from './domain/repositorios.js';
import type { DadosServico, Servico } from './domain/servico.js';

// Dados FICTÍCIOS. PATCH de serviço e categoria pela API: a guarda, a validação e o mapeamento HTTP são
// os reais; a gravação é um dublê em memória (a integração real está em servicos-alteracao.integration).
const BARBEARIA = '11111111-1111-4111-8111-111111111111';
const CATEGORIA_ATIVA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CATEGORIA_INATIVA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const SERVICO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CATEGORIA = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const AGORA = new Date('2026-12-22T12:00:00.000Z');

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

/** Estado do dublê de gravação; reiniciado antes de cada teste. */
const estado: { servico: Servico; categoria: Categoria } = {
  servico: {} as Servico,
  categoria: {} as Categoria,
};

function reiniciar(): void {
  estado.servico = {
    id: SERVICO,
    nome: 'Corte original',
    descricao: null,
    categoria: { id: CATEGORIA_ATIVA, nome: 'Cabelo' },
    precoCentavos: 3000,
    duracaoMinutos: 30,
    tempoAdicionalMinutos: 0,
    intervaloInicioMinutos: 15,
    ativo: true,
    criadoEm: AGORA,
    atualizadoEm: AGORA,
  };
  estado.categoria = {
    id: CATEGORIA,
    nome: 'Barba original',
    ativa: true,
    criadoEm: AGORA,
    atualizadoEm: AGORA,
  };
}

/** Nome "ocupado" simulado: a unicidade real é do índice; aqui basta provar o mapeamento 409. */
const NOME_OCUPADO = 'nome ocupado';

class AlteracaoServicoFicticia extends AlteracaoServico {
  async alterar(
    _barbeariaId: string,
    id: string,
    alteracao: Partial<DadosServico>,
    agora: Date,
  ): Promise<ResultadoAlteracaoServico> {
    if (id !== SERVICO) return { tipo: 'nao_encontrado' };
    if (alteracao.nome?.toLowerCase() === NOME_OCUPADO) return { tipo: 'nome_duplicado' };
    if (alteracao.categoriaId === CATEGORIA_INATIVA) return { tipo: 'categoria_invalida' };
    const { categoriaId, ...resto } = alteracao;
    const trocouCategoria =
      categoriaId !== undefined && categoriaId !== estado.servico.categoria.id;
    const mudou =
      trocouCategoria ||
      Object.entries(resto).some(
        ([campo, valor]) => estado.servico[campo as keyof Servico] !== valor,
      );
    estado.servico = {
      ...estado.servico,
      ...resto,
      categoria: trocouCategoria ? { id: categoriaId, nome: 'Outra' } : estado.servico.categoria,
      atualizadoEm: mudou ? agora : estado.servico.atualizadoEm,
    };
    return { tipo: 'alterado', servico: estado.servico };
  }
}

class AlteracaoCategoriaFicticia extends AlteracaoCategoria {
  async alterar(
    _barbeariaId: string,
    id: string,
    dados: DadosCategoria,
    agora: Date,
  ): Promise<ResultadoAlteracaoCategoria> {
    if (id !== CATEGORIA) return { tipo: 'nao_encontrada' };
    if (dados.nome.toLowerCase() === NOME_OCUPADO) return { tipo: 'nome_duplicado' };
    estado.categoria = { ...estado.categoria, nome: dados.nome, atualizadoEm: agora };
    return { tipo: 'alterada', categoria: estado.categoria };
  }
}

describe('PATCH de serviços e categorias: HTTP (app, sem Docker)', () => {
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
      .overrideProvider(AlteracaoServico)
      .useValue(new AlteracaoServicoFicticia())
      .overrideProvider(AlteracaoCategoria)
      .useValue(new AlteracaoCategoriaFicticia())
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => reiniciar());

  const admin = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA };
  const cliente = { Authorization: 'Bearer token-cliente', 'X-Barbearia': BARBEARIA };
  const barbeiro = { Authorization: 'Bearer token-barbeiro', 'X-Barbearia': BARBEARIA };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());
  const patchServico = (corpo: unknown, cabecalhos = admin, id = SERVICO) =>
    http()
      .patch(`/v1/servicos/${id}`)
      .set(cabecalhos)
      .send(corpo as object);
  const patchCategoria = (corpo: unknown, cabecalhos = admin, id = CATEGORIA) =>
    http()
      .patch(`/v1/categorias-servico/${id}`)
      .set(cabecalhos)
      .send(corpo as object);

  describe('401 e 403', () => {
    it('sem token é 401 e o estado não muda', async () => {
      const r = await http()
        .patch(`/v1/servicos/${SERVICO}`)
        .set('X-Barbearia', BARBEARIA)
        .send({ precoCentavos: 1 });
      expect(r.status).toBe(401);
      expect(estado.servico.precoCentavos).toBe(3000);
    });

    it('cliente e barbeiro não alteram serviço nem categoria (403)', async () => {
      for (const cabecalhos of [cliente, barbeiro]) {
        expect((await patchServico({ precoCentavos: 1 }, cabecalhos)).status).toBe(403);
        expect((await patchCategoria({ nome: 'Nova' }, cabecalhos)).status).toBe(403);
      }
      expect(estado.servico.precoCentavos).toBe(3000);
      expect(estado.categoria.nome).toBe('Barba original');
    });
  });

  describe('400: corpo sem campo, null e valores inválidos', () => {
    it('sem X-Barbearia é 400', async () => {
      const r = await http()
        .patch(`/v1/servicos/${SERVICO}`)
        .set('Authorization', 'Bearer token-admin')
        .send({ precoCentavos: 1 });
      expect(r.status).toBe(400);
    });

    it('corpo vazio ou sem nenhum campo conhecido é 400', async () => {
      for (const corpo of [{}, { campoDesconhecido: 1 }]) {
        const r = await patchServico(corpo);
        expect(r.status).toBe(400);
      }
      expect((await patchCategoria({})).status).toBe(400);
      expect((await patchCategoria({ campoDesconhecido: 1 })).status).toBe(400);
    });

    it('null só é aceito em descricao: nos demais campos é 400 no campo certo', async () => {
      const r = await patchServico({ descricao: null });
      expect(r.status).toBe(200);
      expect((r.body as { descricao: unknown }).descricao).toBeNull();

      for (const campo of [
        'nome',
        'categoriaId',
        'precoCentavos',
        'duracaoMinutos',
        'tempoAdicionalMinutos',
      ]) {
        const r2 = await patchServico({ [campo]: null });
        expect(r2.status, campo).toBe(400);
        expect(
          (r2.body as { erros: { campo: string }[] }).erros.map((e) => e.campo),
          campo,
        ).toEqual([campo]);
      }
      expect((await patchCategoria({ nome: null })).status).toBe(400);
    });

    it('preço decimal, texto e duração acima do teto são 400 e nada é gravado', async () => {
      for (const corpo of [
        { precoCentavos: 45.5 },
        { precoCentavos: '4500' },
        { duracaoMinutos: 1441 },
        { tempoAdicionalMinutos: -1 },
      ]) {
        expect((await patchServico(corpo)).status).toBe(400);
      }
      expect(estado.servico.precoCentavos).toBe(3000);
      expect(estado.servico.duracaoMinutos).toBe(30);
    });

    it('categoria inativa ou de outra barbearia ao trocar é 400 no campo categoriaId', async () => {
      const r = await patchServico({ categoriaId: CATEGORIA_INATIVA });
      expect(r.status).toBe(400);
      expect((r.body as { erros: { campo: string }[] }).erros).toEqual([
        { campo: 'categoriaId', mensagem: 'Escolha uma categoria ativa.' },
      ]);
    });
  });

  describe('intervalo de início (spec 0012)', () => {
    it('grava 60; só ele inválido é 422 no campo; com outro inválido é 400 com os dois', async () => {
      const ok = await patchServico({ intervaloInicioMinutos: 60 });
      expect(ok.status).toBe(200);
      expect((ok.body as { intervaloInicioMinutos: number }).intervaloInicioMinutos).toBe(60);
      for (const intervaloInicioMinutos of [0, -1, 1.5, '30', null]) {
        const r = await patchServico({ intervaloInicioMinutos });
        expect(r.status).toBe(422);
        expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toEqual([
          'intervaloInicioMinutos',
        ]);
      }
      const misto = await patchServico({ intervaloInicioMinutos: 0, precoCentavos: -1 });
      expect(misto.status).toBe(400);
      expect((misto.body as { erros: unknown[] }).erros).toHaveLength(2);
      expect((await patchServico({ intervaloInicioMinutos: 30 }, barbeiro)).status).toBe(403);
      expect(estado.servico.intervaloInicioMinutos).toBe(60);
    });
  });

  describe('404 e 409', () => {
    it('id malformado ou inexistente é 404 nas duas rotas', async () => {
      expect((await patchServico({ precoCentavos: 1 }, admin, 'nao-e-uuid')).status).toBe(404);
      expect((await patchServico({ precoCentavos: 1 }, admin, INEXISTENTE)).status).toBe(404);
      expect((await patchCategoria({ nome: 'X' }, admin, 'nao-e-uuid')).status).toBe(404);
      expect((await patchCategoria({ nome: 'X' }, admin, INEXISTENTE)).status).toBe(404);
    });

    it('nome já usado em serviço é 409 no campo nome, com caixa diferente', async () => {
      const r = await patchServico({ nome: 'NOME OCUPADO' });
      expect(r.status).toBe(409);
      expect((r.body as { erros: { campo: string }[] }).erros).toEqual([
        { campo: 'nome', mensagem: 'Já existe um serviço ativo com este nome.' },
      ]);
    });

    it('nome já usado em categoria é 409 com a mensagem da categoria', async () => {
      const r = await patchCategoria({ nome: 'Nome Ocupado' });
      expect(r.status).toBe(409);
      expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toEqual([
        'nome',
      ]);
    });
  });

  describe('200: caminho feliz e sem mudança', () => {
    it('altera só os campos enviados e devolve o estado atual', async () => {
      const r = await patchServico({ precoCentavos: 4500 });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({
        precoCentavos: 4500,
        nome: 'Corte original',
        duracaoMinutos: 30,
      });
      expect(r.headers['cache-control']).toBe('no-store');
    });

    it('categoria: renomear devolve 200 com o nome novo', async () => {
      const r = await patchCategoria({ nome: 'Barbas e bigodes' });
      expect(r.status).toBe(200);
      expect(r.body).toMatchObject({ nome: 'Barbas e bigodes', ativa: true });
    });

    it('enviar o valor atual devolve 200 sem tocar em atualizadoEm', async () => {
      const r = await patchServico({ nome: 'Corte original' });
      expect(r.status).toBe(200);
      expect((r.body as { atualizadoEm: string }).atualizadoEm).toBe(AGORA.toISOString());
    });
  });
});
