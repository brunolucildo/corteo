-- Spec 0006: categorias e serviços, isolados por barbearia (RLS).
CREATE TABLE "categoria_servico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"ativa" boolean NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "categoria_servico_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "categoria_servico_nome_nao_vazio" CHECK (length(btrim(nome)) > 0)
);
--> statement-breakpoint
CREATE TABLE "servico" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"categoria_id" uuid NOT NULL,
	"nome" text NOT NULL,
	"descricao" text,
	"preco_centavos" integer NOT NULL,
	"duracao_minutos" integer NOT NULL,
	"tempo_adicional_minutos" integer NOT NULL,
	"ativo" boolean NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "servico_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "servico_preco_nao_negativo" CHECK (preco_centavos >= 0),
	CONSTRAINT "servico_duracao_positiva" CHECK (duracao_minutos > 0),
	CONSTRAINT "servico_tempo_adicional_nao_negativo" CHECK (tempo_adicional_minutos >= 0),
	CONSTRAINT "servico_nome_nao_vazio" CHECK (length(btrim(nome)) > 0)
);
--> statement-breakpoint
ALTER TABLE "categoria_servico" ADD CONSTRAINT "categoria_servico_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servico" ADD CONSTRAINT "servico_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "servico" ADD CONSTRAINT "servico_categoria_da_barbearia_fk" FOREIGN KEY ("tenant_id","categoria_id") REFERENCES "public"."categoria_servico"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "categoria_servico_nome_ativa_unique" ON "categoria_servico" USING btree ("tenant_id",lower("nome")) WHERE ativa;--> statement-breakpoint
CREATE INDEX "categoria_servico_tenant_id_idx" ON "categoria_servico" USING btree ("tenant_id");--> statement-breakpoint
CREATE UNIQUE INDEX "servico_nome_ativo_unique" ON "servico" USING btree ("tenant_id",lower("nome")) WHERE ativo;--> statement-breakpoint
CREATE INDEX "servico_tenant_id_categoria_id_idx" ON "servico" USING btree ("tenant_id","categoria_id");--> statement-breakpoint
CREATE INDEX "servico_tenant_id_idx" ON "servico" USING btree ("tenant_id");
--> statement-breakpoint
REVOKE ALL ON TABLE "categoria_servico" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('categoria_servico');
--> statement-breakpoint
-- A aplicação nunca apaga categoria e só altera as colunas editáveis.
REVOKE UPDATE, DELETE ON TABLE "categoria_servico" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("nome", "ativa", "atualizado_em") ON TABLE "categoria_servico" TO corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "servico" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('servico');
--> statement-breakpoint
-- A aplicação nunca apaga serviço e só altera as colunas editáveis.
REVOKE UPDATE, DELETE ON TABLE "servico" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("categoria_id", "nome", "descricao", "preco_centavos", "duracao_minutos", "tempo_adicional_minutos", "ativo", "atualizado_em") ON TABLE "servico" TO corteo_app;
