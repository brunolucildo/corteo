import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import {
  SAIDA_DUPLICADO,
  SAIDA_ENTRADA_INVALIDA,
  SAIDA_ERRO,
  SAIDA_OK,
  executarCriarBarbearia,
} from './criar-barbearia.js';

describe('CLI criar-barbearia (função, PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let env: NodeJS.ProcessEnv;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    env = { DATABASE_ADMIN_URL: ambiente.urlAdmin };
  }, 180_000);

  afterAll(async () => {
    await ambiente?.parar();
  });

  async function rodar(argv: string[], ambienteDoProcesso: NodeJS.ProcessEnv = env) {
    const saida: string[] = [];
    const erro: string[] = [];
    const codigo = await executarCriarBarbearia(
      argv,
      ambienteDoProcesso,
      (l) => saida.push(l),
      (l) => erro.push(l),
    );
    return { codigo, saida: saida.join('\n'), erro: erro.join('\n') };
  }

  async function total(): Promise<number> {
    const r = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from barbearia',
    );
    return r.rows[0]?.n ?? -1;
  }

  it('dados válidos: cria, imprime o código gerado e sai com 0', async () => {
    const r = await rodar(['--nome', 'Barbearia Fictícia', '--fuso', 'America/Sao_Paulo']);
    expect(r.codigo).toBe(SAIDA_OK);
    const codigo = /Código de entrada: ([2-9A-HJKMNP-Z]{8})/.exec(r.saida)?.[1];
    expect(codigo).toBeDefined();
    const linha = await ambiente.poolAdmin.query(
      'select nome, fuso_horario, ativa from barbearia where codigo_entrada = $1',
      [codigo],
    );
    expect(linha.rows).toEqual([
      { nome: 'Barbearia Fictícia', fuso_horario: 'America/Sao_Paulo', ativa: true },
    ]);
  });

  it('código informado é usado; repetir o mesmo código falha por duplicidade sem efeito colateral', async () => {
    const antes = await total();
    const primeira = await rodar(['--nome', 'Primeira', '--fuso', 'UTC', '--codigo', 'abcd2345']);
    expect(primeira.codigo).toBe(SAIDA_OK);
    expect(primeira.saida).toContain('ABCD2345');
    expect(await total()).toBe(antes + 1);

    const segunda = await rodar(['--nome', 'Segunda', '--fuso', 'UTC', '--codigo', 'ABCD2345']);
    expect(segunda.codigo).toBe(SAIDA_DUPLICADO);
    expect(segunda.erro).toContain('já existe');
    expect(segunda.erro).not.toMatch(/Failed query|insert into|params|23505/i);
    expect(await total()).toBe(antes + 1);
  });

  it.each([
    ['fuso inválido', ['--nome', 'X', '--fuso', 'Marte/Olympus']],
    ['código inválido (com O)', ['--nome', 'X', '--fuso', 'UTC', '--codigo', 'ABCD234O']],
    ['código curto', ['--nome', 'X', '--fuso', 'UTC', '--codigo', 'ABC']],
    ['nome vazio', ['--nome', '  ', '--fuso', 'UTC']],
    ['sem nome', ['--fuso', 'UTC']],
    ['sem fuso', ['--nome', 'X']],
    ['opção desconhecida', ['--nome', 'X', '--fuso', 'UTC', '--forcar']],
    ['argumento solto', ['--nome', 'X', '--fuso', 'UTC', 'sobra']],
  ])('%s: saída ≠ 0, mensagem clara e nenhuma barbearia criada', async (_nome, argv) => {
    const antes = await total();
    const r = await rodar(argv);
    expect(r.codigo).toBe(SAIDA_ENTRADA_INVALIDA);
    expect(r.erro.length).toBeGreaterThan(0);
    expect(r.saida).not.toMatch(/Código de entrada/);
    expect(await total()).toBe(antes);
  });

  it('entrada inválida é recusada sem nem ler DATABASE_ADMIN_URL', async () => {
    const r = await rodar(['--nome', 'X', '--fuso', 'Marte/Olympus'], {});
    expect(r.codigo).toBe(SAIDA_ENTRADA_INVALIDA);
  });

  it('sem DATABASE_ADMIN_URL: erro claro, saída ≠ 0', async () => {
    const r = await rodar(['--nome', 'X', '--fuso', 'UTC'], {});
    expect(r.codigo).toBe(SAIDA_ERRO);
    expect(r.erro).toContain('DATABASE_ADMIN_URL');
  });

  it('banco indisponível: saída ≠ 0, sem vazar URL nem senha', async () => {
    const url = new URL(ambiente.urlAdmin);
    const senha = url.password;
    url.port = '1'; // porta fechada
    const r = await rodar(['--nome', 'X', '--fuso', 'UTC'], { DATABASE_ADMIN_URL: url.toString() });
    expect(r.codigo).toBe(SAIDA_ERRO);
    expect(r.erro).toContain('banco');
    expect(r.erro + r.saida).not.toContain(senha);
    expect(r.erro + r.saida).not.toContain('postgresql://');
  });

  it('--ajuda imprime o uso e sai com 0', async () => {
    const r = await rodar(['--ajuda']);
    expect(r.codigo).toBe(SAIDA_OK);
    expect(r.saida).toContain('--nome');
  });
});
