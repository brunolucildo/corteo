import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { gerarCpf, pontuarCpf } from '../../../../test/cpf-ficticio.js';
import { AppModule } from '../../../app.module.js';
import { ConsultarFusoDaBarbearia } from '../../../nucleo/barbearia/application/consultar-fuso-da-barbearia.js';
import { SondaBanco } from '../../../infrastructure/sonda-banco.js';
import {
  ExecutorTransacional,
  type TransacaoBanco,
} from '../../../shared/executor-transacional.js';
import { ResolvedorVinculo, VerificadorAcesso } from '../../../shared/autenticacao/index.js';
import type { Papel } from '../../../shared/autenticacao/papel.js';
import { configurarApp } from '../../../shared/configurar-app.js';
import { CpfRepetidoError } from '../application/erros.js';
import { RepositorioCliente, type AuditoriaCliente } from '../application/portas.js';

// Tipos derivados do contrato do repositório: a apresentação só importa a aplicação (depcruise).
type Cliente = NonNullable<Awaited<ReturnType<RepositorioCliente['buscarPorId']>>>;
type DadosCliente = Parameters<RepositorioCliente['inserir']>[2];
type AlteracaoDeCliente = Parameters<RepositorioCliente['atualizar']>[3];

// Dados FICTÍCIOS. HTTP real (guardas, validação, mapeamento de erro e DTO) sem Docker: a gravação é um
// dublê em memória. A persistência real, RLS, grants e travas estão em infrastructure/*.integration.spec.ts.
const BARBEARIA_A = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_B = '22222222-2222-4222-8222-222222222222';
const CLIENTE_ATIVO = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const CLIENTE_INATIVO = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CLIENTE_ALHEIO = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const INEXISTENTE = '99999999-9999-4999-8999-999999999999';
const AGORA = new Date('2026-12-22T12:00:00.000Z');

// Sentinelas: nenhum deles pode aparecer em resposta de erro, log ou auditoria.
const CPF_SENTINELA = gerarCpf();
const CPF_ANA = gerarCpf();
const CPF_INATIVO = gerarCpf();
const CPF_ALHEIO = gerarCpf();
const NOME_SENTINELA = 'Sentinela Ficticia Zeta';
const EMAIL_SENTINELA = 'sentinela.zeta@exemplo.invalid';
const TELEFONE_SENTINELA_DIGITOS = '900001234';
const NASCIMENTO_SENTINELA = '1987-03-14';
const SENTINELAS = [
  CPF_SENTINELA,
  pontuarCpf(CPF_SENTINELA),
  NOME_SENTINELA,
  EMAIL_SENTINELA,
  TELEFONE_SENTINELA_DIGITOS,
  NASCIMENTO_SENTINELA,
];

const CONTAS: Record<string, string> = {
  'token-admin': 'conta-admin',
  'token-cliente': 'conta-cliente',
  'token-barbeiro': 'conta-barbeiro',
};
/** Papel de cada conta só na barbearia A. Na B, ninguém tem vínculo. */
const PAPEIS: Record<string, Papel> = {
  'conta-admin': 'administrador',
  'conta-cliente': 'cliente',
  'conta-barbeiro': 'barbeiro',
};

interface Registro extends Cliente {
  barbeariaId: string;
}

const estado: {
  clientes: Registro[];
  auditorias: AuditoriaCliente[];
  falharAoEscrever: boolean;
} = { clientes: [], auditorias: [], falharAoEscrever: false };

function clienteBase(parcial: Partial<Registro> & Pick<Registro, 'id' | 'barbeariaId'>): Registro {
  return {
    nome: 'Cliente Ficticio',
    telefone: null,
    email: null,
    cpf: null,
    dataNascimento: null,
    ativo: true,
    contaId: null,
    criadoEm: AGORA,
    atualizadoEm: AGORA,
    ...parcial,
  };
}

function reiniciar(): void {
  estado.auditorias = [];
  estado.falharAoEscrever = false;
  estado.clientes = [
    clienteBase({
      id: CLIENTE_ATIVO,
      barbeariaId: BARBEARIA_A,
      nome: 'Ana Ativa',
      cpf: CPF_ANA,
      telefone: '+5511999990000',
      email: 'ana.ativa@exemplo.invalid',
      dataNascimento: '1990-05-01',
    }),
    clienteBase({
      id: CLIENTE_INATIVO,
      barbeariaId: BARBEARIA_A,
      nome: 'Bruno Inativo',
      ativo: false,
      cpf: CPF_INATIVO,
    }),
    clienteBase({
      id: CLIENTE_ALHEIO,
      barbeariaId: BARBEARIA_B,
      nome: 'Carla Alheia',
      cpf: CPF_ALHEIO,
    }),
  ];
}

