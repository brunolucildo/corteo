CREATE TABLE "sessao_refresh" (
	"hash" text PRIMARY KEY NOT NULL,
	"sessao_id" uuid NOT NULL,
	"emitido_em" timestamp with time zone NOT NULL,
	"usado_em" timestamp with time zone,
	CONSTRAINT "sessao_refresh_hash_sha256" CHECK (hash ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "sessao_refresh" ADD CONSTRAINT "sessao_refresh_sessao_id_sessao_id_fk" FOREIGN KEY ("sessao_id") REFERENCES "public"."sessao"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessao_refresh_sessao_id_idx" ON "sessao_refresh" USING btree ("sessao_id");
--> statement-breakpoint
-- Tabela GLOBAL (identidade, ADR 0005): sem tenant_id e fora da RLS. A aplicação lê, insere e só pode
-- alterar `usado_em` (privilégio por coluna); nunca apaga.
REVOKE ALL ON TABLE "sessao_refresh" FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "sessao_refresh" TO corteo_app;
--> statement-breakpoint
GRANT UPDATE ("usado_em") ON TABLE "sessao_refresh" TO corteo_app;
