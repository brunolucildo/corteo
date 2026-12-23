-- Spec 0012: intervalo de início do serviço. Aditiva: as linhas existentes recebem 15.
ALTER TABLE "servico" ADD COLUMN "intervalo_inicio_minutos" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "servico" ADD CONSTRAINT "servico_intervalo_inicio_positivo" CHECK (intervalo_inicio_minutos > 0);
--> statement-breakpoint
-- O UPDATE de `servico` é por coluna (0009): sem este privilégio a edição do campo falha.
GRANT UPDATE ("intervalo_inicio_minutos") ON TABLE "servico" TO corteo_app;