function visivel(registro: Registro): Cliente {
  return {
    id: registro.id,
    contaId: registro.contaId,
    nome: registro.nome,
    telefone: registro.telefone,
    email: registro.email,
    cpf: registro.cpf,
    dataNascimento: registro.dataNascimento,
    ativo: registro.ativo,
    criadoEm: registro.criadoEm,
    atualizadoEm: registro.atualizadoEm,
  };
}

/** Mesma regra do banco: CPF único por barbearia, ativo ou inativo. */
function verificarCpf(barbeariaId: string, cpf: string | null, ignorar?: string): void {
  if (cpf === null) return;
  const repetido = estado.clientes.some(
    (c) => c.barbeariaId === barbeariaId && c.cpf === cpf && c.id !== ignorar,
  );
  if (repetido) throw new CpfRepetidoError();
}

class RepositorioEmMemoria extends RepositorioCliente {
  async inserir(_tx: TransacaoBanco, barbeariaId: string, dados: DadosCliente, agora: Date) {
    if (estado.falharAoEscrever) {
      // Erro que carrega dado pessoal de propósito: a resposta e o log não podem repeti-lo.
      throw new Error(`falha simulada de banco ${CPF_SENTINELA} ${NOME_SENTINELA}`);
    }
    verificarCpf(barbeariaId, dados.cpf);
    const novo = clienteBase({
      id: `10000000-0000-4000-8000-${String(estado.clientes.length + 1).padStart(12, '0')}`,
      barbeariaId,
      ...dados,
      criadoEm: agora,
      atualizadoEm: agora,
    });
    estado.clientes.push(novo);
    return visivel(novo);
  }

  async inserirDaConta() {
    return undefined;
  }

  async buscarPorId(_tx: TransacaoBanco, barbeariaId: string, id: string) {
    const achado = estado.clientes.find((c) => c.barbeariaId === barbeariaId && c.id === id);
    return achado && visivel(achado);
  }

  async travar(tx: TransacaoBanco, barbeariaId: string, id: string) {
    return this.buscarPorId(tx, barbeariaId, id);
  }

  async atualizar(
    _tx: TransacaoBanco,
    barbeariaId: string,
    id: string,
    mudancas: AlteracaoDeCliente,
    agora: Date,
  ) {
    if (estado.falharAoEscrever) throw new Error(`falha simulada ${CPF_SENTINELA}`);
    verificarCpf(barbeariaId, mudancas.cpf ?? null, id);
    const alvo = estado.clientes.find((c) => c.barbeariaId === barbeariaId && c.id === id);
    if (!alvo) throw new Error('cliente_alterado_ausente');
    Object.assign(alvo, mudancas, { atualizadoEm: agora });
    return visivel(alvo);
  }

  async listar(
    _tx: TransacaoBanco,
    barbeariaId: string,
    {
      pagina,
      tamanho,
      estado: filtro = 'ativos',
    }: { pagina: number; tamanho: number; estado?: string },
  ) {
    const filtrados = estado.clientes
      .filter((c) => c.barbeariaId === barbeariaId)
      .filter((c) => filtro === 'todos' || c.ativo === (filtro === 'ativos'));
    return {
      itens: filtrados.slice((pagina - 1) * tamanho, pagina * tamanho).map(visivel),
      total: filtrados.length,
    };
  }

  async auditar(_tx: TransacaoBanco, _barbeariaId: string, registro: AuditoriaCliente) {
    estado.auditorias.push(registro);
  }
}

