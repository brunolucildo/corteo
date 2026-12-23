/**
 * Trabalho feito DEPOIS de responder, no próprio processo (sem fila externa; risco aceito: queda do
 * processo perde a tarefa). Falha de uma tarefa nunca vira erro de requisição: é registrada só com o
 * nome da tarefa, o tipo do erro e o `correlationId` (nunca mensagem, e-mail, token ou corpo).
 */
export abstract class TrabalhoSegundoPlano {
  /** Agenda a tarefa para depois da resposta; nunca lança e não espera. */
  abstract disparar(nome: string, correlationId: string, tarefa: () => Promise<void>): void;

  /** Espera as tarefas pendentes terminarem (testes e desligamento ordenado). */
  abstract aguardarTodos(): Promise<void>;
}
