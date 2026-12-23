import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module.js';
import { SondaBanco } from '../../infrastructure/sonda-banco.js';
import { ExecutorTransacional, type TransacaoBanco } from '../../shared/executor-transacional.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../shared/autenticacao/index.js';
import type { Papel } from '../../shared/autenticacao/papel.js';
import { configurarApp } from '../../shared/configurar-app.js';
import { ServicosDaBarbearia, type ServicoResumido } from '../servicos/index.js';
import { MENSAGEM_SERVICOS_INVALIDOS, SERVICOS_MAXIMOS } from './domain/profissional.js';
import type { Profissional } from './domain/profissional.js';
import { RepositorioProfissional, type AuditoriaProfissional } from './application/portas.js';

// Dados FICTÍCIOS. HTTP real (guardas, validação, mapeamento de erro e DTO) sem Docker: a gravação e os
// serviços são dublês em memória. A persistência real e as travas estão em infrastructure/*.integration.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const PROF_ATIVO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PROF_INATIVO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PROF_ALHEIO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const SERVICO_ATIVO = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const SERVICO_INATIVO = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const SERVICO_ALHEIO = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
const SERVICO_NOVO_INATIVO = '12121212-1212-4121-8121-121212121212';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const AGORA = new Date('2026-12-22T12:00:00.000Z');

const CONTAS: Record<string, string> = {
  'token-admin': 'conta-admin',
  'token-cliente': 'conta-cliente',
  'token-barbeiro': 'conta-barbeiro',
};
/** Papel de cada conta na barbearia A. Na barbearia B, ninguém tem vínculo. */
const PAPEIS: Record<string, Papel> = {
  'conta-admin': 'administrador',
  'conta-cliente': 'cliente',
  'conta-barbeiro': 'barbeiro',
};

interface Registro extends Profissional {
  barbeariaId: string;
  servicoIds: Set<string>;
}

const SERVICOS_FIXOS: (ServicoResumido & { barbeariaId: string })[] = [
  { id: SERVICO_ATIVO, nome: 'Corte', ativo: true, barbeariaId: BARBEARIA_A },
  { id: SERVICO_INATIVO, nome: 'Barba antiga', ativo: false, barbeariaId: BARBEARIA_A },
  { id: SERVICO_NOVO_INATIVO, nome: 'Descontinuado', ativo: false, barbeariaId: BARBEARIA_A },
  { id: SERVICO_ALHEIO, nome: 'Corte de outra', ativo: true, barbeariaId: BARBEARIA_B },
];

const estado: { profissionais: Registro[]; auditorias: AuditoriaProfissional[] } = {
  profissionais: [],
  auditorias: [],
};

function reiniciar(): void {
  estado.auditorias = [];
  estado.profissionais = [
    {
      id: PROF_ATIVO,
      barbeariaId: BARBEARIA_A,
      nomeExibicao: 'Ana Ativa',
      ativo: true,
      contaId: null,
      criadoEm: AGORA,
      atualizadoEm: AGORA,
      servicoIds: new Set([SERVICO_ATIVO, SERVICO_INATIVO]),
    },
    {
      id: PROF_INATIVO,
      barbeariaId: BARBEARIA_A,
      nomeExibicao: 'Bruno Inativo',
      ativo: false,
      contaId: null,
      criadoEm: AGORA,
      atualizadoEm: AGORA,
      servicoIds: new Set(),
    },
    {
      id: PROF_ALHEIO,
      barbeariaId: BARBEARIA_B,
      nomeExibicao: 'Carla Alheia',
      ativo: true,
      contaId: null,
      criadoEm: AGORA,
      atualizadoEm: AGORA,
      servicoIds: new Set([SERVICO_ALHEIO]),
    },
  ];
}

function visivel(registro: Registro): Profissional {
  return {
    id: registro.id,
    nomeExibicao: registro.nomeExibicao,
    ativo: registro.ativo,
    contaId: registro.contaId,
    criadoEm: registro.criadoEm,
    atualizadoEm: registro.atualizadoEm,
  };
}