describe('clientes: HTTP (app, sem Docker)', () => {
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
      .overrideProvider(ConsultarFusoDaBarbearia)
      .useValue({ executar: async () => 'America/Sao_Paulo' })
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
      .overrideProvider(RepositorioCliente)
      .useValue(new RepositorioEmMemoria())
      .compile();
    app = modulo.createNestApplication();
    configurarApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(() => reiniciar());
  afterEach(() => vi.restoreAllMocks());

  const admin = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA_A };
  const cliente = { Authorization: 'Bearer token-cliente', 'X-Barbearia': BARBEARIA_A };
  const barbeiro = { Authorization: 'Bearer token-barbeiro', 'X-Barbearia': BARBEARIA_A };
  const adminDeOutra = { Authorization: 'Bearer token-admin', 'X-Barbearia': BARBEARIA_B };
  const http = () => request(app.getHttpServer());

  const listar = (cabecalhos: Record<string, string> = admin, query = '') =>
    http().get(`/v1/clientes${query}`).set(cabecalhos);
  const consultar = (cabecalhos: Record<string, string> = admin, id = CLIENTE_ATIVO) =>
    http().get(`/v1/clientes/${id}`).set(cabecalhos);
  const criar = (corpo: unknown, cabecalhos: Record<string, string> = admin) =>
    http()
      .post('/v1/clientes')
      .set(cabecalhos)
      .send(corpo as object);
  const alterar = (
    corpo: unknown,
    cabecalhos: Record<string, string> = admin,
    id = CLIENTE_ATIVO,
  ) =>
    http()
      .patch(`/v1/clientes/${id}`)
      .set(cabecalhos)
      .send(corpo as object);

  /** As quatro rotas, com o cabeçalho e o corpo informados. */
  const rotas = (cabecalhos: Record<string, string>) =>
    [
      ['GET /v1/clientes', () => listar(cabecalhos)],
      ['GET /v1/clientes/{id}', () => consultar(cabecalhos)],
      ['POST /v1/clientes', () => criar({ nome: 'Novo Ficticio' }, cabecalhos)],
      ['PATCH /v1/clientes/{id}', () => alterar({ ativo: false }, cabecalhos)],
    ] as const;

  describe('autenticação e papéis', () => {
    it('401 nas quatro rotas sem token', async () => {
      const semToken = { 'X-Barbearia': BARBEARIA_A };
      for (const [nome, chamada] of rotas(semToken)) {
        const r = await chamada();
        expect(r.status, nome).toBe(401);
      }
    });

    it('401 com token inválido', async () => {
      const r = await listar({
        Authorization: 'Bearer token-invalido',
        'X-Barbearia': BARBEARIA_A,
      });
      expect(r.status).toBe(401);
    });

    it.each([
      ['barbeiro', barbeiro],
      ['cliente', cliente],
    ])('403 para %s nas quatro rotas', async (_papel, cabecalhos) => {
      for (const [nome, chamada] of rotas(cabecalhos)) {
        const r = await chamada();
        expect(r.status, nome).toBe(403);
      }
    });

    it('403 para administrador sem vínculo na barbearia B (X-Barbearia de outra)', async () => {
      for (const [nome, chamada] of rotas(adminDeOutra)) {
        const r = await chamada();
        expect(r.status, nome).toBe(403);
      }
    });

    it('400 sem o cabeçalho X-Barbearia (administrador)', async () => {
      const r = await listar({ Authorization: 'Bearer token-admin' });
      expect(r.status).toBe(400);
    });
  });

  describe('cabeçalhos de resposta', () => {
    it('Cache-Control: no-store nas quatro rotas (sucesso)', async () => {
      const respostas = [
        await listar(),
        await consultar(),
        await criar({ nome: 'Dados Ficticios' }),
        await alterar({ ativo: true }),
      ];
      for (const r of respostas) {
        expect(r.headers['cache-control']).toBe('no-store');
      }
    });

    it('Cache-Control: no-store também nas respostas de erro de rota protegida', async () => {
      const r = await consultar(admin, INEXISTENTE);
      expect(r.status).toBe(404);
      expect(r.headers['cache-control']).toBe('no-store');
    });
  });

  describe('contaId nunca sai e é ignorado', () => {
    it('POST com contaId: a resposta não o traz e o cadastro não fica ligado à conta enviada', async () => {
      const r = await criar({ nome: 'Ignora Conta', contaId: 'conta-do-atacante' });
      expect(r.status).toBe(201);
      expect(r.body).not.toHaveProperty('contaId');
      expect(JSON.stringify(r.body)).not.toContain('conta-do-atacante');
      expect(estado.clientes.find((c) => c.nome === 'Ignora Conta')?.contaId).toBeNull();
      expect(estado.auditorias.at(-1)?.atorContaId).toBe('conta-admin');
    });

    it('PATCH com contaId: ignorado, a resposta não o traz', async () => {
      const r = await alterar({ nome: 'Ana Renomeada', contaId: 'conta-do-atacante' });
      expect(r.status).toBe(200);
      expect(r.body).not.toHaveProperty('contaId');
      expect(JSON.stringify(r.body)).not.toContain('conta-do-atacante');
      expect(estado.clientes.find((c) => c.id === CLIENTE_ATIVO)?.contaId).toBeNull();
    });

    it('GET de lista e de detalhe não expõem contaId', async () => {
      const lista = await listar();
      const detalhe = await consultar();
      expect(JSON.stringify(lista.body)).not.toMatch(/contaId/);
      expect(JSON.stringify(detalhe.body)).not.toMatch(/contaId/);
    });
  });

  describe('validação: 400 com erro por campo', () => {
    it('recusa cada campo inválido e aponta o campo', async () => {
      const r = await criar({
        nome: '   ',
        telefone: '123',
        email: 'nao-e-email',
        cpf: '111.111.111-11',
        dataNascimento: '2999-01-01',
        ativo: 'sim',
      });
      expect(r.status).toBe(400);
      const campos = (r.body.erros as { campo: string }[]).map((e) => e.campo).sort();
      expect(campos).toEqual(['ativo', 'cpf', 'dataNascimento', 'email', 'nome', 'telefone']);
    });

    it('nome ausente é 400 em "nome"', async () => {
      const r = await criar({});
      expect(r.status).toBe(400);
      expect((r.body.erros as { campo: string }[]).map((e) => e.campo)).toContain('nome');
    });

    it('PATCH vazio é 400', async () => {
      const r = await alterar({});
      expect(r.status).toBe(400);
      expect((r.body.erros as { campo: string }[])[0]?.campo).toBe('nome');
    });

    it('PATCH com nome vazio é 400', async () => {
      const r = await alterar({ nome: '' });
      expect(r.status).toBe(400);
      expect((r.body.erros as { campo: string }[]).map((e) => e.campo)).toContain('nome');
    });

    it('lista com ordenação, estado ou paginação inválidos é 400', async () => {
      expect((await listar(admin, '?estado=qualquer')).status).toBe(400);
      expect((await listar(admin, '?ordenar=cpf')).status).toBe(400);
      expect((await listar(admin, '?pagina=0')).status).toBe(400);
    });
  });

  describe('404 único', () => {
    it('id malformado, inexistente e de outra barbearia dão a MESMA resposta', async () => {
      const respostas = [
        await consultar(admin, 'nao-e-uuid'),
        await consultar(admin, INEXISTENTE),
        await consultar(admin, CLIENTE_ALHEIO),
        await alterar({ ativo: true }, admin, 'nao-e-uuid'),
        await alterar({ ativo: true }, admin, INEXISTENTE),
        await alterar({ ativo: true }, admin, CLIENTE_ALHEIO),
      ];
      // `instance` ecoa o caminho pedido e `correlationId` é único por requisição: ficam de fora.
      const forma = (r: { body: Record<string, unknown> }) => {
        const { type, title, status, detail } = r.body;
        return JSON.stringify({ type, title, status, detail });
      };
      for (const r of respostas) {
        expect(r.status).toBe(404);
        expect(r.body['erros']).toBeUndefined();
      }
      const formas = new Set(respostas.map(forma));
      expect(formas.size).toBe(1);
      expect(JSON.stringify(respostas[0]?.body)).not.toContain('Carla Alheia');
    });
  });

  describe('forma das respostas e CPF', () => {
    it('lista traz CPF mascarado e não traz CPF completo nem data de nascimento', async () => {
      const r = await listar();
      expect(r.status).toBe(200);
      const item = (r.body.itens as Record<string, unknown>[]).find(
        (i) => i['id'] === CLIENTE_ATIVO,
      );
      expect(item?.['cpfMascarado']).toBe(`***.***.***-${CPF_ANA.slice(-2)}`);
      expect(item).not.toHaveProperty('cpf');
      expect(item).not.toHaveProperty('dataNascimento');
      expect(JSON.stringify(r.body)).not.toContain(CPF_ANA);
    });

    it('detalhe traz CPF completo e data de nascimento (só ele)', async () => {
      const r = await consultar();
      expect(r.status).toBe(200);
      expect(r.body.cpf).toBe(CPF_ANA);
      expect(r.body.dataNascimento).toBe('1990-05-01');
      expect(r.body).not.toHaveProperty('cpfMascarado');
    });

    it('POST e PATCH respondem no formato da lista (CPF mascarado)', async () => {
      const criado = await criar({ nome: 'Forma Lista', cpf: pontuarCpf(CPF_SENTINELA) });
      expect(criado.status).toBe(201);
      expect(criado.body.cpfMascarado).toBe(`***.***.***-${CPF_SENTINELA.slice(-2)}`);
      expect(criado.body).not.toHaveProperty('cpf');
      const alterado = await alterar({ telefone: '(11) 99999-0000' });
      expect(alterado.body).not.toHaveProperty('cpf');
      expect(alterado.body.cpfMascarado).toBe(`***.***.***-${CPF_ANA.slice(-2)}`);
    });
  });

  describe('409 de CPF e PII fora de respostas e logs', () => {
    it('CPF repetido na barbearia é 409 com mensagem fixa, sem nome nem id do outro cadastro', async () => {
      const r = await criar({ nome: 'Segunda Pessoa', cpf: CPF_ANA });
      expect(r.status).toBe(409);
      expect(r.body.detail).toBe(
        'Já existe um cliente com este CPF nesta barbearia, ativo ou inativo.',
      );
      expect(r.body.erros).toEqual([
        {
          campo: 'cpf',
          mensagem: 'Já existe um cliente com este CPF nesta barbearia, ativo ou inativo.',
        },
      ]);
      const texto = JSON.stringify(r.body);
      expect(texto).not.toContain('Ana Ativa');
      expect(texto).not.toContain(CLIENTE_ATIVO);
      expect(texto).not.toContain(CPF_ANA);
    });

    it('CPF de cliente INATIVO da mesma barbearia também é 409 em PATCH', async () => {
      const r = await alterar({ cpf: CPF_INATIVO }, admin, CLIENTE_ATIVO);
      expect(r.status).toBe(409);
    });

    it('CPF de cliente de OUTRA barbearia não conflita (aceito)', async () => {
      const r = await alterar({ cpf: CPF_ALHEIO }, admin, CLIENTE_ATIVO);
      expect(r.status).toBe(200);
    });

    it('400 e 409 não repetem os valores enviados', async () => {
      const invalido = await criar({
        nome: NOME_SENTINELA,
        email: 'sem-arroba.sentinela',
        telefone: `(11) ${TELEFONE_SENTINELA_DIGITOS.slice(0, 5)}-${TELEFONE_SENTINELA_DIGITOS.slice(5)}`,
        cpf: pontuarCpf('12345678900'),
        dataNascimento: '2999-' + NASCIMENTO_SENTINELA.slice(5),
      });
      expect(invalido.status).toBe(400);
      for (const s of [NOME_SENTINELA, '12345678900']) {
        expect(JSON.stringify(invalido.body)).not.toContain(s);
      }
    });

    it('nenhum dado pessoal de sentinela aparece em logs nem em respostas de sucesso e erro', async () => {
      const escritas: string[] = [];
      vi.spyOn(process.stdout, 'write').mockImplementation((trecho: unknown) => {
        escritas.push(String(trecho));
        return true;
      });
      vi.spyOn(process.stderr, 'write').mockImplementation((trecho: unknown) => {
        escritas.push(String(trecho));
        return true;
      });

      const corpo = {
        nome: NOME_SENTINELA,
        email: EMAIL_SENTINELA,
        telefone: '(11) 90000-1234',
        cpf: pontuarCpf(CPF_SENTINELA),
        dataNascimento: NASCIMENTO_SENTINELA,
      };
      const ok = await criar(corpo);
      expect(ok.status).toBe(201);
      const dup = await criar({ ...corpo, nome: 'Outra Pessoa', email: undefined });
      expect(dup.status).toBe(409);
      const invalido = await criar({ ...corpo, cpf: '000' });
      expect(invalido.status).toBe(400);
      await listar();
      await consultar(admin, ok.body.id as string);

      const registrado = escritas.join('');
      // Guarda contra falso verde: a espionagem precisa ter capturado as linhas de log.
      expect(registrado).toContain('"mensagem":"requisicao"');
      for (const s of SENTINELAS) {
        expect(registrado.includes(s), `log contém sentinela`).toBe(false);
      }
    });

    it('500 (falha de banco na escrita): corpo e log sem dado pessoal', async () => {
      estado.falharAoEscrever = true;
      const escritas: string[] = [];
      vi.spyOn(process.stdout, 'write').mockImplementation((trecho: unknown) => {
        escritas.push(String(trecho));
        return true;
      });
      vi.spyOn(process.stderr, 'write').mockImplementation((trecho: unknown) => {
        escritas.push(String(trecho));
        return true;
      });

      const r = await criar({ nome: NOME_SENTINELA, cpf: pontuarCpf(CPF_SENTINELA) });
      expect(r.status).toBe(500);
      const texto = JSON.stringify(r.body) + escritas.join('');
      for (const s of SENTINELAS) {
        expect(texto.includes(s), 'resposta ou log contém sentinela').toBe(false);
      }
      expect(estado.auditorias).toHaveLength(0);
    });
  });

  describe('lista de clientes (dublê): estado padrão é ativos', () => {
    it('padrão mostra só ativos; estado=todos inclui inativos', async () => {
      const ativos = await listar();
      expect((ativos.body.itens as { id: string }[]).map((i) => i.id)).not.toContain(
        CLIENTE_INATIVO,
      );
      const todos = await listar(admin, '?estado=todos');
      expect((todos.body.itens as { id: string }[]).map((i) => i.id)).toContain(CLIENTE_INATIVO);
    });
  });
});
