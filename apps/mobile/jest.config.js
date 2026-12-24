// Com o pnpm os pacotes ficam em `node_modules/.pnpm/<nome>@<versão>/node_modules/<nome>`.
const transformar = [
  '\\.pnpm',
  '(jest-)?react-native',
  '@react-native(-community)?',
  'expo(nent)?',
  '@expo(nent)?/.*',
  'react-navigation',
  '@react-navigation/.*',
  'standard-navigation',
  'nativewind',
];

module.exports = {
  preset: 'jest-expo',
  setupFiles: ['<rootDir>/__tests__/preparo.ts'],
  // Os fluxos atravessam várias telas: com a máquina ocupada, os 5 s do padrão não bastam.
  testTimeout: 30_000,
  testMatch: ['<rootDir>/__tests__/**/*.test.{ts,tsx}'],
  // O CSS é processado pelo Metro (NativeWind); no Jest ele não existe.
  moduleNameMapper: { '\\.css$': '<rootDir>/__tests__/estilo.js' },
  transformIgnorePatterns: [`node_modules/(?!(${transformar.join('|')}))`],
};
