import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { ConsultarFusoDaBarbearia } from '../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { ExecutorTransacional, type TransacaoBanco } from '../../shared/executor-transacional.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import type { Papel } from '../../shared/autenticacao/papel.js';
import { configurarApp } from '../../shared/configurar-app.js';
import type { Trecho } from './domain/horarios/horario.js';
import { FolgaRepetidaError } from './application/erros.js';
import { RepositorioProfissional } from './application/portas.js';
import {
  RepositorioJornada,
  type Jornada,
  type ListaDoDia,
} from './application/horarios/portas.js';
import {
  ExcecoesNoPeriodo,
  RepositorioAusencias,
  RepositorioBloqueios,
  RepositorioFolgas,
  type ExcecoesDoPeriodo,
  type Registro,
} from './application/horarios/portas-excecoes.js';
import { AgendamentosAfetados } from './application/horarios/afetados.js';
import type { DadosAusencia, DadosBloqueio, DadosFolga } from './domain/horarios/excecoes.js';

// Dados FICTÍCIOS. HTTP real (guardas, papéis, validação, tradução de erro, `no-store`) sem Docker: a
// banco é trocado por dublês em memória; o caso de uso e o domínio de horários são os reais. Os testes
// de persistência, RLS, grants e concorrência estão em infrastructure/horarios/*.integration.spec.ts.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const PROF_ATIVO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROF_INATIVO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROF_ALHEIO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const REGRA_INEXISTENTE = '98989898-9898-4989-8989-989898989898';
const MOTIVO_SENSIVEL = 'Dado sensivel fictício do motivo';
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

const PROFISSIONAIS = [
  { id: PROF_ATIVO, barbeariaId: BARBEARIA_A, ativo: true },
  { id: PROF_INATIVO, barbeariaId: BARBEARIA_A, ativo: false },
  { id: PROF_ALHEIO, barbeariaId: BARBEARIA_B, ativo: true },
];

class ProfissionaisEmMemoria extends RepositorioProfissional {
  async buscarPorId(_tx: TransacaoBanco, barbeariaId: string, id: string) {
    const achado = PROFISSIONAIS.find((p) => p.barbeariaId === barbeariaId && p.id === id);
    return (
      achado && {
        id: achado.id,
        nomeExibicao: 'Profissional Fictício',
        ativo: achado.ativo,
        contaId: null,
        criadoEm: AGORA,
        atualizadoEm: AGORA,
      }
    );
  }
  async travar(tx: TransacaoBanco, barbeariaId: string, id: string) {
    return this.buscarPorId(tx, barbeariaId, id);
  }
  inserir = nadaImplementado;
  atualizar = nadaImplementado;
  auditar = nadaImplementado;
  servicoIdsDe = nadaImplementado;
  adicionarServicos = nadaImplementado;
  removerServicos = nadaImplementado;
  listarAtivos = nadaImplementado;
}

function nadaImplementado(): never {
  throw new Error('nao_usado_neste_teste');
}

interface LinhaJornada extends Trecho {
  profissionalId: string;
  diaSemana: number;
  lista: ListaDoDia;
}
const jornadaEstado: { linhas: LinhaJornada[] } = { linhas: [] };

class JornadaEmMemoria extends RepositorioJornada {
  async ler(_tx: TransacaoBanco, _barbeariaId: string, profissionalId: string): Promise<Jornada> {
    const daLista = (lista: ListaDoDia) =>
      jornadaEstado.linhas
        .filter((l) => l.profissionalId === profissionalId && l.lista === lista)
        .sort((a, b) => a.diaSemana - b.diaSemana || a.inicioMinuto - b.inicioMinuto)
        .map(({ diaSemana, inicioMinuto, fimMinuto }) => ({ diaSemana, inicioMinuto, fimMinuto }));
    return { faixas: daLista('faixas'), intervalos: daLista('intervalos') };
  }
  async lerEmLote(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: readonly string[],
  ): Promise<Map<string, Jornada>> {
    return new Map(
      await Promise.all(ids.map(async (id) => [id, await this.ler(tx, barbeariaId, id)] as const)),
    );
  }
  async substituirDia(
    _tx: TransacaoBanco,
    _barbeariaId: string,
    profissionalId: string,
    diaSemana: number,
    lista: ListaDoDia,
    trechos: readonly Trecho[],
  ): Promise<void> {
    jornadaEstado.linhas = jornadaEstado.linhas.filter(
      (l) =>
        !(l.profissionalId === profissionalId && l.diaSemana === diaSemana && l.lista === lista),
    );
    for (const t of trechos) {
      jornadaEstado.linhas.push({ ...t, profissionalId, diaSemana, lista });
    }
  }
}

