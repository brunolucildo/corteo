// Verificação de catálogo (spec 0002): toda tabela de `public` com `tenant_id` precisa ter RLS
// habilitada, forçada e ao menos uma política. Tabelas sem `tenant_id` entram numa lista EXPLÍCITA.
import type pg from 'pg';

/** Tabelas de `public` sem `tenant_id` por decisão (núcleo, fora da RLS). Crescer exige revisão. */
export const TABELAS_SEM_TENANT = [
  'barbearia',
  // Identidade global (ADR 0005, spec 0003): sem tenant_id e fora da RLS por decisão.
  'conta',
  'consentimento',
  'sessao',
  'sessao_refresh',
  'limite_tentativa',
  'redefinicao_senha',
] as const;

export interface ProblemaCatalogo {
  tabela: string;
  problema: string;
}

interface LinhaCatalogo {
  tabela: string;
  tem_tenant: boolean;
  rls: boolean;
  forcada: boolean;
  politicas: number;
}

export const POLITICA_ISOLAMENTO = 'isolamento_por_barbearia';
export const PAPEL_APLICACAO = 'corteo_app';

/**
 * ÚNICA política extra permitida (spec 0005): só `vinculo`, só leitura, pela conta da transação.
 * Qualquer outra tabela ou formato é acusado.
 */
export const POLITICA_LEITURA_PROPRIA = {
  tabela: 'vinculo',
  nome: 'leitura_dos_proprios_vinculos',
} as const;

interface LinhaPolitica {
  nome: string;
  permissiva: boolean;
  comando: string;
  papeis: string[];
  usando: string | null;
  com_check: string | null;
}

/**
 * Exige a política padrão (permissiva, ALL, só corteo_app, USING e WITH CHECK por app.tenant_id) e
 * nenhuma outra, salvo a exceção acima (permissiva, SELECT, só corteo_app, USING por app.conta_id).
 */
async function auditarPoliticas(
  cliente: pg.Pool | pg.Client,
  tabela: string,
): Promise<ProblemaCatalogo[]> {
  const r = await cliente.query<LinhaPolitica>(
    `select p.polname::text as nome,
            p.polpermissive as permissiva,
            p.polcmd::text as comando,
            coalesce((select array_agg(coalesce(ro.rolname, 'public')::text order by ro.rolname)
                        from unnest(p.polroles) as u(oid)
                        left join pg_roles ro on ro.oid = u.oid), '{}') as papeis,
            pg_get_expr(p.polqual, p.polrelid) as usando,
            pg_get_expr(p.polwithcheck, p.polrelid) as com_check
       from pg_policy p
      where p.polrelid = format('public.%I', $1::text)::regclass
      order by p.polname`,
    [tabela],
  );
  const problemas: ProblemaCatalogo[] = [];
  const marca = 'app.tenant_id';
  const padrao = r.rows.find((p) => p.nome === POLITICA_ISOLAMENTO);
  if (r.rows.length > 0 && !padrao) {
    problemas.push({ tabela, problema: `falta a política ${POLITICA_ISOLAMENTO}` });
  }
  for (const p of r.rows) {
    if (p.nome === POLITICA_ISOLAMENTO) continue;
    if (tabela !== POLITICA_LEITURA_PROPRIA.tabela || p.nome !== POLITICA_LEITURA_PROPRIA.nome) {
      problemas.push({ tabela, problema: `política extra não permitida: ${p.nome}` });
      continue;
    }
    const soLeituraDaConta =
      p.permissiva &&
      p.comando === 'r' &&
      p.papeis.length === 1 &&
      p.papeis[0] === PAPEL_APLICACAO &&
      (p.usando ?? '').includes('app.conta_id') &&
      p.com_check === null;
    if (!soLeituraDaConta) {
      problemas.push({
        tabela,
        problema: `política ${p.nome} fora do padrão (permissiva, SELECT, só ${PAPEL_APLICACAO}, USING por app.conta_id)`,
      });
    }
  }
  if (padrao) {
    const ok =
      padrao.permissiva &&
      padrao.comando === '*' &&
      padrao.papeis.length === 1 &&
      padrao.papeis[0] === PAPEL_APLICACAO &&
      (padrao.usando ?? '').includes(marca) &&
      (padrao.com_check ?? '').includes(marca);
    if (!ok) {
      problemas.push({
        tabela,
        problema: `política ${POLITICA_ISOLAMENTO} fora do padrão (permissiva, ALL, só ${PAPEL_APLICACAO}, USING e WITH CHECK)`,
      });
    }
  }
  return problemas;
}

export async function auditarCatalogo(
  cliente: pg.Pool | pg.Client,
  semTenant: readonly string[] = TABELAS_SEM_TENANT,
): Promise<ProblemaCatalogo[]> {
  const r = await cliente.query<LinhaCatalogo>(`
    select c.relname as tabela,
           exists (select 1 from pg_attribute a
                    where a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped) as tem_tenant,
           c.relrowsecurity as rls,
           c.relforcerowsecurity as forcada,
           (select count(*)::int from pg_policy p where p.polrelid = c.oid) as politicas
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'p')
     order by c.relname`);
  const problemas: ProblemaCatalogo[] = [];
  for (const t of r.rows) {
    if (!t.tem_tenant) {
      if (!semTenant.includes(t.tabela)) {
        problemas.push({ tabela: t.tabela, problema: 'sem tenant_id e fora da lista explícita' });
      }
      continue;
    }
    if (!t.rls) problemas.push({ tabela: t.tabela, problema: 'RLS não habilitada' });
    if (!t.forcada) problemas.push({ tabela: t.tabela, problema: 'RLS não forçada (FORCE)' });
    if (t.politicas === 0) problemas.push({ tabela: t.tabela, problema: 'sem política' });
    problemas.push(...(await auditarPoliticas(cliente, t.tabela)));
  }
  const views = await cliente.query<{ nome: string; materializada: boolean; invoker: boolean }>(`
    select c.relname as nome,
           c.relkind = 'm' as materializada,
           coalesce('security_invoker=true' = any (c.reloptions), false) as invoker
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('v', 'm')
     order by c.relname`);
  for (const v of views.rows) {
    if (v.materializada) {
      problemas.push({ tabela: v.nome, problema: 'view materializada em public (ignora a RLS)' });
    } else if (!v.invoker) {
      problemas.push({ tabela: v.nome, problema: 'view sem security_invoker (ignora a RLS)' });
    }
  }
  return problemas;
}
