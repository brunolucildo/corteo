import { FusoHorarioInvalidoError } from './erros.js';

/** Região/cidade (com subníveis) ou UTC; recusa deslocamentos (+03:00) e siglas legadas (BRT, EST). */
const FORMATO = /^([A-Za-z]+(\/[A-Za-z0-9_+-]+)+|UTC)$/;

/** Nome em estilo canônico (palavras capitalizadas), para fusos que o runtime resolve como apelido. */
const ESTILO_CANONICO = /^[A-Z][A-Za-z0-9+-]*(\/[A-Z][A-Za-z0-9+-]*([_-][A-Za-z][a-z]*)*)+$/;

/**
 * Valida contra a base IANA do próprio runtime (sem dependência nova): `Intl.DateTimeFormat` só
 * aceita nomes que conhece. A caixa precisa ser a canônica: o nome resolvido deve ser idêntico ao
 * informado ou, quando o runtime o resolve para o nome antigo do mesmo fuso (ex.:
 * `America/Argentina/Buenos_Aires` → `America/Buenos_Aires`), o informado deve ter caixa canônica.
 */
export function validarFusoHorario(texto: string): string {
  const fuso = texto.trim();
  if (!FORMATO.test(fuso)) throw new FusoHorarioInvalidoError();
  let resolvido: string;
  try {
    resolvido = new Intl.DateTimeFormat('en', { timeZone: fuso }).resolvedOptions().timeZone;
  } catch {
    throw new FusoHorarioInvalidoError();
  }
  const mesmoNome = resolvido === fuso;
  const apelidoComCaixaCanonica =
    resolvido.toLowerCase() !== fuso.toLowerCase() && ESTILO_CANONICO.test(fuso);
  if (!mesmoNome && !apelidoComCaixaCanonica) throw new FusoHorarioInvalidoError();
  return fuso;
}
