import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// TypeScript handles undefined names and declaration checks. ESLint checks
// runtime control flow and unused local values, including in test fixtures.
export default tseslint.config(
  { ignores: ['dist/**', 'coverage/**', 'node_modules/**'] },
  tseslint.configs.base,
  js.configs.recommended,
  tseslint.configs.eslintRecommended,
  {
    files: ['**/*.ts'],
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-unused-vars': ['error', {
        args: 'none', caughtErrors: 'none', ignoreRestSiblings: true,
        varsIgnorePattern: '^_',
      }],
    },
  },
);
