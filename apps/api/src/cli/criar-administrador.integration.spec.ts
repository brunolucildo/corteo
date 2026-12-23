import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import {
  SAIDA_ENTRADA_INVALIDA,
  SAIDA_ERRO,
  SAIDA_JA_VINCULADA,
  SAIDA_NAO_ENCONTRADO,
  SAIDA_OK,
  executarCriarAdministrador,
} from './criar-administrador.js';

// Dados FICTÍCIOS. Barbearia ativa ABCD2345 (com um cliente), barbearia inativa PAUS2345.
const CODIGO_ATIVA = 'ABCD2345';
const CODIGO_INATIVA = 'PAUS2345';
const CODIGO_INEXISTENTE = 'ZZZZ2345';
const EMAIL_CLIENTE = 'cliente.cli@exemplo.invalid';
const EMAIL_NOVA = 'nova.cli@exemplo.invalid';
const EMAIL_INATIVA = 'inativa.cli@exemplo.invalid';
const EMAIL_FALHA = 'falha.cli@exemplo.invalid';
const EMAIL_INEXISTENTE = 'ninguem.cli@exemplo.invalid';

describe('CLI vinculo:criar-administrador (função, PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;
  let env: NodeJS.ProcessEnv;
  let idAtiva: string;
  let idCliente: string;
  const contas = new Map<string, string>();

  async function criarConta(email: string): Promise<void> {
    const r = await ambiente.poolAdmin.query<{ id: string }>(
      'insert into conta (nome, email, senha_hash, criada_em) values ($1, $2, $3, now()) returning id',
      ['Pessoa Ficticia', email, '$argon2id$ficticio'],
    );
    contas.set(email, r.rows[0]!.id);
  }

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
    env = { DATABASE_ADMIN_URL: ambiente.urlAdmin };
    const ativa = await ambiente.poolAdmin.query<{ id: string }>(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Ficticia', $1, 'UTC', true) returning id`,
      [CODIGO_ATIVA],
    );
    idAtiva = ativa.rows[0]!.id;
    await ambiente.poolAdmin.query(
      `insert into barbearia (nome, codigo_entrada, fuso_horario, ativa)
       values ('Barbearia Inativa Ficticia', $1, 'UTC', false)`,
      [CODIGO_INATIVA],
    );
    for (const email of [EMAIL_CLIENTE, EMAIL_NOVA, EMAIL_INATIVA, EMAIL_FALHA]) {
      await criarConta(email);
    }
    idCliente = idAtiva;
    await ambiente.poolAdmin.query(
      `insert into vinculo (tenant_id, conta_id, papel, ativo, criado_em, atualizado_em)
       values ($1, $2, 'cliente', true, now(), now())`,
      [idCliente, contas.get(EMAIL_CLIENTE)],
    );
  }, 180_000);

  afterAll(async () => {
    await ambiente?.parar();
  });

  async function rodar(argv: string[], ambienteDoProcesso: NodeJS.ProcessEnv = env) {
    const saida: string[] = [];
    const erro: string[] = [];
    const codigo = await executarCriarAdministrador(
      argv,
      ambienteDoProcesso,
      (l) => saida.push(l),
      (l) => erro.push(l),
    );
    return { codigo, saida: saida.join('\n'), erro: erro.join('\n') };
  }

  async function contagens(): Promise<{ vinculos: number; auditorias: number }> {
    const v = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from vinculo',
    );
    const a = await ambiente.poolAdmin.query<{ n: number }>(
      'select count(*)::int as n from auditoria',
    );
    return { vinculos: v.rows[0]!.n, auditorias: a.rows[0]!.n };
  }

  async function vinculoDe(email: string): Promise<{ papel: string; ativo: boolean }[]> {
    const r = await ambiente.poolAdmin.query<{ papel: string; ativo: boolean }>(
      'select papel, ativo from vinculo where conta_id = $1',
      [contas.get(email)],
    );
    return r.rows;
  }

  it.each([
    ['sem --email', ['--codigo', CODIGO_ATIVA]],
    ['sem --codigo', ['--email', EMAIL_NOVA]],
    ['e-mail inválido', ['--email', 'nao-e-um-email', '--codigo', CODIGO_ATIVA]],
    ['código curto', ['--email', EMAIL_NOVA, '--codigo', 'ABC']],
    ['código com caractere fora do alfabeto (O)', ['--email', EMAIL_NOVA, '--codigo', 'ABCD234O']],
    ['opção desconhecida', ['--email', EMAIL_NOVA, '--codigo', CODIGO_ATIVA, '--forcar']],
    ['argumento solto', ['--email', EMAIL_NOVA, '--codigo', CODIGO_ATIVA, 'sobra']],
  ])('%s: saída 2, nada gravado e sem o e-mail na saída', async (_nome, argv) => {
    const antes = await contagens();

    const r = await rodar(argv);

    expect(r.codigo).toBe(SAIDA_ENTRADA_INVALIDA);
    expect(r.erro.length).toBeGreaterThan(0);
    expect(r.erro + r.saida).not.toContain(EMAIL_NOVA);
    expect(await contagens()).toEqual(antes);
  });

  it('sem DATABASE_ADMIN_URL: saída 1 com mensagem clara', async () => {
    const r = await rodar(['--email', EMAIL_NOVA, '--codigo', CODIGO_ATIVA], {});

    expect(r.codigo).toBe(SAIDA_ERRO);
    expect(r.erro).toContain('DATABASE_ADMIN_URL');
  });

  it('banco indisponível: saída 1, sem vazar URL, senha nem e-mail', async () => {
    const url = new URL(ambiente.urlAdmin);
    const senha = url.password;
    url.port = '1';

    const r = await rodar(['--email', EMAIL_NOVA, '--codigo', CODIGO_ATIVA], {
      DATABASE_ADMIN_URL: url.toString(),
    });

    expect(r.codigo).toBe(SAIDA_ERRO);
    expect(r.erro).toContain('banco');
    const tudo = r.erro + r.saida;
    expect(tudo).not.toContain(senha);
    expect(tudo).not.toContain('postgresql://');
    expect(tudo).not.toContain(EMAIL_NOVA);
  });

  it('conta inexistente: saída 4 e nada criado', async () => {
    const antes = await contagens();

    const r = await rodar(['--email', EMAIL_INEXISTENTE, '--codigo', CODIGO_ATIVA]);

    expect(r.codigo).toBe(SAIDA_NAO_ENCONTRADO);
    expect(r.erro).toContain('Conta não encontrada');
    expect(await contagens()).toEqual(antes);
  });

  it('código de barbearia inexistente: saída 4 e nada criado', async () => {
    const antes = await contagens();

    const r = await rodar(['--email', EMAIL_NOVA, '--codigo', CODIGO_INEXISTENTE]);

    expect(r.codigo).toBe(SAIDA_NAO_ENCONTRADO);
    expect(r.erro).toContain('Barbearia não encontrada');
    expect(await contagens()).toEqual(antes);
  });

  it('barbearia inativa: recusada com saída 4, sem vínculo nem auditoria', async () => {
    const antes = await contagens();

    const r = await rodar(['--email', EMAIL_INATIVA, '--codigo', CODIGO_INATIVA]);

    expect(r.codigo).toBe(SAIDA_NAO_ENCONTRADO);
    expect(await vinculoDe(EMAIL_INATIVA)).toEqual([]);
    expect(await contagens()).toEqual(antes);
  });

  it('conta que já é cliente da barbearia: saída 3, papel intacto, sem auditoria', async () => {
    const antes = await contagens();

    const r = await rodar(['--email', EMAIL_CLIENTE, '--codigo', CODIGO_ATIVA]);

    expect(r.codigo).toBe(SAIDA_JA_VINCULADA);
    expect(r.erro).toContain('nada foi alterado');
    expect(await vinculoDe(EMAIL_CLIENTE)).toEqual([{ papel: 'cliente', ativo: true }]);
    expect(await contagens()).toEqual(antes);
  });

  it('conta nova: saída 0, vínculo de administrador e auditoria gravados juntos', async () => {
    const antes = await contagens();

    const r = await rodar([
      '--email',
      EMAIL_NOVA.toUpperCase(),
      '--codigo',
      CODIGO_ATIVA.toLowerCase(),
    ]);

    expect(r.codigo).toBe(SAIDA_OK);
    expect(r.saida).toContain(`Barbearia: ${idAtiva}`);
    expect(r.saida + r.erro).not.toContain(EMAIL_NOVA);
    expect(await vinculoDe(EMAIL_NOVA)).toEqual([{ papel: 'administrador', ativo: true }]);
    expect(await contagens()).toEqual({
      vinculos: antes.vinculos + 1,
      auditorias: antes.auditorias + 1,
    });

    const aud = await ambiente.poolAdmin.query<{
      grupo: string;
      acao: string;
      ator_tipo: string;
      ator_conta_id: string | null;
      alvo_tipo: string;
      alvo_id: string;
      detalhes: Record<string, unknown>;
      tenant_id: string;
    }>(
      `select a.grupo, a.acao, a.ator_tipo, a.ator_conta_id, a.alvo_tipo, a.alvo_id, a.detalhes, a.tenant_id
         from auditoria a
        where a.tenant_id = $1 and a.alvo_tipo = 'vinculo'
        order by a.ocorrida_em desc limit 1`,
      [idAtiva],
    );
    const vinc = await ambiente.poolAdmin.query<{ id: string }>(
      'select id from vinculo where conta_id = $1',
      [contas.get(EMAIL_NOVA)],
    );
    expect(aud.rows).toEqual([
      {
        grupo: 'acesso',
        acao: 'vinculo.criado',
        ator_tipo: 'cli',
        ator_conta_id: null,
        alvo_tipo: 'vinculo',
        alvo_id: vinc.rows[0]!.id,
        detalhes: { papelNovo: 'administrador' },
        tenant_id: idAtiva,
      },
    ]);
  });

  it('repetir a mesma vinculação: saída 3, sem novo vínculo nem nova auditoria', async () => {
    const antes = await contagens();

    const r = await rodar(['--email', EMAIL_NOVA, '--codigo', CODIGO_ATIVA]);

    expect(r.codigo).toBe(SAIDA_JA_VINCULADA);
    expect(await contagens()).toEqual(antes);
  });

  it('falha ao gravar a auditoria desfaz o vínculo (atômica): saída 1 e nenhum vínculo', async () => {
    // Gatilho FICTÍCIO que falha só para a conta de teste; removido ao final.
    await ambiente.poolAdmin.query(`
      create or replace function falha_auditoria_ficticia() returns trigger language plpgsql as $$
      begin
        if new.alvo_tipo = 'vinculo' then raise exception 'falha simulada na auditoria'; end if;
        return new;
      end $$`);
    await ambiente.poolAdmin.query(`
      create trigger falha_auditoria_ficticia before insert on auditoria
      for each row execute function falha_auditoria_ficticia()`);
    try {
      const antes = await contagens();

      const r = await rodar(['--email', EMAIL_FALHA, '--codigo', CODIGO_ATIVA]);

      expect(r.codigo).toBe(SAIDA_ERRO);
      expect(r.erro).toContain('Falha de banco');
      expect(r.erro + r.saida).not.toContain(EMAIL_FALHA);
      expect(await vinculoDe(EMAIL_FALHA)).toEqual([]);
      expect(await contagens()).toEqual(antes);
    } finally {
      await ambiente.poolAdmin.query(
        'drop trigger if exists falha_auditoria_ficticia on auditoria',
      );
      await ambiente.poolAdmin.query('drop function if exists falha_auditoria_ficticia()');
    }
  });
});
