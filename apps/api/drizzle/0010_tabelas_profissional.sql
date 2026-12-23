-- Spec 0007: profissionais e serviços executados, isolados por barbearia (RLS).
CREATE TABLE "profissional" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"nome_exibicao" text NOT NULL,
	"ativo" boolean NOT NULL,
	"conta_id" uuid,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "profissional_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "profissional_nome_nao_vazio" CHECK (length(btrim(nome_exibicao)) > 0)
);
--> statement-breakpoint
CREATE TABLE "profissional_servico" (
	"tenant_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"servico_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "profissional_servico_pk" PRIMARY KEY("tenant_id","profissional_id","servico_id")
);
--> statement-breakpoint
ALTER TABLE "profissional" ADD CONSTRAINT "profissional_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profissional" ADD CONSTRAINT "profissional_vinculo_da_barbearia_fk" FOREIGN KEY ("tenant_id","conta_id") REFERENCES "public"."vinculo"("tenant_id","conta_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profissional_servico" ADD CONSTRAINT "profissional_servico_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profissional_servico" ADD CONSTRAINT "profissional_servico_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "profissional_servico" ADD CONSTRAINT "profissional_servico_servico_da_barbearia_fk" FOREIGN KEY ("tenant_id","servico_id") REFERENCES "public"."servico"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "profissional_conta_unique" ON "profissional" USING btree ("tenant_id","conta_id") WHERE conta_id is not null;--> statement-breakpoint
CREATE INDEX "profissional_tenant_id_idx" ON "profissional" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "profissional_servico_tenant_id_servico_id_idx" ON "profissional_servico" USING btree ("tenant_id","servico_id");
--> statement-breakpoint
REVOKE ALL ON TABLE "profissional" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('profissional');
--> statement-breakpoint
-- A aplicação nunca apaga profissional e só altera as colunas editáveis.
REVOKE UPDATE, DELETE ON TABLE "profissional" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("nome_exibicao", "ativo", "conta_id", "atualizado_em") ON TABLE "profissional" TO corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "profissional_servico" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('profissional_servico');
--> statement-breakpoint
-- A ligação com o serviço é inserida ou apagada, nunca alterada.
REVOKE UPDATE ON TABLE "profissional_servico" FROM corteo_app;
