import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const readme = readFileSync(resolve(__dirname, '../../README.md'), 'utf8');

describe('REQ-027 README', () => {
  it('REQ-025 explains what the app is', () => {
    expect(readme).toMatch(/^## What it is/m);
    expect(readme).toMatch(/voice-first credit ledger/i);
  });

  it('REQ-025 documents the Docker run command and port 3000', () => {
    expect(readme).toContain('docker compose up --build');
    expect(readme).toContain('http://localhost:3000');
  });

  it('REQ-025 documents the npm run command', () => {
    expect(readme).toContain('npm install && npm run dev');
  });

  it('REQ-025 states Chrome on Android and the HTTPS or localhost requirement', () => {
    expect(readme).toContain('Chrome on Android');
    expect(readme).toMatch(/HTTPS/);
    expect(readme).toMatch(/localhost/);
  });

  it('REQ-025 has a 60-second demo covering order, balance, payment, undo, duplicate and setup', () => {
    const start = readme.indexOf('## 60-second demo');
    expect(start).toBeGreaterThanOrEqual(0);
    const rest = readme.slice(start + 5);
    const next = rest.search(/^## /m);
    const demo = next === -1 ? rest : rest.slice(0, next);
    for (const step of ['Order', 'Balance', 'Payment', 'Undo', 'Duplicate', 'Setup']) {
      expect(demo).toMatch(new RegExp(`\\*\\*${step}`));
    }
  });

  it('REQ-025 explains how to add a language via src/lang', () => {
    expect(readme).toMatch(/^## Adding a language/m);
    expect(readme).toContain('src/lang/');
    expect(readme).toContain('src/lang/index.ts');
  });
});

describe('REQ-025 README English UI', () => {
  it('documents the English UI, en-IN recognition and Hinglish input', () => {
    expect(readme).toMatch(/English only/);
    expect(readme).toContain('`en-IN`');
    expect(readme).toMatch(/Hinglish/);
  });
});
