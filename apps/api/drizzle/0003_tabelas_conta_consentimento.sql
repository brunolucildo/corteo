CREATE TABLE "consentimento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"documento" text NOT NULL,
	"versao" text NOT NULL,
	"aceito_em" timestamp with time zone NOT NULL,
	CONSTRAINT "consentimento_conta_documento_versao_unique" UNIQUE("conta_id","documento","versao"),
	CONSTRAINT "consentimento_documento_valido" CHECK (documento in ('termos', 'privacidade')),
	CONSTRAINT "consentimento_versao_tamanho" CHECK (char_length(versao) between 1 and 64)
);
--> statement-breakpoint
CREATE TABLE "conta" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nome" text NOT NULL,
	"email" text NOT NULL,
	"senha_hash" text NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	CONSTRAINT "conta_email_unique" UNIQUE("email"),
	CONSTRAINT "conta_nome_tamanho" CHECK (char_length(btrim(nome)) between 1 and 120),
	CONSTRAINT "conta_email_tamanho" CHECK (char_length(email) between 3 and 254),
	CONSTRAINT "conta_email_normalizado" CHECK (email = lower(btrim(email)))
);
--> statement-breakpoint
ALTER TABLE "consentimento" ADD CONSTRAINT "consentimento_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "consentimento_conta_id_idx" ON "consentimento" USING btree ("conta_id");
--> statement-breakpoint
-- Tabelas GLOBAIS (identidade, ADR 0005): sem tenant_id e fora da RLS, por decisão. Privilégio mínimo:
-- a aplicação só lê e insere; nunca altera, apaga nem trunca.
REVOKE ALL ON TABLE "conta" FROM PUBLIC;
--> statement-breakpoint
REVOKE ALL ON TABLE "consentimento" FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "conta" TO corteo_app;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "consentimento" TO corteo_app;
