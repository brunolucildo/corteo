-- Spec 0002: tabela `barbearia` (núcleo, fora da RLS). Exige os papéis de banco (`pnpm db:papeis`).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'corteo_app')
     OR NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'corteo_admin') THEN
    RAISE EXCEPTION 'papeis de banco ausentes: execute pnpm db:papeis antes das migrations';
  END IF;
END
$$;
--> statement-breakpoint
CREATE TABLE "barbearia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"codigo_entrada" varchar(8) NOT NULL,
	"fuso_horario" text NOT NULL,
	"ativa" boolean DEFAULT true NOT NULL,
	"criada_em" timestamp with time zone DEFAULT now() NOT NULL,
	"atualizada_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "barbearia_codigo_entrada_unique" UNIQUE("codigo_entrada"),
	CONSTRAINT "barbearia_codigo_entrada_formato" CHECK (codigo_entrada ~ '^[2-9A-HJKMNP-Z]{8}$'),
	CONSTRAINT "barbearia_nome_nao_vazio" CHECK (length(btrim(nome)) > 0)
);
--> statement-breakpoint
REVOKE ALL ON TABLE "barbearia" FROM PUBLIC;
--> statement-breakpoint
-- A aplicação só lê; criar e alterar barbearias é papel administrativo (CLI).
GRANT SELECT ON TABLE "barbearia" TO corteo_app;
