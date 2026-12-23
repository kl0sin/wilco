// @ts-check
const eslint = require('@eslint/js');
const { defineConfig } = require('eslint/config');
const tseslint = require('typescript-eslint');
const angular = require('angular-eslint');

module.exports = defineConfig([
  {
    files: ['**/*.ts'],
    extends: [
      eslint.configs.recommended,
      tseslint.configs.recommended,
      tseslint.configs.stylistic,
      angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      '@angular-eslint/directive-selector': [
        'error',
        {
          type: 'attribute',
          prefix: 'app',
          style: 'camelCase',
        },
      ],
      '@angular-eslint/component-selector': [
        'error',
        {
          type: 'element',
          prefix: 'app',
          style: 'kebab-case',
        },
      ],
      // Host bindings and listeners go in `host: {}` metadata (docs/design/design-system.md 3.4).
      '@angular-eslint/prefer-host-metadata-property': 'error',
    },
  },
  {
    files: ['**/*.html'],
    extends: [angular.configs.templateRecommended, angular.configs.templateAccessibility],
    rules: {
      // app-switch renders a native button, which a label around it names and presses.
      '@angular-eslint/template/label-has-associated-control': [
        'error',
        { controlComponents: ['app-switch'] },
      ],
    },
  },
  {
    // Component templates only: src/index.html is not compiled by Angular, and route titles replace its <title>.
    files: ['src/app/**/*.html'],
    rules: {
      // Every user-facing string is wrapped for translation; English is the only language, so no custom ids yet. SVG geometry, id references (`aria-labelledby`, and the switch's `labelledBy`), the referrer policy, the motion classes of animate.enter and animate.leave, and the closed-union inputs of the atoms and molecules (appButton, size, tone, shape, kind, drawing) are not text.
      '@angular-eslint/template/i18n': [
        'error',
        {
          checkId: false,
          checkText: true,
          ignoreAttributes: [
            'd',
            'stroke-linecap',
            'aria-labelledby',
            'labelledBy',
            'referrerpolicy',
            'stroke-linejoin',
            'animate.enter',
            'animate.leave',
            'appButton',
            'size',
            'tone',
            'shape',
            'kind',
            'drawing',
            'look',
            'scene',
            'text-anchor',
            'scope',
          ],
        },
      ],
    },
  },
]);