type Linha<D> = Registro<D> & {
  barbeariaId: string;
  profissionalId: string;
};

class TabelaEmMemoria<D extends object> {
  linhas: Linha<D>[] = [];
  private sequencia = 0;

  inserir(barbeariaId: string, profissionalId: string, dados: D, agora: Date): Registro<D> {
    this.sequencia += 1;
    const id = `30000000-0000-4000-8000-${String(this.sequencia).padStart(12, '0')}`;
    const linha: Linha<D> = {
      ...dados,
      id,
      barbeariaId,
      profissionalId,
      criadoEm: agora,
      atualizadoEm: agora,
    };
    this.linhas.push(linha);
    return visivel(linha);
  }

  buscar(barbeariaId: string, profissionalId: string, id: string): Registro<D> | undefined {
    const achado = this.linhas.find(
      (l) => l.barbeariaId === barbeariaId && l.profissionalId === profissionalId && l.id === id,
    );
    return achado && visivel(achado);
  }

  atualizar(
    barbeariaId: string,
    profissionalId: string,
    id: string,
    dados: D,
    agora: Date,
  ): Registro<D> {
    const alvo = this.linhas.find(
      (l) => l.barbeariaId === barbeariaId && l.profissionalId === profissionalId && l.id === id,
    );
    if (!alvo) throw new Error('regra_ausente');
    Object.assign(alvo, dados, { atualizadoEm: agora });
    return visivel(alvo);
  }

  remover(barbeariaId: string, profissionalId: string, id: string): void {
    this.linhas = this.linhas.filter(
      (l) => !(l.barbeariaId === barbeariaId && l.profissionalId === profissionalId && l.id === id),
    );
  }

  doProfissional(barbeariaId: string, profissionalId: string): Linha<D>[] {
    return this.linhas.filter(
      (l) => l.barbeariaId === barbeariaId && l.profissionalId === profissionalId,
    );
  }
}

/** Forma pública da regra: sem o escopo (barbearia e profissional), que é só do armazenamento. */
function visivel<D extends object>(linha: Linha<D>): Registro<D> {
  const copia: Record<string, unknown> = { ...linha };
  delete copia['barbeariaId'];
  delete copia['profissionalId'];
  return copia as Registro<D>;
}

const folgas = new TabelaEmMemoria<DadosFolga>();
const ausencias = new TabelaEmMemoria<DadosAusencia>();
const bloqueios = new TabelaEmMemoria<DadosBloqueio>();

class FolgasEmMemoria extends RepositorioFolgas {
  async inserir(
    _tx: TransacaoBanco,
    b: string,
    p: string,
    d: DadosFolga,
    a: Date,
  ): Promise<Registro<DadosFolga>> {
    const repetida = folgas.doProfissional(b, p).some((f) => f.data === d.data);
    if (repetida) throw new FolgaRepetidaError();
    return folgas.inserir(b, p, d, a);
  }
  async listar(_tx: TransacaoBanco, b: string, p: string) {
    const itens = folgas.doProfissional(b, p).map(visivel);
    return { itens, total: itens.length };
  }
  async buscar(_tx: TransacaoBanco, b: string, p: string, id: string) {
    return folgas.buscar(b, p, id);
  }
  async atualizar(_tx: TransacaoBanco, b: string, p: string, id: string, d: DadosFolga, a: Date) {
    return folgas.atualizar(b, p, id, d, a);
  }
  async remover(_tx: TransacaoBanco, b: string, p: string, id: string) {
    folgas.remover(b, p, id);
  }
}

