import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint();
const errors = async (file: string, code: string) => {
  const [r] = await eslint.lintText(code, { filePath: file });
  return r.messages.filter((m) => m.severity === 2).map((m) => m.ruleId);
};
const use = (from: string) => `import * as x from '${from}';\nexport default x;\n`;

describe('Schichtregeln schlagen wirklich an', () => {
  it.each([
    ['src/sim/a.ts', 'three'], ['src/sim/a.ts', '@dimforge/rapier3d-compat'],
    ['src/sim/a.ts', '../world/PhysicsWorld'], ['src/sim/a.ts', '../view/View'], ['src/sim/a.ts', '../ui/Hud'],
    ['src/sim/statics/a.ts', '../../world/PhysicsWorld'],
    ['src/data/a.ts', '../sim/Simulation'],
    ['src/world/a.ts', 'three'], ['src/world/a.ts', '../view/View'], ['src/world/a.ts', '../ui/Hud'],
    ['src/view/a.ts', '@dimforge/rapier3d-compat'], ['src/view/a.ts', '../ui/Hud'],
    ['src/ui/a.ts', '../world/Session'], ['src/ui/a.ts', '../view/View'], ['src/ui/a.ts', 'three'],
  ])('%s darf %s nicht importieren', async (file, from) => {
    expect(await errors(file, use(from))).toContain('no-restricted-imports');
  });

  it.each(['window.x', 'document.x', 'localStorage.x', 'performance.now()', 'Date.now()', 'Math.random()', 'new Date()'])(
    'sim/ darf %s nicht benutzen', async (expr) => {
      expect((await errors('src/sim/a.ts', `export default ${expr};\n`)).length).toBeGreaterThan(0);
    });

  it('erlaubte Importe bleiben erlaubt', async () => {
    expect(await errors('src/sim/a.ts', use('../data/balance.json'))).toEqual([]);
    expect(await errors('src/world/a.ts', use('../sim/Simulation'))).toEqual([]);
    expect(await errors('src/view/a.ts', use('../world/Session'))).toEqual([]);
  });
});
