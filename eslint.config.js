import js from '@eslint/js';
import ts from 'typescript-eslint';

const LAYERS = ['data', 'sim', 'world', 'view', 'ui'];

/** Eine Schicht darf nur aus `allowed` importieren; `packages` sind verbotene Pakete. */
const layer = (name, allowed, packages = []) => ({
  files: [`src/${name}/**/*.ts`],
  rules: {
    'no-restricted-imports': ['error', {
      patterns: [
        ...LAYERS.filter((l) => l !== name && !allowed.includes(l)).map((l) => ({
          group: [`**/${l}/**`, `**/${l}`],
          message: `${name}/ darf nicht aus ${l}/ importieren.`,
        })),
        { group: ['**/main'], message: 'Nur main.ts verbindet die Schichten.' },
        ...packages.map((p) => ({ group: [p, `${p}/**`], message: `${name}/ darf ${p} nicht benutzen.` })),
      ],
    }],
  },
});

const THREE = 'three';
const RAPIER = '@dimforge/**';

export default ts.config(
  { ignores: ['_legacy/**', 'dist/**', 'node_modules/**', 'logs/**', 'artifacts/**', 'test-results/**'] },
  js.configs.recommended,
  ...ts.configs.recommended,
  layer('data', [], [THREE, RAPIER]),
  layer('sim', ['data'], [THREE, RAPIER]),
  layer('world', ['sim', 'data'], [THREE]),
  layer('view', ['sim', 'world', 'data'], [RAPIER]),
  layer('ui', ['sim', 'data'], [THREE, RAPIER]),
  {
    files: ['src/sim/**/*.ts'],
    rules: {
      'no-restricted-globals': ['error', 'window', 'document', 'localStorage', 'performance', 'globalThis', 'self'],
      'no-restricted-properties': ['error',
        { object: 'Math', property: 'random', message: 'Zufall kommt aus dem Seed (sim/rng.ts).' },
        { object: 'Date', property: 'now', message: 'Zeit kommt von aussen.' },
      ],
      'no-restricted-syntax': ['error', { selector: "NewExpression[callee.name='Date']", message: 'Zeit kommt von aussen.' }],
    },
  },
);
