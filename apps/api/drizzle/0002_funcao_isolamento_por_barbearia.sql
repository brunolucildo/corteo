-- Spec 0002 (ADR 0004): recurso padronizado de isolamento por barbearia, parte SQL.
-- Uso, na migration de cada tabela de negócio (que já tem `tenant_id uuid not null`):
--   SELECT habilitar_isolamento_por_barbearia('nome_da_tabela');
-- SECURITY INVOKER: roda com os privilégios de quem chama (o papel administrativo, dono da tabela).
-- Nunca concede TRUNCATE, REFERENCES nem TRIGGER, e não altera privilégios padrão.
CREATE FUNCTION habilitar_isolamento_por_barbearia(tabela regclass) RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
  tipo_coluna text;
  coluna_obrigatoria boolean;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_class WHERE oid = tabela AND relkind IN ('r', 'p')
  ) THEN
    RAISE EXCEPTION 'habilitar_isolamento_por_barbearia: % nao e uma tabela', tabela;
  END IF;

  SELECT format_type(a.atttypid, a.atttypmod), a.attnotnull
    INTO tipo_coluna, coluna_obrigatoria
    FROM pg_attribute a
   WHERE a.attrelid = tabela AND a.attname = 'tenant_id' AND NOT a.attisdropped;

  IF tipo_coluna IS DISTINCT FROM 'uuid' OR coluna_obrigatoria IS NOT TRUE THEN
    RAISE EXCEPTION 'habilitar_isolamento_por_barbearia: % precisa de tenant_id uuid NOT NULL', tabela;
  END IF;

  EXECUTE format('ALTER TABLE %s ENABLE ROW LEVEL SECURITY', tabela);
  EXECUTE format('ALTER TABLE %s FORCE ROW LEVEL SECURITY', tabela);
  EXECUTE format('DROP POLICY IF EXISTS isolamento_por_barbearia ON %s', tabela);
  -- Sem tenant definido (configuração ausente ou vazia), o predicado é NULL: zero linhas (falha fechada).
  EXECUTE format(
    $politica$CREATE POLICY isolamento_por_barbearia ON %s
       AS PERMISSIVE FOR ALL TO corteo_app
       USING (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)
       WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id', true), '')::uuid)$politica$,
    tabela);
  EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %s TO corteo_app', tabela);
END
$$;
--> statement-breakpoint
REVOKE EXECUTE ON FUNCTION habilitar_isolamento_por_barbearia(regclass) FROM PUBLIC;
