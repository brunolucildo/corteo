const TAMANHO_MAXIMO_ROTULO = 40;

const NAVEGADORES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bedg(e|a|ios)?\//i, 'Edge'],
  [/\b(opr|opera)\//i, 'Opera'],
  [/\bfirefox\/|\bfxios\//i, 'Firefox'],
  [/\b(chrome|chromium|crios)\//i, 'Chrome'],
  [/\bsafari\//i, 'Safari'],
];

const SISTEMAS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bandroid\b/i, 'Android'],
  [/\b(iphone|ipad|ipod)\b/i, 'iOS'],
  [/\bwindows\b/i, 'Windows'],
  [/\b(macintosh|mac os x)\b/i, 'macOS'],
  [/\blinux\b|\bx11\b/i, 'Linux'],
];

/**
 * Rótulo GROSSO do agente (ex.: "Chrome em Windows"). Minimização (ajuste 15): o `User-Agent` bruto
 * nunca é guardado nem logado; só famílias de uma lista fixa.
 */
export function rotuloAgente(agenteBruto: string | undefined): string {
  const texto = (agenteBruto ?? '').slice(0, 512);
  const navegador = NAVEGADORES.find(([padrao]) => padrao.test(texto))?.[1];
  const sistema = SISTEMAS.find(([padrao]) => padrao.test(texto))?.[1];
  const rotulo =
    navegador && sistema
      ? `${navegador} em ${sistema}`
      : (navegador ?? (sistema ? `Dispositivo ${sistema}` : 'Dispositivo desconhecido'));
  return rotulo.slice(0, TAMANHO_MAXIMO_ROTULO);
}
