import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import express from 'express';

const require = createRequire(import.meta.url);
const serverDirectory = fileURLToPath(new URL('..', import.meta.url));
const temporary = await mkdtemp(path.join(os.tmpdir(), '.setpiece-runtime-'));
const publicDirectory = path.join(temporary, 'setpiece/dist/public');
await mkdir(path.join(publicDirectory, 'assets'), { recursive: true });
await writeFile(path.join(publicDirectory, 'index.html'), '<!doctype html><title>Synthetic SETPIECE</title>');
await writeFile(path.join(publicDirectory, 'assets/app.js'), 'console.log("synthetic");'.repeat(200));
await writeFile(path.join(publicDirectory, 'sw.js'), '// synthetic');

const state = { authCalls: 0, listenCalls: [], logs: [] };
const apiRouter = express.Router();
apiRouter.get('/private', (_req, res) => res.json({ private: true }));
apiRouter.get('/large', (_req, res) => res.json({ text: 'x'.repeat(20_000) }));
apiRouter.post(['/p/:shareToken/quiz', '/teams/:teamId/set-pieces'], (req, res) => res.json({ received: req.body.text.length }));
globalThis.__setpieceRuntimeTest = {
  state, apiRouter,
  authMiddleware(_req, _res, next) { state.authCalls++; next(); },
  logger: { info(...args) { state.logs.push(args); }, error() {} },
};

async function compile(entry, mocks = {}) {
  const result = await build({
    entryPoints: [path.join(serverDirectory, 'src', entry)],
    bundle: true, platform: 'node', format: 'cjs', packages: 'external', write: false,
    define: { 'import.meta.dirname': JSON.stringify(path.join(temporary, 'api-server/dist')) },
    plugins: [{ name: 'runtime-without-external-services', setup(builder) {
      builder.onResolve({ filter: /.*/ }, args => {
        if (Object.hasOwn(mocks, args.path)) return { path: args.path, namespace: 'synthetic' };
      });
      builder.onLoad({ filter: /.*/, namespace: 'synthetic' }, ({ path }) => ({
        contents: mocks[path], loader: 'js',
      }));
    } }],
  });
  return () => {
    const compiledModule = { exports: {} };
    new Function('require', 'module', 'exports', result.outputFiles[0].text)(require, compiledModule, compiledModule.exports);
    return compiledModule.exports;
  };
}

const loadApp = await compile('app.ts', {
  './lib/logger': 'exports.logger = globalThis.__setpieceRuntimeTest.logger;',
  './lib/webhookHandlers': 'exports.WebhookHandlers = {};',
  './middlewares/authMiddleware': 'exports.authMiddleware = globalThis.__setpieceRuntimeTest.authMiddleware;',
  './routes': 'module.exports = globalThis.__setpieceRuntimeTest.apiRouter;',
  './routes/mcp': 'exports.makeMcpRouter = () => (_req, _res, next) => next();',
  '@workspace/api-zod': 'exports.HealthCheckResponse = { parse: value => value };',
  'pino-http': `module.exports = ({ serializers }) => (req, _res, next) => {
    globalThis.__setpieceRuntimeTest.state.logs.push(serializers.req(req));
    next();
  };`,
});
const previousEnvironment = process.env.NODE_ENV;
process.env.NODE_ENV = 'production';
const { default: app } = loadApp();
if (previousEnvironment === undefined) delete process.env.NODE_ENV;
else process.env.NODE_ENV = previousEnvironment;
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const url = `http://127.0.0.1:${server.address().port}`;
after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  await rm(temporary, { recursive: true, force: true });
  delete globalThis.__setpieceRuntimeTest;
});

test('production serves landing and client deep links without session/database work', async () => {
  const before = state.authCalls;
  for (const pathname of ['/', '/login', '/demo', '/p/synthetic-token']) {
    const response = await fetch(url + pathname, { headers: { cookie: 'sid=synthetic' } });
    assert.equal(response.status, 200, pathname);
    assert.match(await response.text(), /Synthetic SETPIECE/, pathname);
    assert.equal(response.headers.get('cache-control'), 'no-cache');
  }
  assert.equal(state.authCalls, before);
});

