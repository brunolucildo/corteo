import { randomUUID } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { EnviadorEmail, type MensagemEmail } from '../application/portas.js';

/**
 * Adaptador de CAPTURA (dev e testes): NADA é enviado; cada mensagem vira um arquivo JSON
 * (`{para, assunto, corpo}`) no diretório configurado (ignorado pelo Git). Arquivo, e não memória,
 * porque a API do E2E roda em outro processo que o teste. Não registra destinatário nem corpo em log.
 * Escrita atômica (temporário + rename): o leitor nunca vê arquivo pela metade.
 */
export class CapturaArquivoEnviadorEmail extends EnviadorEmail {
  constructor(private readonly diretorio: string) {
    super();
  }

  async enviar(mensagem: MensagemEmail): Promise<void> {
    await mkdir(this.diretorio, { recursive: true });
    const base = `${Date.now()}-${randomUUID()}`;
    const temporario = join(this.diretorio, `${base}.tmp`);
    await writeFile(temporario, JSON.stringify(mensagem), { encoding: 'utf8', mode: 0o600 });
    await rename(temporario, join(this.diretorio, `${base}.json`));
  }
}
