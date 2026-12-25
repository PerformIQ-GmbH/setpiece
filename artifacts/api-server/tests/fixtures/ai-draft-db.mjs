import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const dbRequire = createRequire(new URL('../../../../lib/db/package.json', import.meta.url));
const apiRequire = createRequire(new URL('../../package.json', import.meta.url));
const schemaFile = fileURLToPath(new URL('../../../../lib/db/src/schema/index.ts', import.meta.url));
const apiZodFile = fileURLToPath(new URL('../../../../lib/api-zod/src/index.ts', import.meta.url));

export async function loadDbRouter(entryUrl, db) {
  const compiled = await build({
    entryPoints: [fileURLToPath(entryUrl)],
    bundle: true,
    packages: 'external',
    platform: 'node',
    format: 'cjs',
    write: false,
    plugins: [{
      name: 'isolated-ai-test-db',
      setup(builder) {
        builder.onResolve({ filter: /^@workspace\/db$/ }, () => ({ path: 'db', namespace: 'test-db' }));
        builder.onResolve({ filter: /^@workspace\/db\/schema$/ }, () => ({ path: schemaFile }));
        builder.onResolve({ filter: /^@workspace\/api-zod$/ }, () => ({ path: apiZodFile }));
        builder.onLoad({ filter: /.*/, namespace: 'test-db' }, () => ({
          contents: 'export * from "@workspace/db/schema"; export { default as db } from "isolated:test-drizzle";',
          loader: 'js',
        }));
        builder.onResolve({ filter: /^isolated:test-drizzle$/ }, () => ({ path: 'isolated:test-drizzle', external: true }));
      },
    }],
  });
  const loaded = { exports: {} };
  const require = name => name === 'isolated:test-drizzle' ? db
    : ['drizzle-zod', 'pg'].includes(name) ? dbRequire(name) : apiRequire(name);
  new Function('require', 'module', 'exports', compiled.outputFiles[0].text)(require, loaded, loaded.exports);
  return loaded.exports;
}

export async function openIsolatedAiTestDb(connectionString, createTables) {
  const url = new URL(connectionString);
  assert.ok(['postgres:', 'postgresql:'].includes(url.protocol));
  assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && url.port && !url.search && !url.hash);
  assert.equal(url.pathname, '/setpiece_ai_test', 'Only a dedicated local test database is supported');
  const { Pool } = dbRequire('pg');
  const { drizzle } = dbRequire('drizzle-orm/node-postgres');
  const schemaName = 'fixture_' + randomUUID().replaceAll('-', '');
  const control = new Pool({ connectionString });
  const pool = new Pool({ connectionString, options: `-c search_path=${schemaName}` });
  let createdSchema = false;
  async function close() {
    await pool.end();
    try {
      if (createdSchema) await control.query(`DROP SCHEMA "${schemaName}" CASCADE`);
    } finally {
      await control.end();
    }
  }
  try {
    assert.equal((await control.query('SELECT current_database() AS name')).rows[0].name, 'setpiece_ai_test');
    // Serialise extension installation if the AI and MCP suites start together.
    const client = await control.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(62932026)');
      await client.query('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public');
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
    await control.query(`CREATE SCHEMA "${schemaName}"`);
    createdSchema = true;
    await pool.query(createTables ?? `
      CREATE TABLE users (id varchar PRIMARY KEY, email varchar UNIQUE, first_name varchar, last_name varchar,
        profile_image_url varchar, password_hash varchar, email_verified boolean DEFAULT false, auth_provider varchar,
        signup_utm_source varchar, signup_utm_medium varchar, signup_utm_campaign varchar, signup_referrer_host varchar,
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE sessions (sid varchar PRIMARY KEY, sess jsonb NOT NULL, expire timestamp NOT NULL);
      CREATE TABLE teams (id varchar PRIMARY KEY, name varchar NOT NULL, club_name varchar, coach_name varchar,
        logo_url text, team_colors jsonb, owner_id varchar REFERENCES users(id), tier varchar NOT NULL,
        stripe_customer_id text, stripe_subscription_id text, stripe_subscription_status varchar,
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE memberships (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), user_id varchar REFERENCES users(id),
        team_id varchar REFERENCES teams(id), role varchar NOT NULL, created_at timestamptz DEFAULT now(),
        updated_at timestamptz DEFAULT now(), UNIQUE(user_id, team_id));
      CREATE TABLE set_piece_templates (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), slug varchar UNIQUE, title varchar NOT NULL,
        category varchar NOT NULL, description text, board_data jsonb, preview_image_url text, default_roles jsonb,
        coaching_note text, media jsonb, profile jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE set_pieces (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), team_id varchar REFERENCES teams(id),
        title varchar NOT NULL, category varchar NOT NULL, status varchar DEFAULT 'draft', description text,
        board_data jsonb, preview_image_url text, version_number integer NOT NULL DEFAULT 1, last_saved_board_snapshot jsonb,
        coaching_notes text, media jsonb, created_by varchar REFERENCES users(id), updated_by varchar REFERENCES users(id),
        created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE set_piece_roles (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), set_piece_id varchar REFERENCES set_pieces(id) ON DELETE CASCADE,
        name varchar NOT NULL, description text, start_position jsonb, movement_path jsonb, coaching_point text,
        sort_order integer DEFAULT 0, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE audit_events (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), team_id varchar REFERENCES teams(id),
        user_id varchar REFERENCES users(id), event_type varchar NOT NULL, entity_type varchar, entity_id varchar,
        metadata jsonb, created_at timestamptz DEFAULT now(), updated_at timestamptz DEFAULT now());
      CREATE TABLE complimentary_access (
        team_id varchar PRIMARY KEY REFERENCES teams(id), tier varchar NOT NULL, expires_at timestamptz
      );
    `);
    return { pool, orm: drizzle(pool), close };
  } catch (error) {
    await close();
    throw error;
  }
}
