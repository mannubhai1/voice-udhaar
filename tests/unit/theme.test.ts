import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../../src/ui/theme.css'), 'utf8');

function tokens(): Record<string, string> {
  const root = /:root\s*\{([^}]*)\}/.exec(css);
  if (!root) throw new Error(':root block not found in theme.css');
  const out: Record<string, string> = {};
  for (const m of root[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out[m[1]] = m[2].trim();
  return out;
}

function channel(v: number): number {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`not a 6-digit hex colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return 0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const t = tokens();

// [foreground token, background token] pairs as actually used in theme.css
const PAIRS: Array<[string, string]> = [
  ['--color-text', '--color-bg'], // body
  ['--color-text', '--color-surface'], // cards, .btn, input
  ['--color-text-muted', '--color-bg'],
  ['--color-text-muted', '--color-surface'], // .label-en, .reply-en, .entry-time
  ['--color-text-muted', '--color-warn-bg'], // muted text inside .entry-deleted
  ['--color-primary-text', '--color-primary'], // .btn-primary, .mic-button
  ['--color-ok', '--color-surface'], // .saved-tick
  ['--color-ok', '--color-bg'],
  ['--color-warn-text', '--color-warn-bg'], // banners, reset-confirm
  ['--color-text', '--color-warn-bg'],
];

describe('REQ-004 / REQ-025 theme: WCAG contrast', () => {
  for (const [fg, bg] of PAIRS) {
    it(`${fg} on ${bg} is at least 4.5:1`, () => {
      expect(t[fg], fg).toBeDefined();
      expect(t[bg], bg).toBeDefined();
      expect(contrast(t[fg], t[bg])).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe('REQ-004 / REQ-025 theme: sizes', () => {
  const fontTokens = Object.keys(t).filter((k) => k.startsWith('--font-size-'));

  it('defines font-size tokens', () => {
    expect(fontTokens).toEqual(
      expect.arrayContaining(['--font-size-base', '--font-size-small', '--font-size-heading']),
    );
  });

  for (const k of fontTokens) {
    it(`${k} is at least 18px`, () => {
      const m = /^(\d+(?:\.\d+)?)px$/.exec(t[k]);
      expect(m, `${k} must be in px, got ${t[k]}`).not.toBeNull();
      expect(parseFloat(m![1])).toBeGreaterThanOrEqual(18);
    });
  }

  it('--mic-size is at least 96px', () => {
    const m = /^(\d+(?:\.\d+)?)px$/.exec(t['--mic-size'] ?? '');
    expect(m).not.toBeNull();
    expect(parseFloat(m![1])).toBeGreaterThanOrEqual(96);
  });
});

describe('REQ-004 / REQ-025 theme: no fixed width over 360px', () => {
  it('has no width or min-width declaration above 360px', () => {
    const offenders: string[] = [];
    for (const m of css.matchAll(/(?<![\w-])(width|min-width)\s*:\s*([^;}]+)/g)) {
      const px = /(\d+(?:\.\d+)?)px/.exec(m[2]);
      if (px && parseFloat(px[1]) > 360) offenders.push(`${m[1]}: ${m[2].trim()}`);
    }
    expect(offenders).toEqual([]);
  });

  it('has no px literal over 360 in a non-max-width width declaration via tokens', () => {
    const wide = Object.entries(t).filter(([, v]) => /^(\d+(?:\.\d+)?)px$/.test(v) && parseFloat(v) > 360);
    expect(wide).toEqual([]);
  });
});