test('production serves JS and rejects missing assets instead of returning HTML', async () => {
  const asset = await fetch(url + '/assets/app.js');
  assert.equal(asset.status, 200);
  assert.match(asset.headers.get('content-type'), /javascript/);
  assert.match(await asset.text(), /synthetic/);
  const missing = await fetch(url + '/assets/missing.js');
  assert.equal(missing.status, 404);
  assert.doesNotMatch(await missing.text(), /Synthetic SETPIECE/);
});

test('hashed files stay cached, everything else is checked again', async () => {
  const cacheOf = async pathname => (await fetch(url + pathname)).headers.get('cache-control');
  assert.equal(await cacheOf('/assets/app.js'), 'public, max-age=31536000, immutable');
  assert.equal(await cacheOf('/sw.js'), 'public, max-age=0');
  assert.doesNotMatch(await cacheOf('/assets/missing.js') ?? '', /immutable/);
});

test('scripts and large API answers are sent compressed, still uncached for the API', async () => {
  const headers = { 'accept-encoding': 'gzip' };
  assert.equal((await fetch(url + '/assets/app.js', { headers })).headers.get('content-encoding'), 'gzip');
  const large = await fetch(url + '/api/large', { headers });
  assert.equal(large.headers.get('content-encoding'), 'gzip');
  assert.equal(large.headers.get('cache-control'), 'no-store');
  assert.equal((await large.json()).text.length, 20_000);
});

test('API health is public and uncached even with an expired session cookie', async () => {
  const before = state.authCalls;
  const response = await fetch(url + '/api/healthz', { headers: { cookie: 'sid=expired-synthetic' } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: 'ok' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(state.authCalls, before);
});

test('API routes retain auth and unknown API routes return JSON 404', async () => {
  const before = state.authCalls;
  const privateResponse = await fetch(url + '/api/private');
  assert.equal(privateResponse.status, 200);
  assert.deepEqual(await privateResponse.json(), { private: true });
  assert.equal(state.authCalls, before + 1);
  const missing = await fetch(url + '/api/missing');
  assert.equal(missing.status, 404);
  assert.deepEqual(await missing.json(), { error: 'Not found' });
  assert.equal(missing.headers.get('cache-control'), 'no-store');
});

test('player links accept only small bodies; coaches can still save a large board', async () => {
  const send = async (pathname, length) => {
    const response = await fetch(url + pathname, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: 'x'.repeat(length) }),
    });
    return [response.status, response.ok ? (await response.json()).received : null];
  };
  assert.deepEqual(await send('/api/p/synthetic-token/quiz', 2_000), [200, 2_000]);
  assert.deepEqual(await send('/api/p/synthetic-token/quiz', 40_000), [413, null]);
  assert.deepEqual(await send('/api/teams/synthetic/set-pieces', 400_000), [200, 400_000]);
});

test('production fails explicitly when the frontend build is absent', async () => {
  const { mountFrontend } = (await compile('lib/frontend.ts'))();
  assert.throws(() => mountFrontend(express(), path.join(temporary, 'missing')), /Frontend build missing/);
});

test('malformed AI request bodies are rejected without returning player or sketch content', async () => {
  const response = await fetch(url + '/api/teams/synthetic/ai-drafts/analyze', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"synthetic-private-sketch"',
  });
  assert.equal(response.status, 400);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), { code: 'input_invalid', error: 'Invalid AI draft payload' });
});

