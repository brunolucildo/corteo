// O Tailwind carrega este arquivo pelo jiti, que também resolve o `require` do TypeScript.
const { cores } = require('./src/tema/tokens');

/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      // Uma cor por tema: `bg-fundo` no claro e `dark:bg-escuro-fundo` no escuro.
      colors: { ...cores.claro, escuro: cores.escuro },
    },
  },
};
