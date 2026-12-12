import js from '@eslint/js'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/*.d.ts',
      '**/bin-dist/**',
      // The Ember addon and the test apps have their own projects.
      'packages/ember/**',
      'test-apps/**',
      // Fixture projects that the tests build.
      'packages/*/tests/fixtures/**',
      // The Workbench release kit: a locked copy (scripts/release-kit/lock.json).
      'scripts/release-kit/**',
      // The copy of buildIndex from the Scribe bundle (scripts/scribe-palette/sync.mjs).
      'scripts/scribe-palette/build-index.mjs',
      '.claude/**',
      // The expected output of `till gen`: the vectors compare it byte for byte.
      'spec/**',
      'docs/**',
      '_site/**',
      // Ruby and Python have their own linters (RuboCop, Ruff).
      'ruby/**',
      'python/**',
      // The shared Ember Workbench footer: copies of the kit, written by its script.
      'scripts/workbench-footer/**',
      // The Ember Workbench "Works on" kit: a copy, checked by scripts/workbench-works-on.test.mjs.
      'scripts/workbench-works-on/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    // Tests and build tools are outside the publishable projects on purpose, so type-aware
    // lint uses a project that includes them.
    files: [
      '*.config.ts',
      'eslint.config.js',
      'packages/*/tsup.config.ts',
      'packages/*/vitest.config.ts',
      'packages/*/tests/**/*.ts',
      'scripts/*.mjs',
      'scripts/scribe-palette/*.mjs',
      'packages/*/scripts/*.mjs',
    ],
    languageOptions: {
      parserOptions: {
        projectService: false,
        project: './tsconfig.tools.json',
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ['scripts/*.mjs', 'scripts/scribe-palette/*.mjs', 'packages/*/scripts/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', fetch: 'readonly', process: 'readonly' },
    },
  },
)
