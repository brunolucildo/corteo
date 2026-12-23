import { randomUUID } from 'node:crypto';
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
import type { Paginacao } from '../../shared/paginacao.js';
import type { Categoria, DadosCategoria } from './domain/categoria.js';
import {
  RepositorioCategoria,
  RepositorioServico,
  type Pagina,
  type ResultadoCriacaoCategoria,
  type ResultadoCriacaoServico,
} from './domain/repositorios.js';
import type { DadosServico, Servico } from './domain/servico.js';

// Dados FICTÍCIOS. Repositórios em memória; a guarda, a validação e o mapeamento HTTP são os reais.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const CATEGORIA_ATIVA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CATEGORIA_INATIVA = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CATEGORIA_DE_B = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SERVICO_ATIVO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SERVICO_INATIVO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CONTA_ADMIN = 'conta-admin-ficticia';
const CONTA_CLIENTE = 'conta-cliente-ficticia';
const CONTA_BARBEIRO = 'conta-barbeiro-ficticia';
const CONTA_SEM_VINCULO = 'conta-sem-vinculo-ficticia';
const CORPO_SERVICO = {
  categoriaId: CATEGORIA_ATIVA,
  nome: 'Corte masculino',
  descricao: 'Corte com tesoura e máquina.',
  precoCentavos: 4500,
  duracaoMinutos: 30,
  tempoAdicionalMinutos: 5,
};

interface LinhaCategoria extends Categoria {
  barbearia: string;
}
interface LinhaServico extends Servico {
  barbearia: string;
}

/** Estado compartilhado pelos dois repositórios em memória. */
class Armazem {
  categorias: LinhaCategoria[] = [];
  servicos: LinhaServico[] = [];
  reiniciar(): void {
    this.categorias = [
      categoriaFicticia(CATEGORIA_ATIVA, 'Cabelo', true, BARBEARIA_A),
      categoriaFicticia(CATEGORIA_INATIVA, 'Antiga', false, BARBEARIA_A),
      categoriaFicticia(CATEGORIA_DE_B, 'Categoria de B', true, BARBEARIA_B),
    ];
    this.servicos = [
      servicoFicticio(SERVICO_ATIVO, 'Barba', true, BARBEARIA_A),
      servicoFicticio(SERVICO_INATIVO, 'Sobrancelha antiga', false, BARBEARIA_A),
    ];
  }
}

function categoriaFicticia(
  id: string,
  nome: string,
  ativa: boolean,
  barbearia: string,
): LinhaCategoria {
  const agora = new Date('2026-12-22T12:00:00.000Z');
  return { barbearia, id, nome, ativa, criadoEm: agora, atualizadoEm: agora };
}

function servicoFicticio(
  id: string,
  nome: string,
  ativo: boolean,
  barbearia: string,
): LinhaServico {
  const agora = new Date('2026-12-22T12:00:00.000Z');
  return {
    barbearia,
    id,
    nome,
    descricao: null,
    categoria: { id: CATEGORIA_ATIVA, nome: 'Cabelo' },
    precoCentavos: 3000,
    duracaoMinutos: 20,
    tempoAdicionalMinutos: 0,
    intervaloInicioMinutos: 15,
    ativo,
    criadoEm: agora,
    atualizadoEm: agora,
  };
}

const minusculo = (texto: string): string => texto.toLowerCase();

function paginar<T>(itens: T[], { pagina, tamanho }: Paginacao): Pagina<T> {
  return { itens: itens.slice((pagina - 1) * tamanho, pagina * tamanho), total: itens.length };
}

class RepositorioCategoriaFicticio extends RepositorioCategoria {
  constructor(private readonly armazem: Armazem) {
    super();
  }

  async criar(
    barbeariaId: string,
    dados: DadosCategoria,
    agora: Date,
  ): Promise<ResultadoCriacaoCategoria> {
    const duplicada = this.armazem.categorias.some(
      (c) => c.barbearia === barbeariaId && c.ativa && minusculo(c.nome) === minusculo(dados.nome),
    );
    if (duplicada) return { tipo: 'nome_duplicado' };
    const linha: LinhaCategoria = {
      barbearia: barbeariaId,
      id: randomUUID(),
      nome: dados.nome,
      ativa: true,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    this.armazem.categorias.push(linha);
    return { tipo: 'criada', categoria: paraCategoria(linha) };
  }

  async buscarPorId(barbeariaId: string, id: string): Promise<Categoria | undefined> {
    const linha = this.armazem.categorias.find((c) => c.barbearia === barbeariaId && c.id === id);
    return linha && paraCategoria(linha);
  }

  async listarAtivas(barbeariaId: string, paginacao: Paginacao): Promise<Pagina<Categoria>> {
    const ativas = this.armazem.categorias
      .filter((c) => c.barbearia === barbeariaId && c.ativa)
      .map(paraCategoria);
    return paginar(ativas, paginacao);
  }
}

class RepositorioServicoFicticio extends RepositorioServico {
  constructor(private readonly armazem: Armazem) {
    super();
  }

