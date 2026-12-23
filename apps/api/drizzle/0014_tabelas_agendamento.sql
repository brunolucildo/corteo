-- Spec 0011: agendamentos, itens e histórico de status, isolados por barbearia (RLS), com a restrição de
-- exclusão que impede dois agendamentos do mesmo profissional no mesmo intervalo (ADR 0009).
CREATE TABLE "agendamento" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"cliente_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"inicio" timestamp with time zone NOT NULL,
	"fim" timestamp with time zone NOT NULL,
	"status" text NOT NULL,
	"origem" text NOT NULL,
	"observacoes" text,
	"motivo_cancelamento" text,
	"criado_por_conta_id" uuid NOT NULL,
	"chave_idempotencia" text,
	"resumo_pedido" text,
	"criado_em" timestamp with time zone NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "agendamento_tenant_id_id_unique" UNIQUE("tenant_id","id"),
	CONSTRAINT "agendamento_intervalo" CHECK (inicio < fim),
	CONSTRAINT "agendamento_status" CHECK (status in ('agendado', 'confirmado', 'em_atendimento', 'concluido', 'cancelado', 'cliente_ausente')),
	CONSTRAINT "agendamento_origem" CHECK (origem in ('administrador', 'cliente')),
	CONSTRAINT "agendamento_observacoes_tamanho" CHECK (char_length(observacoes) <= 300),
	CONSTRAINT "agendamento_motivo_tamanho" CHECK (char_length(motivo_cancelamento) <= 200),
	CONSTRAINT "agendamento_motivo_so_cancelado" CHECK (motivo_cancelamento is null or status = 'cancelado'),
	CONSTRAINT "agendamento_chave_com_resumo" CHECK ((chave_idempotencia is null) = (resumo_pedido is null))
);
--> statement-breakpoint
CREATE TABLE "agendamento_historico_status" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"agendamento_id" uuid NOT NULL,
	"status_anterior" text,
	"status_novo" text NOT NULL,
	"ator_conta_id" uuid NOT NULL,
	"ator_papel" text NOT NULL,
	"ocorrido_em" timestamp with time zone NOT NULL,
	CONSTRAINT "agendamento_historico_status_anterior" CHECK (status_anterior in ('agendado', 'confirmado', 'em_atendimento', 'concluido', 'cancelado', 'cliente_ausente')),
	CONSTRAINT "agendamento_historico_status_novo" CHECK (status_novo in ('agendado', 'confirmado', 'em_atendimento', 'concluido', 'cancelado', 'cliente_ausente')),
	CONSTRAINT "agendamento_historico_ator_papel" CHECK (ator_papel in ('cliente', 'barbeiro', 'administrador'))
);
--> statement-breakpoint
CREATE TABLE "agendamento_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"agendamento_id" uuid NOT NULL,
	"servico_id" uuid NOT NULL,
	"posicao" integer NOT NULL,
	"nome" text NOT NULL,
	"preco_centavos" integer NOT NULL,
	"duracao_minutos" integer NOT NULL,
	"tempo_adicional_minutos" integer NOT NULL,
	CONSTRAINT "agendamento_item_preco_nao_negativo" CHECK (preco_centavos >= 0),
	CONSTRAINT "agendamento_item_duracao_positiva" CHECK (duracao_minutos > 0),
	CONSTRAINT "agendamento_item_tempo_adicional_nao_negativo" CHECK (tempo_adicional_minutos >= 0)
);
--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_cliente_da_barbearia_fk" FOREIGN KEY ("tenant_id","cliente_id") REFERENCES "public"."cliente"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento_historico_status" ADD CONSTRAINT "agendamento_historico_status_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento_historico_status" ADD CONSTRAINT "agendamento_historico_agendamento_da_barbearia_fk" FOREIGN KEY ("tenant_id","agendamento_id") REFERENCES "public"."agendamento"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento_item" ADD CONSTRAINT "agendamento_item_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento_item" ADD CONSTRAINT "agendamento_item_agendamento_da_barbearia_fk" FOREIGN KEY ("tenant_id","agendamento_id") REFERENCES "public"."agendamento"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "agendamento_item" ADD CONSTRAINT "agendamento_item_servico_da_barbearia_fk" FOREIGN KEY ("tenant_id","servico_id") REFERENCES "public"."servico"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "agendamento_chave_unique" ON "agendamento" USING btree ("tenant_id","criado_por_conta_id","chave_idempotencia") WHERE chave_idempotencia is not null;--> statement-breakpoint
CREATE INDEX "agendamento_tenant_id_idx" ON "agendamento" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "agendamento_inicio_idx" ON "agendamento" USING btree ("tenant_id","inicio","id");--> statement-breakpoint
CREATE INDEX "agendamento_profissional_idx" ON "agendamento" USING btree ("tenant_id","profissional_id","inicio");--> statement-breakpoint
CREATE INDEX "agendamento_cliente_idx" ON "agendamento" USING btree ("tenant_id","cliente_id","inicio");--> statement-breakpoint
CREATE INDEX "agendamento_historico_status_tenant_id_idx" ON "agendamento_historico_status" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "agendamento_historico_idx" ON "agendamento_historico_status" USING btree ("tenant_id","agendamento_id","ocorrido_em");--> statement-breakpoint
CREATE INDEX "agendamento_item_tenant_id_idx" ON "agendamento_item" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "agendamento_item_agendamento_idx" ON "agendamento_item" USING btree ("tenant_id","agendamento_id");--> statement-breakpoint
CREATE INDEX "agendamento_item_servico_idx" ON "agendamento_item" USING btree ("tenant_id","servico_id");
--> statement-breakpoint
-- Semiaberto: um começa no instante em que o outro termina. Só o cancelado libera o horário. Usa a
-- extensão `btree_gist` da migration 0000. O Drizzle não representa esta restrição.
ALTER TABLE "agendamento" ADD CONSTRAINT "agendamento_sem_sobreposicao"
  EXCLUDE USING gist (tenant_id WITH =, profissional_id WITH =, tstzrange(inicio, fim, '[)') WITH &&)
  WHERE (status <> 'cancelado');
--> statement-breakpoint
REVOKE ALL ON TABLE "agendamento" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('agendamento');
--> statement-breakpoint
-- A aplicação nunca apaga e só altera o estado: quem, quando e com quem não mudam nesta spec.
REVOKE UPDATE, DELETE ON TABLE "agendamento" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("status", "motivo_cancelamento", "atualizado_em") ON TABLE "agendamento" TO corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "agendamento_item" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('agendamento_item');
--> statement-breakpoint
-- O item é a cópia do serviço no momento da criação: nunca muda.
REVOKE UPDATE, DELETE ON TABLE "agendamento_item" FROM corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "agendamento_historico_status" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('agendamento_historico_status');
--> statement-breakpoint
-- Histórico só cresce.
REVOKE UPDATE, DELETE ON TABLE "agendamento_historico_status" FROM corteo_app;
