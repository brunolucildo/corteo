export abstract class HashSenha {
  /** PHC `$argon2id$...` com sal aleatório. */
  abstract gerar(senha: string): Promise<string>;
  /** Compara em tempo constante; hash malformado dá `false`. */
  abstract verificar(senha: string, hash: string): Promise<boolean>;
  /** Hash fictício, com os mesmos parâmetros, para igualar o custo quando a conta não existe (R5). */
  abstract hashFicticio(): Promise<string>;
}

export interface DadosToken {
  contaId: string;
  sessaoId: string;
}

export abstract class TokenAcesso {
  /** JWT HS256 de 15 minutos; `iat`/`exp` vêm do relógio injetado. */
  abstract emitir(dados: DadosToken, agora: Date): Promise<{ token: string; expiraEm: Date }>;
  /** `undefined` para qualquer falha (assinatura, emissor, público, prazo, claims). */
  abstract validar(token: string, agora: Date): Promise<DadosToken | undefined>;
}

export interface RefreshGerado {
  /** Valor opaco entregue ao cliente; nunca persistido. */
  token: string;
  /** SHA-256 (hex) do token; é o que se guarda. */
  hash: string;
}

export abstract class GeradorRefresh {
  abstract gerar(): RefreshGerado;
  abstract hashDe(token: string): string;
  /** Formato esperado do token (descarta lixo antes de ir ao banco). */
  abstract formatoValido(token: string): boolean;
}
