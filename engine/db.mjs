/* The demo database: one SQLite file, through Node's built-in node:sqlite. */
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { ROOT } from './adapters.mjs';

/* node:sqlite is stable enough for a demo but still prints an ExperimentalWarning on
   Node 22. Hide that one line so the quickstart output stays readable. */
const emitWarning = process.emitWarning;
process.emitWarning = (warning, ...rest) =>
  String(warning).includes('SQLite') ? undefined : emitWarning.call(process, warning, ...rest);
const { DatabaseSync } = await import('node:sqlite');

export const DEFAULT_DB = process.env.DB_PATH || join(ROOT, 'data', 'demo.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS phones (
  slug TEXT PRIMARY KEY, brand TEXT NOT NULL, model TEXT NOT NULL,
  network TEXT, ram INTEGER, storage INTEGER, availability TEXT
);
CREATE TABLE IF NOT EXISTS shops (
  slug TEXT PRIMARY KEY, name TEXT NOT NULL, base_url TEXT NOT NULL, lang TEXT
);
CREATE TABLE IF NOT EXISTS offers (
  phone_slug TEXT NOT NULL REFERENCES phones(slug), shop TEXT NOT NULL REFERENCES shops(slug),
  ram INTEGER, storage INTEGER NOT NULL, colour TEXT NOT NULL DEFAULT 'Default',
  title TEXT NOT NULL, price INTEGER, old_price INTEGER, stock TEXT NOT NULL,
  url TEXT, matched_by TEXT, run_id INTEGER, fetched_at TEXT NOT NULL,
  PRIMARY KEY (phone_slug, shop, storage, ram, colour)
);
CREATE TABLE IF NOT EXISTS sightings (
  run_id INTEGER NOT NULL, shop TEXT NOT NULL, title TEXT NOT NULL, url TEXT,
  price INTEGER, stock TEXT, outcome TEXT NOT NULL, slug TEXT, detail TEXT
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, started_at TEXT NOT NULL, finished_at TEXT,
  status TEXT, reason TEXT, summary TEXT
);
`;

export function openDb(file = DEFAULT_DB) {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.exec(SCHEMA);
  return db;
}

export function seedCatalog(db, phones, shops) {
  const p = db.prepare(
    `INSERT INTO phones (slug, brand, model, network, ram, storage, availability) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET brand=excluded.brand, model=excluded.model, network=excluded.network,
       ram=excluded.ram, storage=excluded.storage, availability=excluded.availability`,
  );
  for (const x of phones) p.run(x.slug, x.brand, x.model, x.network ?? null, x.ram ?? null, x.storage ?? null, x.availability ?? null);
  const s = db.prepare(
    `INSERT INTO shops (slug, name, base_url, lang) VALUES (?, ?, ?, ?)
     ON CONFLICT(slug) DO UPDATE SET name=excluded.name, base_url=excluded.base_url, lang=excluded.lang`,
  );
  for (const x of shops) s.run(x.slug, x.name, x.baseUrl, x.lang ?? null);
}
