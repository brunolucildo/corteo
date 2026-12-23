CREATE TABLE "redefinicao_senha" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"conta_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"criada_em" timestamp with time zone NOT NULL,
	"expira_em" timestamp with time zone NOT NULL,
	"usado_em" timestamp with time zone,
	"invalidada_em" timestamp with time zone,
	CONSTRAINT "redefinicao_senha_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "redefinicao_senha_token_hash_sha256" CHECK (token_hash ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "redefinicao_senha_expira_depois_de_criada" CHECK (expira_em > criada_em)
);
--> statement-breakpoint
ALTER TABLE "redefinicao_senha" ADD CONSTRAINT "redefinicao_senha_conta_id_conta_id_fk" FOREIGN KEY ("conta_id") REFERENCES "public"."conta"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "redefinicao_senha_conta_id_idx" ON "redefinicao_senha" USING btree ("conta_id");--> statement-breakpoint
CREATE UNIQUE INDEX "redefinicao_senha_conta_ativa_unique" ON "redefinicao_senha" USING btree ("conta_id") WHERE usado_em is null and invalidada_em is null;
--> statement-breakpoint
-- Tabela GLOBAL (identidade, ADR 0005): sem tenant_id e fora da RLS. Só o SHA-256 do token é guardado.
-- A aplicação lê, insere e só altera `usado_em` e `invalidada_em` (privilégio por coluna); nunca apaga
-- (retenção A DEFINIR, DATA.md §4). O índice único parcial garante no máximo um token ativo por conta.
REVOKE ALL ON TABLE "redefinicao_senha" FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT ON TABLE "redefinicao_senha" TO corteo_app;
--> statement-breakpoint
GRANT UPDATE ("usado_em", "invalidada_em") ON TABLE "redefinicao_senha" TO corteo_app;
--> statement-breakpoint
-- A redefinição precisa gravar a nova senha: ÚNICA coluna de `conta` que a aplicação passa a alterar
-- (`email` e `nome` seguem imutáveis para ela). Complementa a política da 0003.
GRANT UPDATE ("senha_hash") ON TABLE "conta" TO corteo_app;
