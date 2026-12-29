import parser from '@typescript-eslint/parser'
export default [{ files:['app/**/*.ts','app/**/*.tsx'], languageOptions:{parser,parserOptions:{ecmaFeatures:{jsx:true}}},rules:{'no-debugger':'error','no-eval':'error','no-duplicate-case':'error','no-dupe-keys':'error','no-unreachable':'error','no-unsafe-finally':'error','no-constant-condition':'error'}}]
