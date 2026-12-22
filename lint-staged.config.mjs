// Gate 1 (QA.md §3): roda só nos arquivos em stage.
// ESLint sem --fix: o erro bloqueia o commit e quem corrige é a pessoa.
// Prettier com --write: só formata os arquivos em stage (o lint-staged os adiciona de volta).
export default {
  '*.{ts,tsx,js,mjs,cjs}': ['eslint --max-warnings=0', 'prettier --write'],
  '*.{json,yml,yaml,css}': 'prettier --write',
};
