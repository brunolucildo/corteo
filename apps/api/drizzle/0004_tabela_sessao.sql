CREATE TABLE "sessao" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"agente" text NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"encerrada_em" timestamp with time zone,
	CONSTRAINT "sessao_agente_tamanho" CHECK (char_length(agente) between 1 and 40),
	CONSTRAINT "sessao_expira_depois_de_criada" CHECK (expira_em > criada_em)
);
--> statement-breakpoint
ALTER TABLE "sessao" ADD CONSTRAINT "sessao_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "sessao_conta_id_idx" ON "sessao" USING btree ("conta_id");
--> statement-breakpoint
-- Tabela GLOBAL (identidade, ADR 0005): sem tenant_id e fora da RLS. A aplicação lê, insere e só pode
-- alterar `encerrada_em` (privilégio por coluna); nunca apaga.
REVOKE ALL ON TABLE "sessao" FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "sessao" TO corteo_app;
--> statement-breakpoint
GRANT UPDATE ("encerrada_em") ON TABLE "sessao" TO corteo_app;