  async criar(
    barbeariaId: string,
    dados: DadosServico,
    agora: Date,
  ): Promise<ResultadoCriacaoServico> {
    const categoria = this.armazem.categorias.find(
      (c) => c.barbearia === barbeariaId && c.id === dados.categoriaId && c.ativa,
    );
    if (!categoria) return { tipo: 'categoria_invalida' };
    const duplicado = this.armazem.servicos.some(
      (s) => s.barbearia === barbeariaId && s.ativo && minusculo(s.nome) === minusculo(dados.nome),
    );
    if (duplicado) return { tipo: 'nome_duplicado' };
    const linha: LinhaServico = {
      barbearia: barbeariaId,
      id: randomUUID(),
      nome: dados.nome,
      descricao: dados.descricao,
      categoria: { id: categoria.id, nome: categoria.nome },
      precoCentavos: dados.precoCentavos,
      duracaoMinutos: dados.duracaoMinutos,
      tempoAdicionalMinutos: dados.tempoAdicionalMinutos,
      intervaloInicioMinutos: dados.intervaloInicioMinutos,
      ativo: true,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    this.armazem.servicos.push(linha);
    return { tipo: 'criado', servico: paraServico(linha) };
  }

  async buscarPorId(barbeariaId: string, id: string): Promise<Servico | undefined> {
    const linha = this.armazem.servicos.find((s) => s.barbearia === barbeariaId && s.id === id);
    return linha && paraServico(linha);
  }

  async listarAtivos(barbeariaId: string, paginacao: Paginacao): Promise<Pagina<Servico>> {
    const ativos = this.armazem.servicos
      .filter((s) => s.barbearia === barbeariaId && s.ativo)
      .map(paraServico);
    return paginar(ativos, paginacao);
  }
}

function paraCategoria(linha: LinhaCategoria): Categoria {
  return {
    id: linha.id,
    nome: linha.nome,
    ativa: linha.ativa,
    criadoEm: linha.criadoEm,
    atualizadoEm: linha.atualizadoEm,
  };
}

function paraServico(linha: LinhaServico): Servico {
  return {
    id: linha.id,
    nome: linha.nome,
    descricao: linha.descricao,
    categoria: linha.categoria,
    precoCentavos: linha.precoCentavos,
    duracaoMinutos: linha.duracaoMinutos,
    tempoAdicionalMinutos: linha.tempoAdicionalMinutos,
    intervaloInicioMinutos: linha.intervaloInicioMinutos,
    ativo: linha.ativo,
    criadoEm: linha.criadoEm,
    atualizadoEm: linha.atualizadoEm,
  };
}

/** Token → conta; (conta, barbearia) → papel. Sem vínculo, a guarda responde 403. */
const CONTAS: Record<string, string> = {
  'token-admin': CONTA_ADMIN,
  'token-cliente': CONTA_CLIENTE,
  'token-barbeiro': CONTA_BARBEIRO,
  'token-sem-vinculo': CONTA_SEM_VINCULO,
};
const PAPEIS: Record<string, Papel> = {
  [`${CONTA_ADMIN}|${BARBEARIA_A}`]: 'administrador',
  [`${CONTA_CLIENTE}|${BARBEARIA_A}`]: 'cliente',
  [`${CONTA_BARBEIRO}|${BARBEARIA_A}`]: 'barbeiro',
};

describe('serviços e categorias: HTTP (app, sem Docker)', () => {
  let app: INestApplication;
  const armazem = new Armazem();

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(VerificadorAcesso)
      .useValue({
        verificar: async (token: string) => {
          const contaId = CONTAS[token.replace(/^Bearer /, '')];
          return contaId
            ? { contaId, sessaoId: 'sessao-ficticia', expiraEm: new Date('2999-01-01') }
            : undefined;
        },
      })
      .overrideProvider(ResolvedorVinculo)
      .useValue({
        resolver: async (contaId: string, barbeariaId: string) => {
          const papel = PAPEIS[`${contaId}|${barbeariaId}`];
          return papel ? { vinculoId: `v-${contaId}`, barbeariaId, papel } : undefined;
        },
      })
      .overrideProvider(RepositorioCategoria)
      .useValue(new RepositorioCategoriaFicticio(armazem))
      .overrideProvider(RepositorioServico)
      .useValue(new RepositorioServicoFicticio(armazem))
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    armazem.reiniciar();
  });