class AusenciasEmMemoria extends RepositorioAusencias {
  async inserir(_tx: TransacaoBanco, b: string, p: string, d: DadosAusencia, a: Date) {
    return ausencias.inserir(b, p, d, a);
  }
  async listar(_tx: TransacaoBanco, b: string, p: string) {
    const itens = ausencias.doProfissional(b, p).map(visivel);
    return { itens, total: itens.length };
  }
  async buscar(_tx: TransacaoBanco, b: string, p: string, id: string) {
    return ausencias.buscar(b, p, id);
  }
  async atualizar(
    _tx: TransacaoBanco,
    b: string,
    p: string,
    id: string,
    d: DadosAusencia,
    a: Date,
  ) {
    return ausencias.atualizar(b, p, id, d, a);
  }
  async remover(_tx: TransacaoBanco, b: string, p: string, id: string) {
    ausencias.remover(b, p, id);
  }
}

class BloqueiosEmMemoria extends RepositorioBloqueios {
  async inserir(_tx: TransacaoBanco, b: string, p: string, d: DadosBloqueio, a: Date) {
    return bloqueios.inserir(b, p, d, a);
  }
  async listar(_tx: TransacaoBanco, b: string, p: string) {
    const itens = bloqueios.doProfissional(b, p).map(visivel);
    return { itens, total: itens.length };
  }
  async buscar(_tx: TransacaoBanco, b: string, p: string, id: string) {
    return bloqueios.buscar(b, p, id);
  }
  async atualizar(
    _tx: TransacaoBanco,
    b: string,
    p: string,
    id: string,
    d: DadosBloqueio,
    a: Date,
  ) {
    return bloqueios.atualizar(b, p, id, d, a);
  }
  async remover(_tx: TransacaoBanco, b: string, p: string, id: string) {
    bloqueios.remover(b, p, id);
  }
}

class ExcecoesEmMemoria extends ExcecoesNoPeriodo {
  async lerEmLote(
    tx: TransacaoBanco,
    barbeariaId: string,
    ids: readonly string[],
    de: string,
    ate: string,
  ): Promise<Map<string, ExcecoesDoPeriodo>> {
    return new Map(
      await Promise.all(
        ids.map(async (id) => [id, await this.ler(tx, barbeariaId, id, de, ate)] as const),
      ),
    );
  }
  async ler(
    _tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    de: string,
    ate: string,
  ): Promise<ExcecoesDoPeriodo> {
    return {
      folgas: folgas
        .doProfissional(barbeariaId, profissionalId)
        .filter((f) => de <= f.data && f.data <= ate)
        .map((f) => ({ data: f.data })),
      ausencias: ausencias
        .doProfissional(barbeariaId, profissionalId)
        .filter((a) => a.dataInicio <= ate && de <= a.dataFim)
        .map((a) => ({ dataInicio: a.dataInicio, dataFim: a.dataFim, tipo: a.tipo })),
      bloqueios: bloqueios
        .doProfissional(barbeariaId, profissionalId)
        .filter((b) => de <= b.data && b.data <= ate)
        .map((b) => ({ data: b.data, inicioMinuto: b.inicioMinuto, fimMinuto: b.fimMinuto })),
    };
  }
}

