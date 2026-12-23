import { createParamDecorator, type ExecutionContext } from '@nestjs/common';

/** Identidade verificada da requisição: a conta e a sessão a que o token de acesso pertence. */
export interface DadosContaAutenticada {
  contaId: string;
  sessaoId: string;
  /** Prazo do token apresentado: uma conexão aberta não entrega nada depois dele (spec 0013). */
  expiraEm: Date;
}

export const CHAVE_REQUISICAO_CONTA = 'contaAutenticada';

/** Parâmetro de rota: devolve a conta autenticada pela guarda global. */
export const ContaAutenticada = createParamDecorator(
  (_dados: unknown, contexto: ExecutionContext): DadosContaAutenticada => {
    const req = contexto
      .switchToHttp()
      .getRequest<{ [CHAVE_REQUISICAO_CONTA]?: DadosContaAutenticada }>();
    const conta = req[CHAVE_REQUISICAO_CONTA];
    if (!conta) throw new Error('rota_sem_guarda_de_autenticacao');
    return conta;
  },
);
