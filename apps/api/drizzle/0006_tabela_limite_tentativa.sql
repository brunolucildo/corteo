CREATE TABLE "limite_tentativa" (
	"chave" text PRIMARY KEY NOT NULL,
	"escopo" text NOT NULL,
	"falhas" integer NOT NULL,
	"janela_inicio" timestamp with time zone NOT NULL,
	"bloqueado_ate" timestamp with time zone,
	CONSTRAINT "limite_tentativa_chave_hmac" CHECK (chave ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "limite_tentativa_escopo_tamanho" CHECK (char_length(escopo) between 1 and 40),
	CONSTRAINT "limite_tentativa_falhas_positivas" CHECK (falhas >= 1)
);

--> statement-breakpoint
-- Tabela GLOBAL (identidade, ADR 0005): sem tenant_id e fora da RLS. A chave é HMAC (sem dado
-- pessoal em claro). A aplicação lê, cria, apaga (zera no sucesso) e só atualiza o estado do contador
-- (privilégio por coluna); `chave` e `escopo` nunca mudam.
REVOKE ALL ON TABLE "limite_tentativa" FROM PUBLIC;
--> statement-breakpoint
GRANT SELECT, INSERT, DELETE ON TABLE "limite_tentativa" TO corteo_app;
--> statement-breakpoint
GRANT UPDATE ("falhas", "janela_inicio", "bloqueado_ate") ON TABLE "limite_tentativa" TO corteo_app;
