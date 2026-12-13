import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** Every adapter in adapters/, sorted by slug. */
export function loadAdapters(dir = join(ROOT, 'adapters')) {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));
}

/** Where a demo shop listens. SHOP_HOST lets CI or Docker point elsewhere. */
export function shopBase(adapter) {
  const host = process.env.SHOP_HOST || '127.0.0.1';
  return `http://${host}:${adapter.port}`;
}

export function loadCatalog(file = join(ROOT, 'data', 'catalog.json')) {
  return JSON.parse(readFileSync(file, 'utf8')).phones;
}
