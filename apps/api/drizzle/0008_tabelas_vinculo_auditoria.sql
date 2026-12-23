-- Spec 0005: vínculo conta–barbearia e auditoria, ambos isolados por barbearia (RLS).
CREATE TABLE "auditoria" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"grupo" text NOT NULL,
	"acao" text NOT NULL,
	"ator_tipo" text NOT NULL,
	"ator_conta_id" uuid,
	"alvo_tipo" text NOT NULL,
	"alvo_id" uuid NOT NULL,
	"detalhes" jsonb,
	"ocorrida_em" timestamp with time zone NOT NULL,
	CONSTRAINT "auditoria_ator_tipo_valido" CHECK (ator_tipo in ('conta', 'cli')),
	CONSTRAINT "auditoria_ator_coerente" CHECK ((ator_tipo = 'conta') = (ator_conta_id is not null))
);
--> statement-breakpoint
CREATE TABLE "vinculo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"conta_id" uuid NOT NULL,
	"papel" text NOT NULL,
	"ativo" boolean NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "vinculo_tenant_id_conta_id_unique" UNIQUE("tenant_id","conta_id"),
	CONSTRAINT "vinculo_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "vinculo_papel_valido" CHECK (papel in ('cliente', 'barbeiro', 'administrador'))
);
--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_ator_conta_id_conta_id_fk" FOREIGN KEY ("ator_conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vinculo" ADD CONSTRAINT "vinculo_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vinculo" ADD CONSTRAINT "vinculo_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "auditoria_tenant_id_ocorrida_em_idx" ON "auditoria" USING btree ("tenant_id","ocorrida_em" DESC NULLS LAST,"id");--> statement-breakpoint
CREATE INDEX "vinculo_conta_id_idx" ON "vinculo" USING btree ("conta_id");--> statement-breakpoint
CREATE INDEX "vinculo_tenant_id_idx" ON "vinculo" USING btree ("tenant_id");
--> statement-breakpoint
REVOKE ALL ON TABLE "vinculo" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('vinculo');
--> statement-breakpoint
-- A aplicação nunca apaga vínculo e só altera papel, estado e data de alteração.
REVOKE UPDATE, DELETE ON TABLE "vinculo" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("papel", "ativo", "atualizado_em") ON TABLE "vinculo" TO corteo_app;
--> statement-breakpoint
-- Antes de haver barbearia (validação do cabeçalho e "meus vínculos"): só leitura, só da própria conta.
-- Políticas permissivas somam por OR; o executor deixa `app.conta_id` vazio dentro de uma barbearia.
CREATE POLICY "leitura_dos_proprios_vinculos" ON "vinculo"
  AS PERMISSIVE FOR SELECT TO corteo_app
  USING (conta_id = nullif(current_setting('app.conta_id', true), '')::uuid);
--> statement-breakpoint
REVOKE ALL ON TABLE "auditoria" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('auditoria');
--> statement-breakpoint
-- Auditoria é só de inserção e leitura para a aplicação.
REVOKE UPDATE, DELETE ON TABLE "auditoria" FROM corteo_app;
