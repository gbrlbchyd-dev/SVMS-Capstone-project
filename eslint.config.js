import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist', 'release', 'build']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: [
      'src/components/AcademicYearSelectorBanner.tsx',
      'src/components/FrequentOffensesPanel.tsx',
      'src/components/RichResolutionEditor.tsx',
      'src/components/StudentDatabaseImportModal.tsx',
      'src/components/TableEnhancements.tsx',
      'src/lib/handbookMarkdown.tsx',
    ],
    rules: {
      'react-refresh/only-export-components': 'off',
    },
  },
])
