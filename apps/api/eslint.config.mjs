import base from '@karaoke/config/eslint/base';

export default [
  ...base,
  {
    files: ['src/**/*.ts'],
    rules: {
      // Nest constructor injection and module decorators require runtime class values.
      '@typescript-eslint/consistent-type-imports': 'off',
      // Decorated Nest modules are intentionally represented by empty classes.
      '@typescript-eslint/no-extraneous-class': 'off',
    },
  },
];
