import { EnviadorEmail, type MensagemEmail } from '../application/portas.js';

const URL_RESEND = 'https://api.resend.com/emails';
const TEMPO_LIMITE_PADRAO_MS = 5_000;

/** Falha do envio SEM corpo, mensagem do provedor nem destinatário: só o tipo e, se houver, o status. */
export class ResendFalhaError extends Error {
  constructor(readonly status: number | null) {
    super(status === null ? 'resend_falha_rede' : `resend_status_${status}`);
    this.name = 'ResendFalhaError';
  }
}

/** O envio passou do tempo limite (uma tentativa, sem repetição). */
export class ResendTempoEsgotadoError extends Error {
  constructor() {
    super('resend_tempo_esgotado');
    this.name = 'ResendTempoEsgotadoError';
  }
}

export interface OpcoesResend {
  chave: string;
  remetente: string;
  tempoLimiteMs?: number;
  /** Injetável para teste; o padrão é o `fetch` nativo (sem SDK). */
  busca?: typeof fetch;
}

/**
 * Adaptador Resend por HTTP direto (`POST /emails`, ADR 0024): `AbortSignal.timeout`, UMA tentativa.
 * Nunca lê nem registra o corpo da resposta (pode ecoar o destinatário) e jamais repassa a chave.
 * O envio real não foi testado (condições do plano e domínio a conferir).
 */
export class ResendEnviadorEmail extends EnviadorEmail {
  private readonly busca: typeof fetch;
  private readonly tempoLimiteMs: number;

  constructor(private readonly opcoes: OpcoesResend) {
    super();
    this.busca = opcoes.busca ?? fetch;
    this.tempoLimiteMs = opcoes.tempoLimiteMs ?? TEMPO_LIMITE_PADRAO_MS;
  }

  async enviar(mensagem: MensagemEmail): Promise<void> {
    let resposta: Response;
    try {
      resposta = await this.busca(URL_RESEND, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.opcoes.chave}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.opcoes.remetente,
          to: [mensagem.para],
          subject: mensagem.assunto,
          text: mensagem.corpo,
        }),
        signal: AbortSignal.timeout(this.tempoLimiteMs),
      });
    } catch (erro) {
      // A mensagem do erro de rede pode conter o host/URL; só o tipo importa.
      if (erro instanceof Error && (erro.name === 'TimeoutError' || erro.name === 'AbortError')) {
        throw new ResendTempoEsgotadoError();
      }
      throw new ResendFalhaError(null);
    }
    if (!resposta.ok) {
      await resposta.body?.cancel().catch(() => undefined);
      throw new ResendFalhaError(resposta.status);
    }
    await resposta.body?.cancel().catch(() => undefined);
  }
}
