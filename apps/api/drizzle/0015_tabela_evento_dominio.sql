-- Spec 0011: eventos de domínio gravados na transação do dado, isolados por barbearia (RLS).
CREATE TABLE "evento_dominio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"tipo" text NOT NULL,
	"agregado_id" uuid NOT NULL,
	"dados" jsonb NOT NULL,
	"ocorrido_em" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "evento_dominio" ADD CONSTRAINT "evento_dominio_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "evento_dominio_tenant_id_idx" ON "evento_dominio" USING btree ("tenant_id");
--> statement-breakpoint
REVOKE ALL ON TABLE "evento_dominio" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('evento_dominio');
--> statement-breakpoint
-- O evento é um fato: a aplicação só insere e lê.
REVOKE UPDATE, DELETE ON TABLE "evento_dominio" FROM corteo_app;
