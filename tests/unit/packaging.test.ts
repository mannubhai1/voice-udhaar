import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = resolve(__dirname, '../..');
const read = (f: string): string => readFileSync(resolve(root, f), 'utf8');
const lines = (f: string): string[] => read(f).split(/\r?\n/).map((l) => l.trim());

describe('REQ-026 packaging: Dockerfile', () => {
  const df = read('Dockerfile');
  it('is multi-stage with a node build stage and an nginx runtime stage', () => {
    const froms = lines('Dockerfile').filter((l) => /^FROM\s/i.test(l));
    expect(froms.length).toBeGreaterThanOrEqual(2);
    expect(froms[0]).toMatch(/^FROM node:\S+ AS build$/i);
    expect(froms[froms.length - 1]).toMatch(/^FROM nginx/i);
  });
  it('builds the app and copies dist and nginx.conf into the nginx image', () => {
    expect(df).toContain('npm run build');
    expect(df).toContain('COPY --from=build /app/dist /usr/share/nginx/html');
    expect(df).toContain('COPY nginx.conf /etc/nginx/conf.d/default.conf');
    expect(df).toContain('EXPOSE 80');
  });
});

describe('REQ-026 packaging: docker-compose.yml', () => {
  it('builds from the current directory and maps 3000:80', () => {
    const l = lines('docker-compose.yml');
    expect(l).toContain('build: .');
    expect(l.some((x) => /^-\s*["']?3000:80["']?$/.test(x))).toBe(true);
  });
});

describe('REQ-026 packaging: nginx.conf', () => {
  it('serves the built files with SPA fallback on port 80', () => {
    const c = read('nginx.conf');
    expect(c).toMatch(/listen\s+80;/);
    expect(c).toContain('root /usr/share/nginx/html;');
    expect(c).toContain('index index.html;');
    expect(c).toMatch(/try_files\s+\$uri\s+\/index\.html;/);
  });
});

describe('REQ-026 packaging: ignore files and env example', () => {
  it('.dockerignore excludes node_modules and dist', () => {
    const l = lines('.dockerignore');
    expect(l).toContain('node_modules');
    expect(l).toContain('dist');
  });
  it('.gitignore excludes node_modules, dist and .env', () => {
    const l = lines('.gitignore');
    expect(l).toContain('node_modules');
    expect(l).toContain('dist');
    expect(l).toContain('.env');
  });
  it('.env.example exists with only placeholder key=value lines', () => {
    const l = lines('.env.example').filter((x) => x && !x.startsWith('#'));
    expect(l.length).toBeGreaterThan(0);
    for (const x of l) expect(x).toMatch(/^[A-Z_][A-Z0-9_]*=/);
  });
});

describe('REQ-001 packaging: package.json scripts', () => {
  const pkg = JSON.parse(read('package.json')) as { scripts: Record<string, string> };
  it('test script is "vitest --run"', () => {
    expect(pkg.scripts.test).toBe('vitest --run');
  });
  it('has dev and build scripts', () => {
    expect(pkg.scripts.dev).toBe('vite');
    expect(pkg.scripts.build).toContain('vite build');
  });
});

describe('REQ-001 packaging: index.html', () => {
  it('has the Voice Udhaar title and a root element', () => {
    const h = read('index.html');
    expect(h).toContain('<title>Voice Udhaar</title>');
    expect(h).toContain('<div id="root"></div>');
  });
});
