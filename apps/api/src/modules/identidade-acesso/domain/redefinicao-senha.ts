/** Validade do link de redefinição: 1 hora (decisão de 2026-12-22, spec 0004, R2). */
export const DURACAO_REDEFINICAO_MS = 60 * 60 * 1000;

export const MENSAGEM_TOKEN_REDEFINICAO_INVALIDO = 'Link inválido ou expirado. Peça um novo link.';
export const MENSAGEM_SOLICITACAO_REDEFINICAO =
  'Se o e-mail estiver cadastrado, enviaremos um link para redefinir a senha.';

export interface NovaRedefinicao {
  contaId: string;
  /** SHA-256 (hex) do token; o token em si nunca é guardado. */
  tokenHash: string;
  criadaEm: Date;
  expiraEm: Date;
}

export interface RedefinicaoRegistrada extends NovaRedefinicao {
  usadoEm: Date | null;
  invalidadaEm: Date | null;
}

export function novaRedefinicao(contaId: string, tokenHash: string, agora: Date): NovaRedefinicao {
  return {
    contaId,
    tokenHash,
    criadaEm: new Date(agora.getTime()),
    expiraEm: new Date(agora.getTime() + DURACAO_REDEFINICAO_MS),
  };
}

/** Utilizável: não usado, não invalidado por pedido mais novo e ainda dentro da validade (R2, R4). */
export function redefinicaoUtilizavel(r: RedefinicaoRegistrada, agora: Date): boolean {
  return r.usadoEm === null && r.invalidadaEm === null && r.expiraEm.getTime() > agora.getTime();
}

/**
 * Link do e-mail: base SEMPRE de `WEB_ORIGEM` (nunca de `Host`/`Origin`) e token no FRAGMENTO, que
 * não vai ao servidor nem ao cabeçalho `Referer`.
 */
export function montarLinkRedefinicao(webOrigem: string | undefined, token: string): string {
  if (webOrigem === undefined || webOrigem === '') throw new Error('web_origem_ausente');
  return `${webOrigem}/redefinir-senha#token=${token}`;
}

export interface MensagemRedefinicao {
  assunto: string;
  corpo: string;
}

/** Texto provisório em pt-BR: só o necessário (o link); sem nome, sem e-mail no corpo. */
export function montarMensagemRedefinicao(link: string): MensagemRedefinicao {
  return {
    assunto: 'Redefinição de senha do Corteo',
    corpo: [
      'Recebemos um pedido para redefinir a senha da sua conta no Corteo.',
      '',
      'Para criar uma nova senha, abra o link abaixo. Ele vale por 1 hora e só pode ser usado uma vez:',
      link,
      '',
      'Se você não fez esse pedido, ignore este e-mail: sua senha continua a mesma.',
    ].join('\n'),
  };
}
