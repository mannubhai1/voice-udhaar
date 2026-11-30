import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { featureAvailable, KEY_NOT_SET } from '../../src/ui/StatusBanner';

const root = resolve(__dirname, '../..');

describe('REQ-001: keyless operation', () => {
  it('[REQ-001] empty optional variable shows "key not set"', () => {
    const s = featureAvailable('VITE_OPTIONAL_FEATURE_KEY', { VITE_OPTIONAL_FEATURE_KEY: '' });
    expect(s.available).toBe(false);
    expect(s.message).toBe(KEY_NOT_SET);
    expect(s.message).toBe('key not set');
  });

  it('[REQ-001] missing or non-string variable never throws', () => {
    expect(() => featureAvailable('NOPE', {})).not.toThrow();
    expect(featureAvailable('NOPE', {}).message).toBe('key not set');
    expect(featureAvailable('X', { X: 5 }).available).toBe(false);
    expect(featureAvailable('X', { X: '   ' }).available).toBe(false);
  });

  it('[REQ-001] set variable is available', () => {
    expect(featureAvailable('X', { X: 'abc' }).available).toBe(true);
  });
});

describe('REQ-026: scaffold', () => {
  it('[REQ-026] package.json scripts match design', () => {
    const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
    expect(pkg.scripts.dev).toBe('vite');
    expect(pkg.scripts.build).toBe('tsc && vite build');
    expect(pkg.scripts.test).toBe('vitest --run');
  });

  it('[REQ-026] .env.example holds only the placeholder', () => {
    const env = readFileSync(resolve(root, '.env.example'), 'utf8');
    expect(env).toContain('VITE_OPTIONAL_FEATURE_KEY=your-key-here');
  });

  it('[REQ-026] index.html is titled Voice Udhaar', () => {
    expect(readFileSync(resolve(root, 'index.html'), 'utf8')).toContain('<title>Voice Udhaar</title>');
  });
});

describe('REQ-025: folder layout', () => {
  it.each(['lang', 'parser', 'dialogue', 'ledger', 'storage', 'speech', 'ui', 'hooks'])(
    '[REQ-025] src/%s exists',
    (d) => expect(existsSync(resolve(root, 'src', d))).toBe(true),
  );
  it.each(['unit', 'properties'])('[REQ-025] tests/%s exists', (d) =>
    expect(existsSync(resolve(root, 'tests', d))).toBe(true),
  );
});
