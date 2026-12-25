import { once } from 'node:events';
import { createRequire } from 'node:module';
import { loadDbRouter, openIsolatedAiTestDb } from './ai-draft-db.mjs';

const dbRequire = createRequire(new URL('../../../../lib/db/package.json', import.meta.url));

/** Startet die ganze App auf einem eigenen Schema der Testdatenbank, mit allen Tabellen aus dem Drizzle-Schema. */
export async function startApp(t, connectionString) {
  process.env.LOG_LEVEL = 'silent';
  const { generateDrizzleJson, generateMigration } = dbRequire('drizzle-kit/api');
  const schema = await loadDbRouter(new URL('../../../../lib/db/src/schema/index.ts', import.meta.url));
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  const { pool, orm, close } = await openIsolatedAiTestDb(connectionString, statements.join(';\n').replaceAll('"public".', ''));
  t.after(close);
  const { default: app } = await loadDbRouter(new URL('../../src/app.ts', import.meta.url), orm);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');

  const counter = { queries: 0 };
  const query = pool.query;
  pool.query = (...args) => { counter.queries++; return query.apply(pool, args); };

  /** Anfrage als angemeldete Person `user`, ohne `user` als Besucher. */
  async function request(user, method, pathname, body) {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api${pathname}`, {
      method, body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
      headers: { 'Content-Type': 'application/json', ...(user ? { cookie: `sid=test-${user}` } : {}) },
    });
    const text = await response.text();
    return { status: response.status, body: text && response.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  }
  /** Zeilen einfügen: Objekte landen als JSON, Listen als PostgreSQL-Array. */
  async function insert(table, ...rows) {
    for (const row of rows) {
      const values = Object.values(row).map(value => value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) ? JSON.stringify(value) : value);
      await pool.query(`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${values.map((_, i) => `$${i + 1}`).join(', ')})`, values);
    }
  }
  async function addUser(id, values = {}) {
    await insert('users', { id, email: `${id}@example.invalid`, email_verified: true, ...values });
    await insert('sessions', { sid: `test-${id}`, sess: { user: { id } }, expire: new Date(Date.now() + 600_000) });
  }
  async function addTeam(id, owner, tier = 'free') {
    await insert('teams', { id, name: `FC ${id}`, owner_id: owner, tier });
    await insert('memberships', { user_id: owner, team_id: id, role: 'head_coach' });
  }
  return { pool, request, insert, addUser, addTeam, counter };
}
