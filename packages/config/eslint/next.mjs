import nextVitals from 'eslint-config-next/core-web-vitals';

export default [
  {
    ignores: ['**/dist/**', '**/build/**', '**/.next/**', '**/coverage/**'],
  },
  ...nextVitals,
];
