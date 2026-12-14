import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import globals from 'globals';
import architecture from './scripts/eslint-architecture.cjs';

export default tseslint.config(
  { ignores: ['dist/**', 'node_modules/**', 'src/generated/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended.map(config => ({ ...config, files: ['src/**/*.ts'] })),
  { languageOptions: { globals: globals.node } },
  { files: ['src/**/*.ts'], plugins: { architecture }, rules: { 'architecture/boundaries': 'error' } },
);
