/** Cores neutras, as mesmas da web (`apps/web/app/globals.css`). */
export const cores = {
  claro: {
    fundo: '#f6f2ea',
    superficie: '#fffdf8',
    texto: '#1d1a15',
    suave: '#4f4940',
    borda: '#d8d0c2',
    acento: '#1f5c46',
    'acento-texto': '#ffffff',
    erro: '#a3262a',
  },
  escuro: {
    fundo: '#16130f',
    superficie: '#211d17',
    texto: '#f3ede2',
    suave: '#c9c0b0',
    borda: '#3d372d',
    acento: '#7fd1ae',
    'acento-texto': '#10231b',
    erro: '#ff9b9e',
  },
};

/**
 * Alvo de toque mínimo (48 dp no Android, acima dos 44 pt do iOS). Vai em `style`: o `rem` do
 * NativeWind no nativo é 14, então classes como `h-12` dariam 42.
 */
export const ALVO_MINIMO = 48;