describe('horários do profissional: HTTP (app, sem Docker)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const modulo = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(SondaBanco)
      .useValue({ verificar: async (): Promise<void> => undefined })
      .overrideProvider(ExecutorTransacional)
      .useValue({
        comBarbearia: async <T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>) =>
          trabalho({} as TransacaoBanco),
        comConta: async <T>(_id: string, trabalho: (tx: TransacaoBanco) => Promise<T>) =>
          trabalho({} as TransacaoBanco),
        semBarbearia: async <T>(trabalho: (tx: TransacaoBanco) => Promise<T>) =>
          trabalho({} as TransacaoBanco),
      })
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
          return papel && barbeariaId === BARBEARIA_A
            ? { vinculoId: `v-${contaId}`, barbeariaId, papel }
            : undefined;
        },
      })
      .overrideProvider(RepositorioProfissional)
      .useValue(new ProfissionaisEmMemoria())
      .overrideProvider(RepositorioJornada)
      .useValue(new JornadaEmMemoria())
      .overrideProvider(AgendamentosAfetados)
      .useValue({ noPeriodo: () => Promise.resolve([]) })
      .overrideProvider(ExcecoesNoPeriodo)
      .useValue(new ExcecoesEmMemoria())
      .overrideProvider(RepositorioFolgas)
      .useValue(new FolgasEmMemoria())
      .overrideProvider(RepositorioAusencias)
      .useValue(new AusenciasEmMemoria())
      .overrideProvider(RepositorioBloqueios)
      .useValue(new BloqueiosEmMemoria())
      .overrideProvider(ConsultarFusoDaBarbearia)
      .useValue({ executar: async () => 'America/Sao_Paulo' })
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => {
    jornadaEstado.linhas = [];
    folgas.linhas = [];
    ausencias.linhas = [];
    bloqueios.linhas = [];
  });

  const admin = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA_A };
  const cliente = { Authorization: 'Bearer token-cliente', 'X-Barbearia': BARBEARIA_A };
  const barbeiro = { Authorization: 'Bearer token-barbeiro', 'X-Barbearia': BARBEARIA_A };
  const semToken = { 'X-Barbearia': BARBEARIA_A };
  const http = () => request(app.getHttpServer());
  /** Verbo HTTP explícito (sem acesso dinâmico ao cliente de teste). */
  const enviar = (
    metodo: string,
    caminho: string,
    cabecalhos: Record<string, string>,
    corpo?: unknown,
  ) => {
    const h = http();
    switch (metodo) {
      case 'get':
        return h.get(caminho).set(cabecalhos);
      case 'post':
        return h
          .post(caminho)
          .set(cabecalhos)
          .send(corpo as object);
      case 'patch':
        return h
          .patch(caminho)
          .set(cabecalhos)
          .send(corpo as object);
      case 'delete':
        return h.delete(caminho).set(cabecalhos);
      default:
        throw new Error(`verbo_desconhecido:${metodo}`);
    }
  };
  const rotas = (id: string) => ({
    jornada: `/v1/profissionais/${id}/jornada`,
    folgas: `/v1/profissionais/${id}/folgas`,
    ausencias: `/v1/profissionais/${id}/ausencias`,
    bloqueios: `/v1/profissionais/${id}/bloqueios`,
    disponibilidade: `/v1/profissionais/${id}/disponibilidade-configurada`,
  });

  describe('401 sem token, em todas as rotas de horários', () => {
    it('nenhuma rota de horários aceita requisição sem token, e nada é gravado', async () => {
      const r = rotas(PROF_ATIVO);
      const cenarios: [string, string][] = [
        ['get', r.jornada],
        ['patch', `${r.jornada}/1`],
        ['get', r.folgas],
        ['post', r.folgas],
        ['patch', `${r.folgas}/${REGRA_INEXISTENTE}`],
        ['delete', `${r.folgas}/${REGRA_INEXISTENTE}`],
        ['get', r.ausencias],
        ['post', r.ausencias],
        ['get', r.bloqueios],
        ['post', r.bloqueios],
        ['get', r.disponibilidade],
      ];
      for (const [metodo, caminho] of cenarios) {
        const resposta = await enviar(metodo, caminho, semToken, { faixas: [] });
        expect(resposta.status, `${metodo} ${caminho}`).toBe(401);
      }
      expect(jornadaEstado.linhas).toHaveLength(0);
      expect(folgas.linhas).toHaveLength(0);
    });
  });

  describe('403 para cliente e barbeiro nas rotas de administrador', () => {
    it('jornada, folgas, ausências e bloqueios são só do administrador', async () => {
      const r = rotas(PROF_ATIVO);
      for (const cabecalhos of [cliente, barbeiro]) {
        expect((await http().get(r.jornada).set(cabecalhos)).status).toBe(403);
        expect(
          (await http().patch(`${r.jornada}/1`).set(cabecalhos).send({ faixas: [] })).status,
        ).toBe(403);
        expect((await http().get(r.folgas).set(cabecalhos)).status).toBe(403);
        expect(
          (await http().post(r.folgas).set(cabecalhos).send({ data: '2027-01-10' })).status,
        ).toBe(403);
        expect((await http().get(r.ausencias).set(cabecalhos)).status).toBe(403);
        expect(
          (
            await http()
              .post(r.ausencias)
              .set(cabecalhos)
              .send({ tipo: 'ferias', dataInicio: '2027-02-01', dataFim: '2027-02-10' })
          ).status,
        ).toBe(403);
        expect((await http().get(r.bloqueios).set(cabecalhos)).status).toBe(403);
        expect(
          (
            await http()
              .post(r.bloqueios)
              .set(cabecalhos)
              .send({ data: '2027-01-10', inicio: '09:00', fim: '10:00' })
          ).status,
        ).toBe(403);
        expect(
          (await http().delete(`${r.folgas}/${REGRA_INEXISTENTE}`).set(cabecalhos)).status,
        ).toBe(403);
      }
      expect(folgas.linhas).toHaveLength(0);
      expect(bloqueios.linhas).toHaveLength(0);
      expect(jornadaEstado.linhas).toHaveLength(0);
    });

    it('disponibilidade é de todos os papéis do vínculo (200 para cliente e barbeiro)', async () => {
      const caminho = rotas(PROF_ATIVO).disponibilidade;
      expect((await http().get(caminho).query({ data: '2027-01-10' }).set(cliente)).status).toBe(
        200,
      );
      expect((await http().get(caminho).query({ data: '2027-01-10' }).set(barbeiro)).status).toBe(
        200,
      );
    });
  });

  describe('404 único para profissional e regra inexistentes, alheios ou de outro profissional', () => {
    it('profissional inexistente, malformado ou de outra barbearia é 404 para o administrador', async () => {
      for (const id of [INEXISTENTE, 'nao-e-uuid', PROF_ALHEIO]) {
        const r = rotas(id);
        expect((await http().get(r.jornada).set(admin)).status, id).toBe(404);
        expect((await http().get(r.folgas).set(admin)).status, id).toBe(404);
        expect((await http().get(r.disponibilidade).set(admin)).status, id).toBe(404);
      }
    });

    it('regra inexistente ou de outro profissional é 404 com a mesma resposta', async () => {
      const criada = await http()
        .post(rotas(PROF_ATIVO).folgas)
        .set(admin)
        .send({ data: '2027-01-10' });
      expect(criada.status).toBe(201);
      const folgaId = criada.body.id as string;
      const r = rotas(PROF_INATIVO);
      const outroProfissional = await http()
        .patch(`${r.folgas}/${folgaId}`)
        .set(admin)
        .send({ data: '2027-01-17' });
      const inexistente = await http()
        .patch(`${r.folgas}/${REGRA_INEXISTENTE}`)
        .set(admin)
        .send({ data: '2027-01-17' });
      expect(outroProfissional.status).toBe(404);
      expect(inexistente.status).toBe(404);
      // Mesmo erro: `correlationId` e `instance` (caminho) variam por requisição; o conteúdo não.
      expect({ ...outroProfissional.body, correlationId: '', instance: '' }).toEqual({
        ...inexistente.body,
        correlationId: '',
        instance: '',
      });
      expect((await http().delete(`${r.folgas}/${folgaId}`).set(admin)).status).toBe(404);
      expect(folgas.linhas).toHaveLength(1);
    });

    it('profissional inativo: administrador consulta (200), cliente recebe 404', async () => {
      const caminho = rotas(PROF_INATIVO).disponibilidade;
      expect((await http().get(caminho).query({ data: '2027-01-10' }).set(admin)).status).toBe(200);
      expect((await http().get(caminho).query({ data: '2027-01-10' }).set(cliente)).status).toBe(
        404,
      );
      expect((await http().get(caminho).query({ data: '2027-01-10' }).set(barbeiro)).status).toBe(
        404,
      );
    });

    it('administrador de outra barbearia (sem vínculo no X-Barbearia de B) não lê nem grava', async () => {
      const outra = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA_B };
      const r = await http().get(rotas(PROF_ALHEIO).jornada).set(outra);
      expect([403, 404]).toContain(r.status);
      expect((await http().get(rotas(PROF_ATIVO).jornada).set(outra)).status).toBe(403);
    });
  });

  describe('400 por campo', () => {
    it('dia da semana fora de 0 a 6 e jornada sem campo são 400', async () => {
      const r = rotas(PROF_ATIVO);
      for (const dia of ['7', '-1', 'x']) {
        expect(
          (await http().patch(`${r.jornada}/${dia}`).set(admin).send({ faixas: [] })).status,
          dia,
        ).toBe(400);
      }
      expect((await http().patch(`${r.jornada}/1`).set(admin).send({})).status).toBe(400);
    });

    it('faixa inválida, início não anterior ao fim ou formato errado é 400 com o campo', async () => {
      const r = rotas(PROF_ATIVO);
      const resposta = await http()
        .patch(`${r.jornada}/1`)
        .set(admin)
        .send({ faixas: [{ inicio: '18:00', fim: '09:00' }] });
      expect(resposta.status).toBe(400);
      expect(resposta.body.erros.map((e: { campo: string }) => e.campo)).toContain('faixas');
      expect(jornadaEstado.linhas).toHaveLength(0);
    });

    it('folga, ausência, bloqueio e disponibilidade com entrada inválida são 400 com o campo', async () => {
      const r = rotas(PROF_ATIVO);
      const folga = await http().post(r.folgas).set(admin).send({ data: '2027-02-30' });
      expect(folga.status).toBe(400);
      expect(folga.body.erros.map((e: { campo: string }) => e.campo)).toContain('data');

      const tipo = await http()
        .post(r.ausencias)
        .set(admin)
        .send({ tipo: 'feriado', dataInicio: '2027-02-01', dataFim: '2027-02-02' });
      expect(tipo.body.erros.map((e: { campo: string }) => e.campo)).toContain('tipo');

      const semMotivo = await http()
        .post(r.ausencias)
        .set(admin)
        .send({ tipo: 'ausencia', dataInicio: '2027-02-01', dataFim: '2027-02-02' });
      expect(semMotivo.body.erros.map((e: { campo: string }) => e.campo)).toContain('motivo');

      const periodo = await http()
        .post(r.ausencias)
        .set(admin)
        .send({ tipo: 'ferias', dataInicio: '2027-02-05', dataFim: '2027-02-01' });
      expect(periodo.body.erros.map((e: { campo: string }) => e.campo)).toContain('dataFim');

      const bloqueio = await http()
        .post(r.bloqueios)
        .set(admin)
        .send({ data: '2027-01-10', inicio: '10:00', fim: '09:00' });
      expect(bloqueio.body.erros.map((e: { campo: string }) => e.campo)).toContain('fim');

      for (const dias of ['0', '8', 'abc']) {
        expect((await http().get(r.disponibilidade).query({ dias }).set(admin)).status, dias).toBe(
          400,
        );
      }
      expect(
        (await http().get(r.disponibilidade).query({ data: '2027-02-30' }).set(admin)).status,
      ).toBe(400);
      expect((await http().get(r.folgas).query({ periodo: 'futuro' }).set(admin)).status).toBe(400);
      expect((await http().get(r.folgas).query({ pagina: '0' }).set(admin)).status).toBe(400);
    });
  });

  describe('cabeçalho no-store', () => {
    it('todas as rotas de horários respondem com Cache-Control: no-store', async () => {
      const r = rotas(PROF_ATIVO);
      const criada = await http().post(r.folgas).set(admin).send({ data: '2027-01-10' });
      const respostas = [
        await http().get(r.jornada).set(admin),
        await http().get(r.folgas).set(admin),
        await http().get(r.ausencias).set(admin),
        await http().get(r.bloqueios).set(admin),
        await http().get(r.disponibilidade).query({ data: '2027-01-10' }).set(cliente),
        criada,
        await http()
          .delete(`${r.folgas}/${criada.body.id as string}`)
          .set(admin),
      ];
      for (const resposta of respostas) {
        expect(resposta.headers['cache-control'], String(resposta.status)).toBe('no-store');
      }
    });
  });

  describe('fluxo do administrador e leitura do cliente', () => {
    it('configura a jornada, lê de volta e o cliente consulta 200', async () => {
      const r = rotas(PROF_ATIVO);
      const gravada = await http()
        .patch(`${r.jornada}/0`)
        .set(admin)
        .send({
          faixas: [
            { inicio: '09:00', fim: '12:00' },
            { inicio: '13:00', fim: '18:00' },
          ],
          intervalos: [{ inicio: '11:00', fim: '11:30' }],
        });
      expect(gravada.status).toBe(200);
      expect(gravada.body).toEqual({
        diaSemana: 0,
        faixas: [
          { inicio: '09:00', fim: '12:00' },
          { inicio: '13:00', fim: '18:00' },
        ],
        intervalos: [{ inicio: '11:00', fim: '11:30' }],
      });

      const lida = await http().get(r.jornada).set(admin);
      expect(lida.status).toBe(200);
      expect(lida.body.dias).toHaveLength(7);
      expect(lida.body.dias[0].faixas).toHaveLength(2);

      const disponivel = await http()
        .get(r.disponibilidade)
        .query({ data: '2027-01-10' })
        .set(cliente);
      expect(disponivel.status).toBe(200);
      expect(disponivel.body.fuso).toBe('America/Sao_Paulo');
      expect(
        disponivel.body.dias[0].janelas.map((j: { inicio: string; fim: string }) => [
          j.inicio,
          j.fim,
        ]),
      ).toEqual([
        ['09:00', '11:00'],
        ['11:30', '12:00'],
        ['13:00', '18:00'],
      ]);
      expect(disponivel.body.dias[0].janelas[0].inicioEm).toBe('2027-01-10T12:00:00.000Z');
    });

    it('folga de domingo zera a disponibilidade e a resposta não traz motivo', async () => {
      const r = rotas(PROF_ATIVO);
      await http()
        .patch(`${r.jornada}/0`)
        .set(admin)
        .send({ faixas: [{ inicio: '09:00', fim: '12:00' }] });
      expect((await http().post(r.folgas).set(admin).send({ data: '2027-01-10' })).status).toBe(
        201,
      );
      const disponivel = await http()
        .get(r.disponibilidade)
        .query({ data: '2027-01-10' })
        .set(cliente);
      expect(disponivel.body.dias[0].janelas).toEqual([]);
    });

    it('motivo de ausência nunca aparece na disponibilidade nem em erro', async () => {
      const r = rotas(PROF_ATIVO);
      const criada = await http().post(r.ausencias).set(admin).send({
        tipo: 'ausencia',
        dataInicio: '2027-01-10',
        dataFim: '2027-01-10',
        motivo: MOTIVO_SENSIVEL,
      });
      expect(criada.status).toBe(201);
      expect(criada.body.motivo).toBe(MOTIVO_SENSIVEL);

      const disponivel = await http()
        .get(r.disponibilidade)
        .query({ data: '2027-01-10', dias: '2' })
        .set(cliente);
      expect(JSON.stringify(disponivel.body)).not.toContain(MOTIVO_SENSIVEL);

      const erro = await http()
        .post(r.ausencias)
        .set(admin)
        .send({ tipo: 'ferias', dataInicio: 'x', dataFim: '2027-01-10', motivo: MOTIVO_SENSIVEL });
      expect(erro.status).toBe(400);
      expect(JSON.stringify(erro.body)).not.toContain(MOTIVO_SENSIVEL);
    });

    it('motivo nunca vai para a saída do processo (log), nem na criação com sucesso', async () => {
      const r = rotas(PROF_ATIVO);
      const saidas: string[] = [];
      const escrever = process.stdout.write.bind(process.stdout);
      const erros = process.stderr.write.bind(process.stderr);
      const capturar = (trecho: string | Uint8Array) => {
        saidas.push(String(trecho));
        return true;
      };
      process.stdout.write = capturar as typeof process.stdout.write;
      process.stderr.write = capturar as typeof process.stderr.write;
      try {
        const criada = await http().post(r.ausencias).set(admin).send({
          tipo: 'ausencia',
          dataInicio: '2027-02-20',
          dataFim: '2027-02-20',
          motivo: MOTIVO_SENSIVEL,
        });
        expect(criada.status).toBe(201);
        await http().post(r.ausencias).set(admin).send({
          tipo: 'ferias',
          dataInicio: 'x',
          dataFim: '2027-02-20',
          motivo: MOTIVO_SENSIVEL,
        });
      } finally {
        process.stdout.write = escrever;
        process.stderr.write = erros;
      }
      // Prova de que a captura pegou o log de requisição: sem isso, o `not` seria vácuo.
      expect(saidas.join('')).toContain('requisicao');
      expect(saidas.join('')).not.toContain(MOTIVO_SENSIVEL);
    });

    it('bloqueio e ausência não fazem o cliente gravar: POST de cliente é 403', async () => {
      const r = rotas(PROF_ATIVO);
      expect(
        (
          await http()
            .post(r.bloqueios)
            .set(cliente)
            .send({ data: '2027-01-10', inicio: '09:00', fim: '10:00' })
        ).status,
      ).toBe(403);
      expect(bloqueios.linhas).toHaveLength(0);
    });
  });
});
