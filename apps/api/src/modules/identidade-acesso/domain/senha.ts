export const TAMANHO_MINIMO_SENHA = 8;
export const TAMANHO_MAXIMO_SENHA = 128;

export const MENSAGEM_SENHA_FRACA = `A senha deve ter no mínimo ${TAMANHO_MINIMO_SENHA} caracteres, com maiúscula, número e símbolo.`;
export const MENSAGEM_SENHA_LONGA = `A senha deve ter no máximo ${TAMANHO_MAXIMO_SENHA} caracteres.`;

/** Símbolo = qualquer caractere que não seja letra, número nem espaço. */
const SIMBOLO = /[^\p{L}\p{N}\s]/u;
const MAIUSCULA = /\p{Lu}/u;
const NUMERO = /\p{Nd}/u;

/** Política de senha (spec 0003, R1). Devolve a mensagem do problema, ou `undefined` se válida. */
export function validarPoliticaSenha(senha: string): string | undefined {
  if (senha.length > TAMANHO_MAXIMO_SENHA) return MENSAGEM_SENHA_LONGA;
  const ok =
    senha.length >= TAMANHO_MINIMO_SENHA &&
    MAIUSCULA.test(senha) &&
    NUMERO.test(senha) &&
    SIMBOLO.test(senha);
  return ok ? undefined : MENSAGEM_SENHA_FRACA;
}
