// TSK-045 (REQ-025, REQ-026; DES-017, DES-001): traceability and scaffold hygiene.
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, join } from 'node:path';

const root = resolve(__dirname, '../..');

function walk(dir: string, accept: (f: string) => boolean): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, accept));
    else if (accept(p)) out.push(p);
  }
  return out;
}

const testFiles = walk(resolve(root, 'tests'), (f) => /\.test\.tsx?$/.test(f));
const titleLines = testFiles
  .flatMap((f) => readFileSync(f, 'utf8').split('\n'))
  .filter((l) => /\b(describe|it|test)(\.each\([^)]*\))?\s*\(/.test(l));

describe('REQ-025 traceability', () => {
  for (let i = 1; i <= 27; i++) {
    const tag = `REQ-${String(i).padStart(3, '0')}`;
    it(`[REQ-025] ${tag} has at least one test whose title carries its tag`, () => {
      expect(titleLines.some((l) => l.includes(tag))).toBe(true);
    });
  }
});

describe('REQ-026 scaffold hygiene', () => {
  it('[REQ-026] npm test runs vitest once (no watch)', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    expect(pkg.scripts.test).toBe('vitest --run');
  });

  it('[REQ-026] application code under src exceeds 300 lines', () => {
    const files = walk(resolve(root, 'src'), (f) => /\.(ts|tsx)$/.test(f));
    const lines = files.reduce((n, f) => n + readFileSync(f, 'utf8').split('\n').length, 0);
    expect(lines).toBeGreaterThan(300);
  });

  it('[REQ-026] no Vite starter content remains', () => {
    for (const p of ['src/App.css', 'src/assets/react.svg', 'src/counter.ts', 'src/App.tsx']) {
      expect(existsSync(resolve(root, p))).toBe(false);
    }
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    expect(html).not.toContain('Vite + React');
  });
});
