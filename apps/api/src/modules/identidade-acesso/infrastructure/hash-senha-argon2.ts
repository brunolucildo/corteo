import { argon2, randomBytes, timingSafeEqual, type Argon2Parameters } from 'node:crypto';
import { HashSenha } from '../application/portas.js';

/**
 * Custo do Argon2id confirmado pelo responsável (spec 0003, 2026-12-22): m=19456 KiB, t=2, p=1
 * (perfil da OWASP). `node:crypto.argon2` exige Node >= 24.7 (ver `engines` do pacote da API).
 */
export const CUSTO_ARGON2 = { memoriaKiB: 19456, iteracoes: 2, paralelismo: 1 } as const;
const TAMANHO_SAL = 16;
const TAMANHO_SAIDA = 32;
const VERSAO = 19; // 0x13

const PHC =
  /^\$argon2id\$v=19\$m=(\d{1,7}),t=(\d{1,2}),p=(\d{1,2})\$([A-Za-z0-9+/]{1,128})\$([A-Za-z0-9+/]{1,128})$/;

interface Custo {
  memoriaKiB: number;
  iteracoes: number;
  paralelismo: number;
}

function derivar(senha: string, sal: Buffer, custo: Custo, tamanho: number): Promise<Buffer> {
  const parametros: Argon2Parameters = {
    message: Buffer.from(senha, 'utf8'),
    nonce: sal,
    parallelism: custo.paralelismo,
    tagLength: tamanho,
    memory: custo.memoriaKiB,
    passes: custo.iteracoes,
  };
  return new Promise((resolver, rejeitar) => {
    argon2('argon2id', parametros, (erro, chave) => {
      if (erro) rejeitar(erro);
      else resolver(chave);
    });
  });
}

/** Argon2id assíncrono (fora da thread principal), saída em PHC, comparação em tempo constante. */
export class HashSenhaArgon2 extends HashSenha {
  private ficticio: Promise<string> | undefined;

  constructor(private readonly custo: Custo = CUSTO_ARGON2) {
    super();
  }

  async gerar(senha: string): Promise<string> {
    const sal = randomBytes(TAMANHO_SAL);
    const chave = await derivar(senha, sal, this.custo, TAMANHO_SAIDA);
    const { memoriaKiB: m, iteracoes: t, paralelismo: p } = this.custo;
    const b64 = (b: Buffer): string => b.toString('base64').replace(/=+$/, '');
    return `$argon2id$v=${VERSAO}$m=${m},t=${t},p=${p}$${b64(sal)}$${b64(chave)}`;
  }

  async verificar(senha: string, hash: string): Promise<boolean> {
    const partes = PHC.exec(hash);
    if (!partes) return false;
    const custo: Custo = {
      memoriaKiB: Number(partes[1]),
      iteracoes: Number(partes[2]),
      paralelismo: Number(partes[3]),
    };
    // Limites de sanidade: um hash adulterado não pode pedir memória ou tempo absurdos.
    if (
      custo.paralelismo < 1 ||
      custo.memoriaKiB < 8 * custo.paralelismo ||
      custo.memoriaKiB > 1_048_576 ||
      custo.iteracoes < 1
    ) {
      return false;
    }
    const sal = Buffer.from(partes[4] ?? '', 'base64');
    const esperado = Buffer.from(partes[5] ?? '', 'base64');
    if (sal.length < 8 || esperado.length < 4) return false;
    const obtido = await derivar(senha, sal, custo, esperado.length);
    return obtido.length === esperado.length && timingSafeEqual(obtido, esperado);
  }

  hashFicticio(): Promise<string> {
    // Senha aleatória descartada: ninguém a conhece, então nunca confere; só iguala o custo.
    this.ficticio ??= this.gerar(randomBytes(24).toString('hex'));
    return this.ficticio;
  }
}
