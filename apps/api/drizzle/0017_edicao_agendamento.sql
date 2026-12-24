-- Spec 0014 (ADR 0036): o administrador edita o agendamento. Só privilégios; nenhuma tabela ou coluna.
-- Continuam proibidos `cliente_id`, `origem`, `criado_por_conta_id` e apagar o agendamento.
GRANT UPDATE ("profissional_id", "inicio", "fim", "observacoes") ON TABLE "agendamento" TO corteo_app;
--> statement-breakpoint
-- O item removido na edição é apagado. Sem UPDATE: a cópia de preço e duração segue imutável.
GRANT DELETE ON TABLE "agendamento_item" TO corteo_app;
