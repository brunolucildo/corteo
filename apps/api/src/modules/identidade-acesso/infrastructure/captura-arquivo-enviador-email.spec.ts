import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { CapturaArquivoEnviadorEmail } from './captura-arquivo-enviador-email.js';
import { criarEnviadorEmail, EnviadorEmailIndisponivel } from './enviador-email-configurado.js';

describe('CapturaArquivoEnviadorEmail (R6)', () => {
  let base: string;
  beforeEach(async () => {
    base = await mkdtemp(join(tmpdir(), 'corteo-captura-'));
  });
  afterEach(async () => {
    await rm(base, { recursive: true, force: true });
  });

  it('grava a mensagem como JSON (criando o diretório) sem deixar temporários', async () => {
    const diretorio = join(base, 'novo', 'caixa');
    const adaptador = new CapturaArquivoEnviadorEmail(diretorio);
    const mensagem = { para: 'a@exemplo.invalid', assunto: 'Assunto', corpo: 'Corpo com link' };

    await adaptador.enviar(mensagem);
    await adaptador.enviar({ ...mensagem, para: 'b@exemplo.invalid' });

    const arquivos = await readdir(diretorio);
    expect(arquivos).toHaveLength(2);
    expect(arquivos.every((a) => a.endsWith('.json'))).toBe(true);
    expect(arquivos.join('')).not.toContain('exemplo.invalid');
    const lidos = await Promise.all(
      arquivos.map(async (a) => JSON.parse(await readFile(join(diretorio, a), 'utf8')) as unknown),
    );
    expect(lidos).toContainEqual(mensagem);
  });
});

describe('criarEnviadorEmail', () => {
  it('captura com diretório usa a captura em arquivo', () => {
    expect(
      criarEnviadorEmail({ EMAIL_ADAPTADOR: 'captura', EMAIL_CAPTURA_DIR: '.x' }),
    ).toBeInstanceOf(CapturaArquivoEnviadorEmail);
  });

  it('sem configuração utilizável nada é enviado: todo envio falha com erro sem dados', async () => {
    for (const env of [{}, { EMAIL_ADAPTADOR: 'captura' }, { EMAIL_ADAPTADOR: 'smtp' }]) {
      const adaptador = criarEnviadorEmail(env);
      expect(adaptador).toBeInstanceOf(EnviadorEmailIndisponivel);
      await expect(
        adaptador.enviar({ para: 'a@exemplo.invalid', assunto: 'x', corpo: 'y' }),
      ).rejects.toMatchObject({ name: 'EnviadorEmailIndisponivelError' });
    }
  });
});
