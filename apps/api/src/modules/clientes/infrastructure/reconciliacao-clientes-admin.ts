import { sql } from 'drizzle-orm';
import type { NodePgDatabase } from 'drizzle-orm/node-postgres';

/**
 * Cria o cadastro que faltar para vínculos de papel cliente (spec 0009, R4): mesma regra da migration
 * 0013. Recebe a conexão ADMINISTRATIVA (só a CLI a cria), que ignora a RLS e vale para todas as
 * barbearias. Idempotente: um comando só, atômico com a auditoria. Devolve quantos criou.
 */
export async function reconciliarClientes(banco: NodePgDatabase, agora: Date): Promise<number> {
  const instante = agora.toISOString();
  const resultado = await banco.execute(sql`
    with criados as (
      insert into cliente (tenant_id, conta_id, nome, ativo, criado_em, atualizado_em)
      select v.tenant_id, v.conta_id, n.nome, true, ${instante}::timestamptz, ${instante}::timestamptz
        from vinculo v
        join conta c on c.id = v.conta_id
       cross join lateral (
         select btrim(left(btrim(regexp_replace(normalize(c.nome, NFC), '[\\u0001-\\u0020\\u007f-\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff]+', ' ', 'g')), 120)) as nome
       ) n
       where v.papel = 'cliente' and n.nome <> ''
      on conflict (tenant_id, conta_id) where conta_id is not null do nothing
      returning tenant_id, id
    )
    insert into auditoria (tenant_id, grupo, acao, ator_tipo, alvo_tipo, alvo_id, ocorrida_em)
    select tenant_id, 'clientes', 'cliente.criado', 'cli', 'cliente', id, ${instante}::timestamptz
      from criados
  `);
  return resultado.rowCount ?? 0;
}
