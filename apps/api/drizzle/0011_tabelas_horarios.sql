-- Spec 0008: jornada, intervalos e exceções do profissional, isolados por barbearia (RLS).
CREATE TABLE "ausencia" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"tipo" text NOT NULL,
	"data_inicio" date NOT NULL,
	"data_fim" date NOT NULL,
	"motivo" text,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "ausencia_tipo" CHECK (tipo in ('ferias', 'ausencia')),
	CONSTRAINT "ausencia_periodo" CHECK (data_inicio <= data_fim),
	CONSTRAINT "ausencia_motivo_obrigatorio" CHECK (tipo = 'ferias' or motivo is not null)
);
--> statement-breakpoint
CREATE TABLE "bloqueio" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"data" date NOT NULL,
	"inicio_minuto" integer NOT NULL,
	"fim_minuto" integer NOT NULL,
	"motivo" text,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "bloqueio_minutos" CHECK (inicio_minuto >= 0 and inicio_minuto < fim_minuto and fim_minuto <= 1440)
);
--> statement-breakpoint
CREATE TABLE "folga" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"data" date NOT NULL,
	"atualizado_em" timestamp with time zone NOT NULL,
	CONSTRAINT "folga_data_unique" UNIQUE("tenant_id","profissional_id","data")
);
--> statement-breakpoint
CREATE TABLE "jornada_faixa" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"dia_semana" integer NOT NULL,
	"inicio_minuto" integer NOT NULL,
	"fim_minuto" integer NOT NULL,
	CONSTRAINT "jornada_faixa_dia_semana" CHECK (dia_semana between 0 and 6),
	CONSTRAINT "jornada_faixa_minutos" CHECK (inicio_minuto >= 0 and inicio_minuto < fim_minuto and fim_minuto <= 1440)
);
--> statement-breakpoint
CREATE TABLE "jornada_intervalo" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"profissional_id" uuid NOT NULL,
	"criado_em" timestamp with time zone NOT NULL,
	"dia_semana" integer NOT NULL,
	"inicio_minuto" integer NOT NULL,
	"fim_minuto" integer NOT NULL,
	CONSTRAINT "jornada_intervalo_dia_semana" CHECK (dia_semana between 0 and 6),
	CONSTRAINT "jornada_intervalo_minutos" CHECK (inicio_minuto >= 0 and inicio_minuto < fim_minuto and fim_minuto <= 1440)
);
--> statement-breakpoint
ALTER TABLE "ausencia" ADD CONSTRAINT "ausencia_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ausencia" ADD CONSTRAINT "ausencia_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloqueio" ADD CONSTRAINT "bloqueio_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bloqueio" ADD CONSTRAINT "bloqueio_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folga" ADD CONSTRAINT "folga_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "folga" ADD CONSTRAINT "folga_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornada_faixa" ADD CONSTRAINT "jornada_faixa_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornada_faixa" ADD CONSTRAINT "jornada_faixa_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornada_intervalo" ADD CONSTRAINT "jornada_intervalo_tenant_id_barbearia_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."barbearia"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "jornada_intervalo" ADD CONSTRAINT "jornada_intervalo_profissional_da_barbearia_fk" FOREIGN KEY ("tenant_id","profissional_id") REFERENCES "public"."profissional"("tenant_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ausencia_tenant_id_idx" ON "ausencia" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "ausencia_fim_idx" ON "ausencia" USING btree ("tenant_id","profissional_id","data_fim");--> statement-breakpoint
CREATE INDEX "bloqueio_tenant_id_idx" ON "bloqueio" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "bloqueio_data_idx" ON "bloqueio" USING btree ("tenant_id","profissional_id","data");--> statement-breakpoint
CREATE INDEX "folga_tenant_id_idx" ON "folga" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "jornada_faixa_tenant_id_idx" ON "jornada_faixa" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "jornada_faixa_dia_idx" ON "jornada_faixa" USING btree ("tenant_id","profissional_id","dia_semana");--> statement-breakpoint
CREATE INDEX "jornada_intervalo_tenant_id_idx" ON "jornada_intervalo" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "jornada_intervalo_dia_idx" ON "jornada_intervalo" USING btree ("tenant_id","profissional_id","dia_semana");
--> statement-breakpoint
REVOKE ALL ON TABLE "jornada_faixa" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('jornada_faixa');
--> statement-breakpoint
-- A faixa é inserida ou apagada, nunca alterada.
REVOKE UPDATE ON TABLE "jornada_faixa" FROM corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "jornada_intervalo" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('jornada_intervalo');
--> statement-breakpoint
-- A faixa é inserida ou apagada, nunca alterada.
REVOKE UPDATE ON TABLE "jornada_intervalo" FROM corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "folga" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('folga');
--> statement-breakpoint
-- A aplicação só altera as colunas editáveis.
REVOKE UPDATE ON TABLE "folga" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("data", "atualizado_em") ON TABLE "folga" TO corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "ausencia" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('ausencia');
--> statement-breakpoint
-- A aplicação só altera as colunas editáveis.
REVOKE UPDATE ON TABLE "ausencia" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("tipo", "data_inicio", "data_fim", "motivo", "atualizado_em") ON TABLE "ausencia" TO corteo_app;
--> statement-breakpoint
REVOKE ALL ON TABLE "bloqueio" FROM PUBLIC;
--> statement-breakpoint
SELECT habilitar_isolamento_por_barbearia('bloqueio');
--> statement-breakpoint
-- A aplicação só altera as colunas editáveis.
REVOKE UPDATE ON TABLE "bloqueio" FROM corteo_app;
--> statement-breakpoint
GRANT UPDATE ("data", "inicio_minuto", "fim_minuto", "motivo", "atualizado_em") ON TABLE "bloqueio" TO corteo_app;