  const admin = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA_A };
  const cliente = { Authorization: 'Bearer token-cliente', 'X-Barbearia': BARBEARIA_A };
  const barbeiro = { Authorization: 'Bearer token-barbeiro', 'X-Barbearia': BARBEARIA_A };
  const semVinculo = { Authorization: 'Bearer token-sem-vinculo', 'X-Barbearia': BARBEARIA_A };
  const http = (): ReturnType<typeof request> => request(app.getHttpServer());

  describe('401: sem token válido', () => {
    it('listar, consultar e criar exigem token', async () => {
      expect((await http().get('/v1/servicos').set('X-Barbearia', BARBEARIA_A)).status).toBe(401);
      expect(
        (await http().get(`/v1/servicos/${SERVICO_ATIVO}`).set('X-Barbearia', BARBEARIA_A)).status,
      ).toBe(401);
      expect(
        (await http().post('/v1/servicos').set('X-Barbearia', BARBEARIA_A).send(CORPO_SERVICO))
          .status,
      ).toBe(401);
      expect(
        (await http().get('/v1/categorias-servico').set('X-Barbearia', BARBEARIA_A)).status,
      ).toBe(401);
    });

    it('token inválido é 401', async () => {
      const r = await http()
        .get('/v1/servicos')
        .set({ Authorization: 'Bearer token-falso', 'X-Barbearia': BARBEARIA_A });
      expect(r.status).toBe(401);
    });
  });

  describe('400: cabeçalho, campos e paginação', () => {
    it('sem X-Barbearia ou com valor que não é UUID é 400', async () => {
      const semCabecalho = await http()
        .get('/v1/servicos')
        .set('Authorization', 'Bearer token-admin');
      expect(semCabecalho.status).toBe(400);
      const naoUuid = await http()
        .get('/v1/servicos')
        .set({ Authorization: 'Bearer token-admin', 'X-Barbearia': 'nao-e-uuid' });
      expect(naoUuid.status).toBe(400);
    });

    it('criar serviço com campos inválidos devolve todos os campos recusados', async () => {
      const r = await http()
        .post('/v1/servicos')
        .set(admin)
        .send({ ...CORPO_SERVICO, precoCentavos: -1, duracaoMinutos: 0, nome: '   ' });
      expect(r.status).toBe(400);
      const campos = (r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo);
      expect(campos).toEqual(expect.arrayContaining(['precoCentavos', 'duracaoMinutos', 'nome']));
    });

    it('preço decimal, texto e duração acima do teto são 400', async () => {
      for (const corpo of [
        { precoCentavos: 45.5 },
        { precoCentavos: '4500' },
        { duracaoMinutos: 1441 },
        { tempoAdicionalMinutos: -1 },
      ]) {
        const r = await http()
          .post('/v1/servicos')
          .set(admin)
          .send({ ...CORPO_SERVICO, ...corpo });
        expect(r.status).toBe(400);
      }
    });

    it('categoriaId malformado, inexistente, de outra barbearia ou inativa é 400 no campo categoriaId', async () => {
      for (const categoriaId of [
        'nao-e-uuid',
        '99999999-9999-4999-8999-999999999999',
        CATEGORIA_DE_B,
        CATEGORIA_INATIVA,
      ]) {
        const r = await http()
          .post('/v1/servicos')
          .set(admin)
          .send({ ...CORPO_SERVICO, categoriaId });
        expect(r.status).toBe(400);
        expect((r.body as { erros: { campo: string }[] }).erros).toEqual([
          { campo: 'categoriaId', mensagem: 'Escolha uma categoria ativa.' },
        ]);
      }
    });

    it('criar categoria sem nome é 400 no campo nome', async () => {
      const r = await http().post('/v1/categorias-servico').set(admin).send({ nome: '' });
      expect(r.status).toBe(400);
      expect((r.body as { erros: { campo: string }[] }).erros.map((e) => e.campo)).toEqual([
        'nome',
      ]);
    });

    it('paginação inválida é 400: página 0, tamanho 0, tamanho 101, valor não numérico', async () => {
      for (const consulta of ['pagina=0', 'tamanho=0', 'tamanho=101', 'pagina=abc', 'pagina=-1']) {
        const r = await http().get(`/v1/servicos?${consulta}`).set(cliente);
        expect(r.status, consulta).toBe(400);
        const r2 = await http().get(`/v1/categorias-servico?${consulta}`).set(cliente);
        expect(r2.status, consulta).toBe(400);
      }
    });

    it('nome de serviço já usado entre ativos (caixa diferente) é 409 no campo nome', async () => {
      const r = await http()
        .post('/v1/servicos')
        .set(admin)
        .send({ ...CORPO_SERVICO, nome: 'BARBA' });
      expect(r.status).toBe(409);
      expect((r.body as { erros: { campo: string }[] }).erros).toEqual([
        { campo: 'nome', mensagem: 'Já existe um serviço ativo com este nome.' },
      ]);
    });
  });

