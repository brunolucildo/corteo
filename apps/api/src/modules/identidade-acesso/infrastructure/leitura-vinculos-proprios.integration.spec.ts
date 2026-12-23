import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../../../test/ambiente-banco.js';
import {
  ExecutorTransacionalPostgres,
  ContaInvalidaError,
} from '../../../infrastructure/executor-transacional-postgres.js';
import { LeituraVinculosPropriosPostgres } from './repositorio-vinculo-postgres.js';

// Dados FICTÍCIOS. Contas A, B e C (sem vínculo). Barbearias X e Y ativas; W ativa com vínculo de A
// inativo; Z inativa com vínculo ativo de B.
const BARBEARIA_X = '11111111-1111-4111-8111-111111111111';
const BARBEARIA_Y = '22222222-2222-4222-8222-222222222222';
const BARBEARIA_W = '44444444-4444-4444-8444-444444444444';
const BARBEARIA_Z = '55555555-5555-4555-8555-555555555555';

describe('GET /v1/vinculos: leitura dos vínculos da própria conta (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let pool: pg.Pool;
  let leitura: LeituraVinculosPropriosPostgres;
  let contaA: string;
  let contaB: string;
  let contaC: string;

  async function criarConta(nome: string, email: string): Promise<string> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      [nome, email, '$argon2id$ficticio'],
    );
    return r.rows[0]!.id;
  }

  async function criarBarbearia(
    id: string,
    nome: string,
    codigo: string,
    ativa: boolean,
  ): Promise<void> {
    await ambiente.poolAdmin.query(
      'insert into barbearia (id, nome, codigo_entrada, fuso_horario, ativa) values ($1, $2, $3, $4, $5)',
      [id, nome, codigo, 'UTC', ativa],
    );
  }

  async function criarVinculo(
    barbearia: string,
    conta: string,
    papel: 'cliente' | 'barbeiro' | 'administrador',
    ativo: boolean,
  ): Promise<void> {
    await ambiente.poolAdmin.query(
      'insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em) values ($1, $2, $3, $4, now(), now())',
      [barbearia, conta, papel, ativo],
    );
  }

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    pool = new pg.Pool({ connectionString: ambiente.urlApp, max: 2 });
    pool.on('error', () => undefined);
    leitura = new LeituraVinculosPropriosPostgres(new ExecutorTransacionalPostgres(pool));

    contaA = await criarConta('Ana Ficticia', 'ana.proprios@exemplo.invalid');
    contaB = await criarConta('Bia Ficticia', 'bia.proprios@exemplo.invalid');
    contaC = await criarConta('Caio Ficticio', 'caio.proprios@exemplo.invalid');
    await criarBarbearia(BARBEARIA_X, 'Barbearia Xis Ficticia', 'XXXX2345', true);
    await criarBarbearia(BARBEARIA_Y, 'Barbearia Ipsilon Ficticia', 'YYYY2345', true);
    await criarBarbearia(BARBEARIA_W, 'Barbearia Dubliu Ficticia', 'WWWW2345', true);
    await criarBarbearia(BARBEARIA_Z, 'Barbearia Zeta Ficticia', 'ZZZZ2345', false);

    // Conta A: 2 vínculos ativos (X cliente, Y administrador) e 1 inativo (W).
    await criarVinculo(BARBEARIA_X, contaA, 'cliente', true);
    await criarVinculo(BARBEARIA_Y, contaA, 'administrador', true);
    await criarVinculo(BARBEARIA_W, contaA, 'barbeiro', false);
    // Conta B: vínculo ativo em X (outra conta na mesma barbearia) e em Z, que está inativa.
    await criarVinculo(BARBEARIA_X, contaB, 'barbeiro', true);
    await criarVinculo(BARBEARIA_Z, contaB, 'administrador', true);
    // Conta C: sem nenhum vínculo.
  }, 180_000);

  afterAll(async () => {
    await pool?.end().catch(() => undefined);
    await ambiente?.parar();
  });

  it('conta com 2 vínculos ativos e 1 inativo recebe 2 itens, com nome e papel', async () => {
    const itens = await leitura.listarAtivos(contaA);

    expect(itens).toHaveLength(2);
    expect(itens).toEqual(
      expect.arrayContaining([
        { barbeariaId: BARBEARIA_X, barbeariaNome: 'Barbearia Xis Ficticia', papel: 'cliente' },
        {
          barbeariaId: BARBEARIA_Y,
          barbeariaNome: 'Barbearia Ipsilon Ficticia',
          papel: 'administrador',
        },
      ]),
    );
    // Só os campos previstos: nada de id de vínculo, conta ou e-mail.
    for (const item of itens)
      expect(Object.keys(item).sort()).toEqual(['barbeariaId', 'barbeariaNome', 'papel']);
  });

  it('barbearia inativa é omitida, mesmo com vínculo ativo', async () => {
    const itens = await leitura.listarAtivos(contaB);

    expect(itens).toEqual([
      { barbeariaId: BARBEARIA_X, barbeariaNome: 'Barbearia Xis Ficticia', papel: 'barbeiro' },
    ]);
  });

  it('nenhum vínculo de outra conta aparece na lista', async () => {
    const itensA = await leitura.listarAtivos(contaA);
    const itensB = await leitura.listarAtivos(contaB);

    expect(itensA.map((i) => i.barbeariaId)).not.toContain(BARBEARIA_Z);
    expect(itensA.map((i) => i.barbeariaId)).not.toContain(BARBEARIA_W);
    expect(itensB.map((i) => i.barbeariaId)).not.toContain(BARBEARIA_Y);
    expect(itensB.map((i) => i.barbeariaId)).not.toContain(BARBEARIA_W);
  });

  it('conta sem vínculo recebe lista vazia', async () => {
    await expect(leitura.listarAtivos(contaC)).resolves.toEqual([]);
  });

  it('conta que não existe também recebe lista vazia (sem revelar nada)', async () => {
    await expect(leitura.listarAtivos('66666666-6666-4666-8666-666666666666')).resolves.toEqual([]);
  });

  it('contaId que não é UUID é recusado antes do banco', async () => {
    await expect(leitura.listarAtivos('nao-e-um-uuid')).rejects.toBeInstanceOf(ContaInvalidaError);
  });
});