class RepositorioEmMemoria extends RepositorioProfissional {
  async inserir(
    _tx: TransacaoBanco,
    barbeariaId: string,
    dados: { nomeExibicao: string; ativo: boolean },
    agora: Date,
  ) {
    const novo: Registro = {
      id: `10000000-0000-4000-8000-${String(estado.profissionais.length + 1).padStart(12, '0')}`,
      barbeariaId,
      ...dados,
      contaId: null,
      criadoEm: agora,
      atualizadoEm: agora,
      servicoIds: new Set(),
    };
    estado.profissionais.push(novo);
    return visivel(novo);
  }

  async buscarPorId(_tx: TransacaoBanco, barbeariaId: string, id: string) {
    const achado = estado.profissionais.find((r) => r.barbeariaId === barbeariaId && r.id === id);
    return achado && visivel(achado);
  }

  async travar(tx: TransacaoBanco, barbeariaId: string, id: string) {
    return this.buscarPorId(tx, barbeariaId, id);
  }

  async atualizar(
    _tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    mudancas: Partial<Profissional>,
    agora: Date,
  ) {
    const alvo = estado.profissionais.find((r) => r.barbeariaId === barbeariaId && r.id === id);
    if (!alvo) throw new Error('profissional_alterado_ausente');
    Object.assign(alvo, mudancas, { atualizadoEm: agora });
    return visivel(alvo);
  }

  async auditar(_tx: TransacaoBanco, _barbeariaId: string, registro: AuditoriaProfissional) {
    estado.auditorias.push(registro);
  }

  async servicoIdsDe(_tx: TransacaoBanco, barbeariaId: string, ids: string[]) {
    const mapa = new Map<string, string[]>();
    for (const r of estado.profissionais) {
      if (r.barbeariaId === barbeariaId && ids.includes(r.id)) mapa.set(r.id, [...r.servicoIds]);
    }
    return mapa;
  }

  async adicionarServicos(
    _tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    servicoIds: string[],
  ) {
    const alvo = estado.profissionais.find(
      (r) => r.barbeariaId === barbeariaId && r.id === profissionalId,
    );
    for (const id of servicoIds) alvo?.servicoIds.add(id);
  }

  async removerServicos(
    _tx: TransacaoBanco,
    barbeariaId: string,
    profissionalId: string,
    servicoIds: string[],
  ) {
    const alvo = estado.profissionais.find(
      (r) => r.barbeariaId === barbeariaId && r.id === profissionalId,
    );
    for (const id of servicoIds) alvo?.servicoIds.delete(id);
  }

  async listarAtivos(
    _tx: TransacaoBanco,
    barbeariaId: string,
    { pagina, tamanho }: { pagina: number; tamanho: number },
  ) {
    const ativos = estado.profissionais
      .filter((r) => r.barbeariaId === barbeariaId && r.ativo)
      .sort((a, b) => a.nomeExibicao.localeCompare(b.nomeExibicao, 'pt-BR'));
    return {
      itens: ativos.slice((pagina - 1) * tamanho, pagina * tamanho).map(visivel),
      total: ativos.length,
    };
  }
}

class ServicosEmMemoria extends ServicosDaBarbearia {
  /** Contrato do agendamento (spec 0011): não é usado aqui. */
  async travarParaAgendar(): Promise<never> {
    throw new Error('nao_usado_neste_teste');
  }

  async lerParaConsulta(): Promise<never> {
    throw new Error('nao_usado_neste_teste');
  }

  async travarAtivos(_tx: TransacaoBanco, barbeariaId: string, ids: string[]) {
    return ids.filter((id) =>
      SERVICOS_FIXOS.some((s) => s.id === id && s.barbeariaId === barbeariaId && s.ativo),
    );
  }

  async resumir(_tx: TransacaoBanco, barbeariaId: string, ids: string[]) {
    return SERVICOS_FIXOS.filter((s) => s.barbeariaId === barbeariaId && ids.includes(s.id)).map(
      ({ id, nome, ativo }) => ({ id, nome, ativo }),
    );
  }
}

