import js from '@eslint/js'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/coverage/**',
      'apps/mobile/ios/**',
      'apps/mobile/android/**',
      'apps/mobile/.expo/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    languageOptions: {
      globals: globals.node,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      'func-style': ['error', 'expression'],
      'no-nested-ternary': 'error',
      'prefer-const': 'error',
      curly: ['error', 'multi-line'],
      '@typescript-eslint/consistent-type-definitions': ['error', 'type'],
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // Only the permissions module reads a role. Everything else names an action and calls can().
    files: ['apps/*/src/**/*.ts', 'packages/*/src/**/*.ts'],
    ignores: ['**/permissions/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: "BinaryExpression[operator=/^[!=]==?$/]:has(MemberExpression[property.name='role'])",
          message: 'Do not compare a role here. Name an action and call can() or assertCan().',
        },
        {
          selector: "SwitchStatement > MemberExpression.discriminant[property.name='role']",
          message: 'Do not switch on a role here. Name an action and call can() or assertCan().',
        },
      ],
    },
  },
  {
    // Hermes, the app's JavaScript engine, lacks these newer array methods, so code the app runs must not use them.
    // Array's `with` is left out, as Kysely's `with` (a CTE) has the same name
    files: ['apps/mobile/src/**/*.{ts,tsx}', 'packages/*/src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-properties': [
        'error',
        ...['toSorted', 'toReversed', 'toSpliced', 'findLast', 'findLastIndex'].map((property) => ({
          property,
          message: 'Hermes lacks this. Copy the array and change the copy, or loop, instead.',
        })),
      ],
    },
  },
  {
    // React's event props take a function returning a promise, as react-hook-form's handleSubmit does
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    rules: {
      '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: { attributes: false } }],
    },
  },
  {
    // shadcn/ui's components, copied from its registry as they are, so a later `shadcn add` can update them
    files: ['apps/web/src/components/ui/**'],
    rules: { 'func-style': 'off', '@typescript-eslint/no-unnecessary-condition': 'off' },
  },
  {
    files: ['**/*.js'],
    extends: [tseslint.configs.disableTypeChecked],
  },
  {
    // Expo loads its config and config plugins with require(), so they are CommonJS
    files: ['apps/mobile/plugins/*.js', 'apps/mobile/app.config.js'],
    languageOptions: { sourceType: 'commonjs', globals: { module: 'writable', require: 'readonly' } },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    // Maestro runs these with its own globals: http, json, output, and each flow's env vars
    files: ['apps/mobile/.maestro/scripts/*.js'],
    languageOptions: {
      globals: { http: 'readonly', json: 'readonly', output: 'writable', EMAIL: 'readonly' },
    },
  },
)
