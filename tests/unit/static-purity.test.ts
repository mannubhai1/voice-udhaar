import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(__dirname, '../..');

function tsFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...tsFiles(p));
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

/** Remove comments so prose in comments does not trigger the checks. */
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('REQ-006', () => {
  const dirs = ['src/parser', 'src/dialogue', 'src/ledger'];
  const forbidden = [/\blocalStorage\b/, /\bdocument\b/, /\bwindow\b/, /Date\.now/];

  it('[REQ-006] pure-core directories contain source files to check', () => {
    expect(tsFiles(join(root, 'src/parser')).length).toBeGreaterThan(0);
    expect(tsFiles(join(root, 'src/ledger')).length).toBeGreaterThan(0);
  });

  for (const d of dirs) {
    it(`[REQ-006] ${d} has no localStorage, document, window or Date.now`, () => {
      for (const f of tsFiles(join(root, d))) {
        const code = stripComments(readFileSync(f, 'utf8'));
        for (const re of forbidden) {
          expect(re.test(code), `${f} matches ${re}`).toBe(false);
        }
      }
    });
  }
});

describe('REQ-009', () => {
  it('[REQ-009] parser logic has no Devanagari characters (words live in the Language_File)', () => {
    const files = tsFiles(join(root, 'src/parser'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const code = readFileSync(f, 'utf8');
      expect(/[\u0900-\u097F]/.test(code), `${f} contains Devanagari`).toBe(false);
    }
  });

  it('[REQ-009] parser logic has no Roman Hindi/Marathi word literals', () => {
    const words = ['shikanji', 'sandwich', 'rohan', 'haan', 'nahi', 'rupaye', 'teen', 'paanch', 'bees', 'pachaas'];
    for (const f of tsFiles(join(root, 'src/parser'))) {
      const code = stripComments(readFileSync(f, 'utf8')).toLowerCase();
      for (const w of words) expect(code.includes(w), `${f} contains "${w}"`).toBe(false);
    }
  });
});

describe('REQ-025', () => {
  it('[REQ-025] the unit tests for this task carry REQ tags in titles', () => {
    for (const n of ['parser', 'numbers', 'fuzzy', 'normalize', 'static-purity']) {
      const src = readFileSync(join(root, `tests/unit/${n}.test.ts`), 'utf8');
      expect(/it\(\s*[`'"]\[REQ-\d{3}\]/.test(src), n).toBe(true);
      expect(/describe\(\s*'REQ-\d{3}'/.test(src), n).toBe(true);
    }
  });
});
