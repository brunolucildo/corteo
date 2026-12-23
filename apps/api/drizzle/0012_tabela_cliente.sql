-- Spec 0009: clientes da barbearia (dado pessoal), isolados por barbearia (RLS).
CREATE TABLE "cliente" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"conta_id" uuid,
	"nome" text NOT NULL,
	"telefone" text,
	"email" text,
	"cpf" text,
	"data_nascimento" date,
	"ativo" boolean NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "cliente_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "cliente_nome_tamanho" CHECK (char_length(nome) between 1 and 120 and nome = btrim(nome)),
	CONSTRAINT "cliente_cpf_formato" CHECK (cpf ~ '^[0-9]{11}$'),
	CONSTRAINT "cliente_telefone_formato" CHECK (telefone ~ '^[+][0-9]{8,15}$'),
	CONSTRAINT "cliente_email_normalizado" CHECK (char_length(email) between 3 and 254 and email = lower(btrim(email))),
	CONSTRAINT "cliente_nascimento_minimo" CHECK (data_nascimento >= date '1900-01-01')
);
--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cliente" ADD CONSTRAINT "cliente_vinculo_da_barbearia_fk" FOREIGN KEY ("tenant_id","conta_id") REFERENCES "public"."vinculo"("tenant_id","conta_id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "cliente_cpf_unique" ON "cliente" USING btree ("tenant_id","cpf") WHERE cpf is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "cliente_conta_unique" ON "cliente" USING btree ("tenant_id","conta_id") WHERE conta_id is not null;--> statement-breakpoint
CREATE INDEX "cliente_tenant_id_idx" ON "cliente" USING btree ("tenant_id");
--> statement-breakpoint
REVOKE ALL ON TABLE "cliente" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('cliente');
--> statement-breakpoint
-- A aplicação nunca apaga cliente, só altera as colunas editáveis e nunca troca a conta ligada.
REVOKE UPDATE, DELETE ON TABLE "cliente" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("nome", "telefone", "email", "cpf", "data_nascimento", "ativo", "atualizado_em") ON TABLE "cliente" TO corteo_app;
