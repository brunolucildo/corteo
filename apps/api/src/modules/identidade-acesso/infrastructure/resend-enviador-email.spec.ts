import { describe, expect, it, vi } from 'vitest';
import { LoggerJson } from '../../../shared/logger-json.js';
import { TrabalhoSegundoPlanoEmProcesso } from '../../../infrastructure/trabalho-segundo-plano-em-processo.js';
import { criarEnviadorEmail } from './enviador-email-configurado.js';
import {
  ResendEnviadorEmail,
  ResendFalhaError,
  ResendTempoEsgotadoError,
} from './resend-enviador-email.js';

const MENSAGEM = {
  para: 'maria@exemplo.invalid',
  assunto: 'Assunto ficticio',
  corpo: 'Link: https://web.exemplo.invalid/redefinir-senha#token=tokenficticio-abc123xyz',
};
const CHAVE = 're_chave-ficticia-123';

function adaptador(busca: typeof fetch, tempoLimiteMs?: number): ResendEnviadorEmail {
  return new ResendEnviadorEmail({
    chave: CHAVE,
    remetente: 'Corteo <nao-responder@exemplo.invalid>',
    busca,
    ...(tempoLimiteMs === undefined ? {} : { tempoLimiteMs }),
  });
}

describe('ResendEnviadorEmail (fetch simulado; nada vai à rede)', () => {
  it('sucesso: POST em /emails com Bearer, JSON correto e uma única chamada', async () => {
    const busca = vi.fn(() => Promise.resolve(Response.json({ id: 'x' }, { status: 200 })));
    await adaptador(busca as unknown as typeof fetch).enviar(MENSAGEM);

    expect(busca).toHaveBeenCalledTimes(1);
    const [url, init] = busca.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: `Bearer ${CHAVE}` });
    expect(JSON.parse(init.body as string)).toEqual({
      from: 'Corteo <nao-responder@exemplo.invalid>',
      to: [MENSAGEM.para],
      subject: MENSAGEM.assunto,
      text: MENSAGEM.corpo,
    });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it.each([422, 429, 500, 503])(
    'status %i: falha com só o status, sem repetir e sem ler o corpo',
    async (status) => {
      const busca = vi.fn(() =>
        Promise.resolve(new Response('{"message":"maria@exemplo.invalid recusado"}', { status })),
      );
      const erro = await adaptador(busca as unknown as typeof fetch)
        .enviar(MENSAGEM)
        .catch((e: unknown) => e);
      expect(erro).toBeInstanceOf(ResendFalhaError);
      expect((erro as ResendFalhaError).status).toBe(status);
      expect((erro as Error).message).not.toMatch(/exemplo\.invalid|recusado/);
      expect(busca).toHaveBeenCalledTimes(1);
    },
  );

  it('timeout: aborta com ResendTempoEsgotadoError, uma tentativa', async () => {
    const busca = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolver, rejeitar) => {
          init.signal?.addEventListener('abort', () => rejeitar(init.signal?.reason));
        }),
    );
    await expect(
      adaptador(busca as unknown as typeof fetch, 30).enviar(MENSAGEM),
    ).rejects.toBeInstanceOf(ResendTempoEsgotadoError);
    expect(busca).toHaveBeenCalledTimes(1);
  });

  it('erro de rede: ResendFalhaError sem a mensagem original', async () => {
    const busca = vi.fn(() =>
      Promise.reject(new TypeError('falha em api.resend.com maria@exemplo.invalid')),
    );
    const erro = await adaptador(busca as unknown as typeof fetch)
      .enviar(MENSAGEM)
      .catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ResendFalhaError);
    expect((erro as Error).message).not.toMatch(/exemplo\.invalid|resend\.com/);
  });

  it('vazamento de log: falha de envio no segundo plano registra só tarefa, tipo e correlationId', async () => {
    const logger = new LoggerJson();
    const espiaoErro = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const busca = vi.fn(() =>
      Promise.resolve(new Response('{"message":"maria@exemplo.invalid"}', { status: 500 })),
    );
    const fila = new TrabalhoSegundoPlanoEmProcesso(logger);
    const enviador = adaptador(busca as unknown as typeof fetch);
    fila.disparar('redefinicao_senha_enviar', 'corr-12345678', () => enviador.enviar(MENSAGEM));
    await fila.aguardarTodos();

    expect(espiaoErro).toHaveBeenCalledWith('falha_segundo_plano', {
      tarefa: 'redefinicao_senha_enviar',
      tipoErro: 'ResendFalhaError',
      correlationId: 'corr-12345678',
    });
    const registrado = JSON.stringify(espiaoErro.mock.calls);
    expect(registrado).not.toMatch(/exemplo\.invalid|tokenficticio|re_chave|Bearer/);
  });
});

describe('criarEnviadorEmail com resend', () => {
  it('cria o adaptador Resend com chave e remetente; sem eles, não', () => {
    expect(
      criarEnviadorEmail({
        EMAIL_ADAPTADOR: 'resend',
        RESEND_API_KEY: 'k',
        EMAIL_REMETENTE: 'r@x.invalid',
      }),
    ).toBeInstanceOf(ResendEnviadorEmail);
    expect(criarEnviadorEmail({ EMAIL_ADAPTADOR: 'resend' })).not.toBeInstanceOf(
      ResendEnviadorEmail,
    );
  });
});
