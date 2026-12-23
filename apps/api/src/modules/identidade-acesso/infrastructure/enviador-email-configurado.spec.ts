import { describe, expect, it } from 'vitest';
import { CapturaArquivoEnviadorEmail } from './captura-arquivo-enviador-email.js';
import { criarEnviadorEmail, EnviadorEmailIndisponivel } from './enviador-email-configurado.js';
import { ResendEnviadorEmail } from './resend-enviador-email.js';

describe('criarEnviadorEmail', () => {
  it('usa captura fora de produção, tolerando espaços', () => {
    const e = criarEnviadorEmail({ EMAIL_ADAPTADOR: ' captura ', EMAIL_CAPTURA_DIR: ' /tmp/x ' });
    expect(e).toBeInstanceOf(CapturaArquivoEnviadorEmail);
  });

  it('recusa captura com NODE_ENV=production', () => {
    const e = criarEnviadorEmail({
      EMAIL_ADAPTADOR: 'captura',
      EMAIL_CAPTURA_DIR: '/tmp/x',
      NODE_ENV: 'production',
    });
    expect(e).toBeInstanceOf(EnviadorEmailIndisponivel);
  });

  it('usa resend com chave e remetente fictícios', () => {
    const e = criarEnviadorEmail({
      EMAIL_ADAPTADOR: 'resend ',
      RESEND_API_KEY: 're_fake',
      EMAIL_REMETENTE: 'a@exemplo.test',
    });
    expect(e).toBeInstanceOf(ResendEnviadorEmail);
  });
});