  describe('403: papel sem permissão', () => {
    it('cliente e barbeiro não criam serviço nem categoria', async () => {
      for (const cabecalhos of [cliente, barbeiro]) {
        const servico = await http().post('/v1/servicos').set(cabecalhos).send(CORPO_SERVICO);
        expect(servico.status).toBe(403);
        const categoria = await http()
          .post('/v1/categorias-servico')
          .set(cabecalhos)
          .send({ nome: 'Nova' });
        expect(categoria.status).toBe(403);
      }
      expect(armazem.servicos.filter((s) => s.nome === CORPO_SERVICO.nome)).toHaveLength(0);
    });

    it('conta sem vínculo na barbearia é 403 em qualquer rota', async () => {
      expect((await http().get('/v1/servicos').set(semVinculo)).status).toBe(403);
      expect((await http().get('/v1/categorias-servico').set(semVinculo)).status).toBe(403);
    });
  });

  describe('404: inexistente, inativo ou de outra barbearia', () => {
    it('id malformado ou inexistente é 404 para todos os papéis', async () => {
      for (const id of ['nao-e-uuid', '99999999-9999-4999-8999-999999999999']) {
        expect((await http().get(`/v1/servicos/${id}`).set(admin)).status).toBe(404);
        expect((await http().get(`/v1/servicos/${id}`).set(cliente)).status).toBe(404);
        expect((await http().get(`/v1/categorias-servico/${id}`).set(admin)).status).toBe(404);
      }
    });

    it('serviço inativo é 404 para cliente e barbeiro, mas visível ao administrador', async () => {
      expect((await http().get(`/v1/servicos/${SERVICO_INATIVO}`).set(cliente)).status).toBe(404);
      expect((await http().get(`/v1/servicos/${SERVICO_INATIVO}`).set(barbeiro)).status).toBe(404);
      expect((await http().get(`/v1/servicos/${SERVICO_INATIVO}`).set(admin)).status).toBe(200);
    });

    it('categoria inativa é 404 para cliente, visível ao administrador', async () => {
      expect(
        (await http().get(`/v1/categorias-servico/${CATEGORIA_INATIVA}`).set(cliente)).status,
      ).toBe(404);
      expect(
        (await http().get(`/v1/categorias-servico/${CATEGORIA_INATIVA}`).set(admin)).status,
      ).toBe(200);
    });

    it('serviço de outra barbearia não é encontrado pelo cabeçalho da barbearia A', async () => {
      armazem.servicos.push({
        ...servicoFicticio('12121212-1212-4121-8121-121212121212', 'Só de B', true, BARBEARIA_B),
      });
      const r = await http().get('/v1/servicos/12121212-1212-4121-8121-121212121212').set(admin);
      expect(r.status).toBe(404);
    });
  });

  describe('caminho feliz (contrato HTTP)', () => {
    it('administrador cria categoria e serviço (201); o serviço nasce ativo com categoria aninhada', async () => {
      const categoria = await http()
        .post('/v1/categorias-servico')
        .set(admin)
        .send({ nome: 'Barba e bigode' });
      expect(categoria.status).toBe(201);
      expect(categoria.body).toMatchObject({ nome: 'Barba e bigode', ativa: true });
      expect(categoria.headers['cache-control']).toBe('no-store');

      const servico = await http()
        .post('/v1/servicos')
        .set(admin)
        .send({ ...CORPO_SERVICO, nome: 'Barba completa' });
      expect(servico.status).toBe(201);
      expect(servico.body).toMatchObject({
        nome: 'Barba completa',
        ativo: true,
        precoCentavos: 4500,
        duracaoMinutos: 30,
        tempoAdicionalMinutos: 5,
        categoria: { id: CATEGORIA_ATIVA, nome: 'Cabelo' },
      });
      expect(typeof (servico.body as { atualizadoEm: unknown }).atualizadoEm).toBe('string');
    });

    it('cliente lista só serviços ativos e consulta um por id', async () => {
      const lista = await http().get('/v1/servicos').set(cliente);
      expect(lista.status).toBe(200);
      const corpo = lista.body as { itens: { id: string }[]; total: number };
      expect(corpo.itens.map((i) => i.id)).toEqual([SERVICO_ATIVO]);
      expect(corpo.total).toBe(1);
      expect(lista.headers['cache-control']).toBe('no-store');

      const um = await http().get(`/v1/servicos/${SERVICO_ATIVO}`).set(cliente);
      expect(um.status).toBe(200);
      expect(um.body).toMatchObject({ id: SERVICO_ATIVO, nome: 'Barba' });
    });
  });
});
