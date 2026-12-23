import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { subirAmbienteBanco, type AmbienteBanco } from '../../test/ambiente-banco.js';
import { auditarCatalogo } from '../../test/verificar-catalogo.js';

// A política de leitura por conta é a ÚNICA exceção, e só em `vinculo`. O catálogo tem que acusar a
// mesma política em outra tabela ou com `FOR ALL`. Cada cenário roda numa transação revertida.
const NOME = 'leitura_dos_proprios_vinculos';
/** Condição da política por conta, pela coluna de conta da tabela (`vinculo.conta_id`, `auditoria.ator_conta_id`). */
const usandoConta = (coluna: string): string =>
  `USING (${coluna} = nullif(current_setting('app.conta_id', true), '')::uuid)`;

describe('verificação de catálogo: política por conta (PostgreSQL real)', () => {
  let ambiente: AmbienteBanco;

  beforeAll(async () => {
    ambiente = await subirAmbienteBanco();
  }, 180_000);

  afterAll(async () => {
    await ambiente?.parar();
  });

  it('o catálogo migrado está limpo (a exceção de vinculo é aceita)', async () => {
    await expect(auditarCatalogo(ambiente.poolAdmin)).resolves.toEqual([]);
  });

  /** Roda `alterar` numa transação, audita o catálogo e reverte: nada persiste. */
  async function auditarComAlteracao(
    alterar: string[],
  ): Promise<Awaited<ReturnType<typeof auditarCatalogo>>> {
    const cliente = new pg.Client({ connectionString: ambiente.urlAdmin });
    await cliente.connect();
    try {
      await cliente.query('BEGIN');
      for (const sql of alterar) await cliente.query(sql);
      return await auditarCatalogo(cliente);
    } finally {
      await cliente.query('ROLLBACK').catch(() => undefined);
      await cliente.end();
    }
  }

  it('acusa a mesma política de leitura por conta criada em outra tabela', async () => {
    const problemas = await auditarComAlteracao([
      `CREATE POLICY "${NOME}" ON "auditoria" AS PERMISSIVE FOR SELECT TO corteo_app ${usandoConta('ator_conta_id')}`,
    ]);

    expect(problemas).toEqual([
      {
        tabela: 'auditoria',
        problema: `política extra não permitida: ${NOME}`,
      },
    ]);
  });

  it('acusa a política de leitura por conta em vinculo quando ela vira FOR ALL', async () => {
    const problemas = await auditarComAlteracao([
      `DROP POLICY "${NOME}" ON "vinculo"`,
      `CREATE POLICY "${NOME}" ON "vinculo" AS PERMISSIVE FOR ALL TO corteo_app ${usandoConta('conta_id')}`,
    ]);

    expect(problemas).toEqual([
      {
        tabela: 'vinculo',
        problema: `política ${NOME} fora do padrão (permissiva, SELECT, só corteo_app, USING por app.conta_id)`,
      },
    ]);
  });

  it('acusa a política de leitura por conta em vinculo quando ela vira de escrita (UPDATE com WITH CHECK)', async () => {
    const problemas = await auditarComAlteracao([
      `DROP POLICY "${NOME}" ON "vinculo"`,
      `CREATE POLICY "${NOME}" ON "vinculo" AS PERMISSIVE FOR UPDATE TO corteo_app ${usandoConta('conta_id')} WITH CHECK (true)`,
    ]);

    expect(problemas.map((p) => p.tabela)).toEqual(['vinculo']);
    expect(problemas[0]?.problema).toContain('fora do padrão');
  });

  it('acusa política de leitura por conta concedida a outro papel', async () => {
    const problemas = await auditarComAlteracao([
      `DROP POLICY "${NOME}" ON "vinculo"`,
      `CREATE POLICY "${NOME}" ON "vinculo" AS PERMISSIVE FOR SELECT TO PUBLIC USING (conta_id = nullif(current_setting('app.conta_id', true), '')::uuid)`,
    ]);

    expect(problemas.map((p) => p.tabela)).toEqual(['vinculo']);
    expect(problemas[0]?.problema).toContain('fora do padrão');
  });
});
