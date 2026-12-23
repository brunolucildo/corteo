import { EnviadorEmail, type MensagemEmail } from '../application/portas.js';
import { CapturaArquivoEnviadorEmail } from './captura-arquivo-enviador-email.js';
import { ResendEnviadorEmail } from './resend-enviador-email.js';

/** Falha SEM texto do provedor nem dados da mensagem: só o tipo (nome da classe) chega ao log. */
export class EnviadorEmailIndisponivelError extends Error {
  constructor() {
    super('enviador_email_indisponivel');
    this.name = 'EnviadorEmailIndisponivelError';
  }
}

/** Sem adaptador utilizável: todo envio falha (a configuração é validada em `main.ts`). */
export class EnviadorEmailIndisponivel extends EnviadorEmail {
  enviar(mensagem: MensagemEmail): Promise<void> {
    void mensagem;
    return Promise.reject(new EnviadorEmailIndisponivelError());
  }
}

/**
 * Escolhe o adaptador por `EMAIL_ADAPTADOR`. `main.ts` já recusou valor ausente/inválido e
 * `captura` em produção (aqui também recusada); aqui, sem configuração utilizável, o envio apenas falha (nunca envia).
 * `resend` usa HTTP direto (ADR 0024); chave e remetente vêm só do ambiente.
 */
export function criarEnviadorEmail(env: NodeJS.ProcessEnv): EnviadorEmail {
  const adaptador = env['EMAIL_ADAPTADOR']?.trim();
  const diretorio = env['EMAIL_CAPTURA_DIR']?.trim();
  // Defesa em profundidade: `captura` grava e-mails em arquivo e nunca vale em produção.
  if (adaptador === 'captura' && env['NODE_ENV'] !== 'production' && diretorio) {
    return new CapturaArquivoEnviadorEmail(diretorio);
  }
  const chave = env['RESEND_API_KEY']?.trim();
  const remetente = env['EMAIL_REMETENTE']?.trim();
  if (adaptador === 'resend' && chave && remetente) {
    return new ResendEnviadorEmail({ chave, remetente });
  }
  return new EnviadorEmailIndisponivel();
}