describe('profissionais: HTTP (app, sem Docker)', () => {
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
      .useValue(new RepositorioEmMemoria())
      .overrideProvider(ServicosDaBarbearia)
      .useValue(new ServicosEmMemoria())
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => reiniciar());

  const admin = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA_A };
  const cliente = { Authorization: 'Bearer token-cliente', 'X-Barbearia': BARBEARIA_A };
  const barbeiro = { Authorization: 'Bearer token-barbeiro', 'X-Barbearia': BARBEARIA_A };
  const http = () => request(app.getHttpServer());
  const criar = (corpo: unknown, cabecalhos: Record<string, string> = admin) =>
    http()
      .post('/v1/profissionais')
      .set(cabecalhos)
      .send(corpo as object);
  const alterar = (corpo: unknown, cabecalhos: Record<string, string> = admin, id = PROF_ATIVO) =>
    http()
      .patch(`/v1/profissionais/${id}`)
      .set(cabecalhos)
      .send(corpo as object);
  const associar = (email: string, cabecalhos: Record<string, string> = admin, id = PROF_ATIVO) =>
    http().post(`/v1/profissionais/${id}/conta`).set(cabecalhos).send({ email });
  const remover = (cabecalhos: Record<string, string> = admin, id = PROF_ATIVO) =>
    http().delete(`/v1/profissionais/${id}/conta`).set(cabecalhos);

  describe('401 e 400', () => {
    it('sem token é 401 em todas as rotas', async () => {
      const semToken = { 'X-Barbearia': BARBEARIA_A };
      expect((await http().get('/v1/profissionais').set(semToken)).status).toBe(401);
      expect((await http().get(`/v1/profissionais/${PROF_ATIVO}`).set(semToken)).status).toBe(401);
      expect((await criar({ nomeExibicao: 'X' }, semToken)).status).toBe(401);
      expect((await alterar({ ativo: false }, semToken)).status).toBe(401);
      expect((await associar('pessoa.ficticia@exemplo.invalid', semToken)).status).toBe(401);
      expect((await remover(semToken)).status).toBe(401);
      expect(estado.profissionais[0]?.ativo).toBe(true);
      expect(estado.auditorias).toHaveLength(0);
    });

    it('sem X-Barbearia ou com valor malformado é 400', async () => {
      const sem = { Authorization: 'Bearer token-admin' };
      const malformado = { ...admin, 'X-Barbearia': 'nao-e-uuid' };
      expect((await http().get('/v1/profissionais').set(sem)).status).toBe(400);
      expect((await criar({ nomeExibicao: 'Novo' }, sem)).status).toBe(400);
      expect((await http().get('/v1/profissionais').set(malformado)).status).toBe(400);
    });

    it('paginação inválida é 400 com erro por campo', async () => {
      for (const consulta of ['pagina=0', 'pagina=abc', 'tamanho=0', 'tamanho=101']) {
        const r = await http().get(`/v1/profissionais?${consulta}`).set(admin);
        expect(r.status).toBe(400);
      }
      const dois = await http().get('/v1/profissionais?pagina=0&tamanho=500').set(admin);
      expect(dois.status).toBe(400);
      expect(dois.body.erros.map((e: { campo: string }) => e.campo)).toEqual(['pagina', 'tamanho']);
    });

    it('POST com todos os campos inválidos juntos devolve os três erros', async () => {
      const r = await criar({ nomeExibicao: '   ', ativo: 'sim', servicoIds: ['nao-uuid'] });
      expect(r.status).toBe(400);
      expect(r.body.erros.map((e: { campo: string }) => e.campo)).toEqual([
        'nomeExibicao',
        'ativo',
        'servicoIds',
      ]);
      expect(estado.profissionais).toHaveLength(3);
    });

    it('PATCH sem campo conhecido é 400 (corpo vazio ou desconhecido)', async () => {
      for (const corpo of [{}, { campoDesconhecido: 1 }]) {
        expect((await alterar(corpo)).status).toBe(400);
      }
      expect(estado.auditorias).toHaveLength(0);
    });

    it('POST inválido: nome fora do limite, servicoIds com repetição e acima de 200', async () => {
      expect((await criar({ nomeExibicao: 'x'.repeat(121) })).status).toBe(400);
      expect(
        (await criar({ nomeExibicao: 'Ok', servicoIds: [SERVICO_ATIVO, SERVICO_ATIVO] })).status,
      ).toBe(400);
      const muitos = Array.from(
        { length: SERVICOS_MAXIMOS + 1 },
        (_, i) => `${String(i).padStart(8, '0')}-0000-4000-8000-000000000000`,
      );
      expect((await criar({ nomeExibicao: 'Ok', servicoIds: muitos })).status).toBe(400);
      expect(estado.profissionais).toHaveLength(3);
    });
  });

  describe('serviços: mesma mensagem para inativo novo, inexistente e alheio', () => {
    it('POST com serviço inativo novo, inexistente ou de outra barbearia é 400 e nada persiste', async () => {
      const respostas = await Promise.all(
        [SERVICO_NOVO_INATIVO, INEXISTENTE, SERVICO_ALHEIO].map((id) =>
          criar({ nomeExibicao: 'Novo', servicoIds: [SERVICO_ATIVO, id] }),
        ),
      );
      for (const r of respostas) {
        expect(r.status).toBe(400);
        expect(r.body.erros).toEqual([
          { campo: 'servicoIds', mensagem: MENSAGEM_SERVICOS_INVALIDOS },
        ]);
      }
      expect(estado.profissionais).toHaveLength(3);
    });

    it('PATCH que adiciona serviço inativo novo ou alheio é 400 e nada muda', async () => {
      for (const id of [SERVICO_NOVO_INATIVO, SERVICO_ALHEIO]) {
        const r = await alterar({ servicoIds: [SERVICO_ATIVO, SERVICO_INATIVO, id] });
        expect(r.status).toBe(400);
        expect(r.body.erros[0]).toEqual({
          campo: 'servicoIds',
          mensagem: MENSAGEM_SERVICOS_INVALIDOS,
        });
      }
      expect([...estado.profissionais[0]!.servicoIds].sort()).toEqual(
        [SERVICO_ATIVO, SERVICO_INATIVO].sort(),
      );
    });

    it('PATCH mantém serviço inativo já marcado (sem ser revalidado)', async () => {
      const r = await alterar({ servicoIds: [SERVICO_INATIVO] });
      expect(r.status).toBe(200);
      expect(r.body.servicos.map((s: { id: string }) => s.id)).toEqual([SERVICO_INATIVO]);
    });
  });

  describe('403 para cliente e barbeiro', () => {
    it('não criam, alteram, associam nem removem conta (403), e o estado não muda', async () => {
      for (const cabecalhos of [cliente, barbeiro]) {
        expect((await criar({ nomeExibicao: 'Intruso' }, cabecalhos)).status).toBe(403);
        expect((await alterar({ ativo: false }, cabecalhos)).status).toBe(403);
        expect((await associar('pessoa.ficticia@exemplo.invalid', cabecalhos)).status).toBe(403);
        expect((await remover(cabecalhos)).status).toBe(403);
      }
      expect(estado.profissionais[0]?.ativo).toBe(true);
      expect(estado.profissionais).toHaveLength(3);
      expect(estado.auditorias).toHaveLength(0);
    });
  });

  describe('404 para id malformado, alheio e inativo (quem não é administrador)', () => {
    it('id malformado é 404 em consulta e alteração', async () => {
      expect((await http().get('/v1/profissionais/nao-e-uuid').set(admin)).status).toBe(404);
      expect((await alterar({ ativo: false }, admin, 'nao-e-uuid')).status).toBe(404);
    });

    it('profissional de outra barbearia é 404 com o X-Barbearia de A', async () => {
      expect((await http().get(`/v1/profissionais/${PROF_ALHEIO}`).set(admin)).status).toBe(404);
      expect((await alterar({ ativo: false }, admin, PROF_ALHEIO)).status).toBe(404);
      expect(estado.profissionais[2]?.ativo).toBe(true);
    });

    it('inexistente é 404 para todos', async () => {
      expect((await http().get(`/v1/profissionais/${INEXISTENTE}`).set(admin)).status).toBe(404);
      expect((await alterar({ ativo: false }, admin, INEXISTENTE)).status).toBe(404);
    });

    it('inativo é 404 para cliente e barbeiro, mas o administrador vê', async () => {
      for (const cabecalhos of [cliente, barbeiro]) {
        expect((await http().get(`/v1/profissionais/${PROF_INATIVO}`).set(cabecalhos)).status).toBe(
          404,
        );
      }
      const r = await http().get(`/v1/profissionais/${PROF_INATIVO}`).set(admin);
      expect(r.status).toBe(200);
      expect(r.body.ativo).toBe(false);
    });

    it('inativo não aparece na listagem de cliente nem de barbeiro', async () => {
      for (const cabecalhos of [cliente, barbeiro]) {
        const r = await http().get('/v1/profissionais').set(cabecalhos);
        expect(r.body.itens.map((i: { id: string }) => i.id)).toEqual([PROF_ATIVO]);
      }
    });
  });

  describe('o que não administrador não recebe', () => {
    it('cliente e barbeiro não recebem contaAssociada nem serviços inativos (lista e detalhe)', async () => {
      for (const cabecalhos of [cliente, barbeiro]) {
        const lista = await http().get('/v1/profissionais').set(cabecalhos);
        expect(lista.status).toBe(200);
        const [unico] = lista.body.itens;
        expect(unico).not.toHaveProperty('contaAssociada');
        expect(unico.servicos.map((s: { id: string }) => s.id)).toEqual([SERVICO_ATIVO]);

        const detalhe = await http().get(`/v1/profissionais/${PROF_ATIVO}`).set(cabecalhos);
        expect(detalhe.body).not.toHaveProperty('contaAssociada');
        expect(detalhe.body.servicos.map((s: { id: string }) => s.id)).toEqual([SERVICO_ATIVO]);
      }
    });

    it('administrador recebe contaAssociada booleano e os serviços inativos marcados', async () => {
      const r = await http().get(`/v1/profissionais/${PROF_ATIVO}`).set(admin);
      expect(r.body.contaAssociada).toBe(false);
      expect(r.body.servicos.map((s: { id: string }) => s.id).sort()).toEqual(
        [SERVICO_ATIVO, SERVICO_INATIVO].sort(),
      );
    });

    it('a resposta do administrador não traz identificador nem e-mail da conta', async () => {
      const r = await http().get(`/v1/profissionais/${PROF_ATIVO}`).set(admin);
      expect(JSON.stringify(r.body)).not.toMatch(/conta-|@/);
    });
  });

  describe('sucesso de administrador', () => {
    it('POST cria ativo por padrão, com serviços ativos, e devolve 201', async () => {
      const r = await criar({ nomeExibicao: '  Dani   Nova ', servicoIds: [SERVICO_ATIVO] });
      expect(r.status).toBe(201);
      expect(r.body.nomeExibicao).toBe('Dani Nova');
      expect(r.body.ativo).toBe(true);
      expect(r.body.servicos.map((s: { id: string }) => s.id)).toEqual([SERVICO_ATIVO]);
      expect(r.body.contaAssociada).toBe(false);
    });

    it('PATCH sem mudança devolve 200 e não audita', async () => {
      const antes = estado.profissionais[0]!.atualizadoEm;
      const r = await alterar({ nomeExibicao: 'Ana Ativa', ativo: true });
      expect(r.status).toBe(200);
      expect(estado.auditorias).toHaveLength(0);
      expect(estado.profissionais[0]!.atualizadoEm).toBe(antes);
    });
  });
});