test('startup opens the public port without migrations, seeding or Stripe calls', async () => {
  const loadStartup = await compile('index.ts', {
    './app': 'module.exports = { listen(...args) { globalThis.__setpieceRuntimeTest.state.listenCalls.push(args.slice(0, 2)); args[2](); } };',
    './lib/logger': 'exports.logger = globalThis.__setpieceRuntimeTest.logger;',
    '@workspace/db': 'throw new Error("Startup must not access the database");',
    'stripe-replit-sync': 'throw new Error("Startup must not run Stripe migrations");',
    './lib/stripeClient': 'throw new Error("Startup must not configure Stripe");',
  });
  const previousPort = process.env.PORT;
  try {
    process.env.PORT = '5000';
    loadStartup();
    assert.deepEqual(state.listenCalls.at(-1), [5000, '0.0.0.0']);
    for (const invalid of ['', '0', '-1', '1.5', '65536', 'Infinity', 'invalid']) {
      process.env.PORT = invalid;
      assert.throws(loadStartup, /PORT/);
    }
    assert.equal(state.listenCalls.length, 1);
  } finally {
    if (previousPort === undefined) delete process.env.PORT;
    else process.env.PORT = previousPort;
  }
});

test('request logs redact invitation and player tokens as well as query parameters', async () => {
  for (const [pathname, logged] of [
    ['/p/synthetic-token/quiz', '/p/[redacted]/quiz'],
    ['/api/join/synthetic-token', '/api/join/[redacted]'],
    ['/api/auth/verify-email?token=synthetic-token', '/api/auth/verify-email'],
  ]) {
    await (await fetch(url + pathname)).text();
    assert.equal(state.logs.at(-1).url, logged);
  }
});

test('direct Stripe credentials require an explicit signing secret for webhook sync', async () => {
  const loadStripe = await compile('lib/stripeClient.ts', {
    stripe: 'module.exports = class Stripe { constructor(key) { this.key = key; } };',
    'stripe-replit-sync': 'exports.StripeSync = class StripeSync { constructor(config) { this.config = config; } };',
  });
  const previous = process.env;
  process.env = {
    ...previous,
    STRIPE_SECRET_KEY: 'sk_test_synthetic',
    STRIPE_PUBLISHABLE_KEY: 'pk_test_synthetic',
    STRIPE_WEBHOOK_SECRET: '',
  };
  try {
    const { getStripeSync, getUncachableStripeClient } = loadStripe();
    assert.equal((await getUncachableStripeClient()).key, 'sk_test_synthetic');
    await assert.rejects(getStripeSync(), /STRIPE_WEBHOOK_SECRET/);
    process.env.STRIPE_WEBHOOK_SECRET = 'whsec_synthetic';
    assert.equal((await getStripeSync()).config.stripeWebhookSecret, 'whsec_synthetic');
  } finally {
    process.env = previous;
  }
});

test('migration freeze serves health and puts all app and integration traffic on hold', async () => {
  const previous = process.env.SETPIECE_MIGRATION_FREEZE;
  process.env.SETPIECE_MIGRATION_FREEZE = 'true';
  let frozen;
  try {
    const { default: frozenApp } = loadApp();
    frozen = frozenApp.listen(0, '127.0.0.1');
    await new Promise(resolve => frozen.once('listening', resolve));
    const origin = `http://127.0.0.1:${frozen.address().port}`;
    assert.equal((await fetch(origin + '/api/healthz')).status, 200);
    const before = state.authCalls;
    for (const [method, path] of [
      ['GET', '/'],
      ['POST', '/api/billing/webhook'],
      ['GET', '/api/auth/verify-email'],
      ['GET', '/api/p/synthetic'],
      ['POST', '/mcp'],
      ['POST', '/token'],
    ]) {
      const response = await fetch(origin + path, { method });
      assert.equal(response.status, 503, path);
      assert.equal(response.headers.get('retry-after'), '300');
      assert.equal(response.headers.get('cache-control'), 'no-store');
    }
    assert.equal(state.authCalls, before);
  } finally {
    if (previous === undefined) delete process.env.SETPIECE_MIGRATION_FREEZE;
    else process.env.SETPIECE_MIGRATION_FREEZE = previous;
    if (frozen) await new Promise(resolve => frozen.close(resolve));
  }
});
