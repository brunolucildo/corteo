import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DIRETORIO_CAPTURA_EMAIL } from '../portas';

export interface MensagemCapturada {
  para: string;
  assunto: string;
  corpo: string;
}

async function lerCapturadas(): Promise<MensagemCapturada[]> {
  let arquivos: string[];
  try {
    arquivos = (await readdir(DIRETORIO_CAPTURA_EMAIL)).filter((a) => a.endsWith('.json'));
  } catch {
    return []; // o adaptador cria o diretório no primeiro envio
  }
  const lidas: MensagemCapturada[] = [];
  for (const arquivo of arquivos.sort()) {
    try {
      lidas.push(
        JSON.parse(
          await readFile(join(DIRETORIO_CAPTURA_EMAIL, arquivo), 'utf8'),
        ) as MensagemCapturada,
      );
    } catch {
      // arquivo removido entre a listagem e a leitura: ignora
    }
  }
  return lidas;
}

/** Mensagens capturadas para este destinatário (e-mail único por teste), da mais antiga à mais nova. */
export async function mensagensPara(email: string): Promise<MensagemCapturada[]> {
  return (await lerCapturadas()).filter((m) => m.para === email);
}

/** O envio acontece DEPOIS da resposta da API: espera (com teto) a quantidade esperada de mensagens. */
export async function aguardarMensagens(
  email: string,
  quantidade: number,
  limiteMs = 10_000,
): Promise<MensagemCapturada[]> {
  const fim = Date.now() + limiteMs;
  for (;;) {
    const mensagens = await mensagensPara(email);
    if (mensagens.length >= quantidade) return mensagens;
    if (Date.now() > fim) {
      throw new Error(
        `esperava ${quantidade} mensagem(ns) capturada(s), vieram ${mensagens.length}`,
      );
    }
    await new Promise((resolver) => setTimeout(resolver, 100));
  }
}

/** Token do link (fragmento `#token=`) de uma mensagem capturada. */
export function tokenDaMensagem(mensagem: MensagemCapturada): string {
  const token = /#token=([A-Za-z0-9_-]{43})/.exec(mensagem.corpo)?.[1];
  if (!token) throw new Error('mensagem sem token no link');
  return token;
}
