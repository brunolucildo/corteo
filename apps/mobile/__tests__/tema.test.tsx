import { afterEach, beforeAll, describe, expect, it, jest } from '@jest/globals';
import { screen } from 'expo-router/testing-library';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { StyleSheet } from 'react-native';
import { colorScheme } from 'nativewind';
import { cssToReactNativeRuntimeOptions } from 'nativewind/dist/metro/common';
import { registerCSS, setupAllComponents } from 'react-native-css-interop/test';
import { cores } from '../src/tema/tokens';
import { abrirApp, simularApi } from './apoio';

// Compila o CSS real do app (Tailwind + preset do NativeWind), como o Metro faz.
let css = '';
beforeAll(() => {
  const raiz = path.join(__dirname, '..');
  css = execFileSync(
    process.execPath,
    [require.resolve('tailwindcss/lib/cli.js'), '-c', 'tailwind.config.js', '-i', 'global.css'],
    {
      cwd: raiz,
      env: { ...process.env, NATIVEWIND_OS: 'android' },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    },
  );
}, 60_000);

afterEach(() => {
  jest.restoreAllMocks();
});

describe.each(['claro', 'escuro'] as const)('sistema no tema %s', (tema) => {
  it('a tela de login usa as cores do tema', async () => {
    simularApi();
    // No Jest o registro dos componentes não é automático, nem há CSS processado pelo Metro.
    setupAllComponents();
    registerCSS(css, { ...cssToReactNativeRuntimeOptions, inlineRem: 14 });
    // Em teste, é assim que se informa o tema do sistema ao NativeWind.
    colorScheme.set(tema === 'claro' ? 'light' : 'dark');
    await abrirApp();

    const titulo = await screen.findByRole('header', { name: 'Entrar no Corteo' });
    expect(StyleSheet.flatten(titulo.props.style)).toMatchObject({ color: cores[tema].texto });
    expect(StyleSheet.flatten(screen.getByLabelText('E-mail').props.style)).toMatchObject({
      backgroundColor: cores[tema].superficie,
      color: cores[tema].texto,
    });
  });
});
