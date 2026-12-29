import assert from 'node:assert/strict';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import cookieParser from 'cookie-parser';
import express from 'express';
import { claudeClientId, readMcpConfig } from '../src/lib/mcpConfig.ts';
import { loadDbRouter, openIsolatedAiTestDb } from './fixtures/ai-draft-db.mjs';

const origin = 'https://setpiece.example.test';
const resource = `${origin}/mcp`;
const callback = 'https://coach.example.test/callback';
const clientId = 'pilot-client';
const config = {
  SETPIECE_AI_DRAFTS_ENABLED: 'true', SETPIECE_MCP_ENABLED: 'true', SETPIECE_MCP_ORIGIN: origin,
  SETPIECE_MCP_CLIENTS: JSON.stringify([{ id: clientId, name: 'Fiktiver Client', redirectUris: [callback] }]),
};

test('MCP configuration requires explicit enablement, HTTPS and pre-registered clients', () => {
  assert.equal(readMcpConfig({}), null);
  for (const override of [
    { SETPIECE_AI_DRAFTS_ENABLED: 'false' }, { SETPIECE_MCP_ORIGIN: 'http://setpiece.example.test' },
    { SETPIECE_MCP_ORIGIN: `${origin}/other` }, { SETPIECE_MCP_CLIENTS: '[]' },
    { SETPIECE_MCP_CLIENTS: config.SETPIECE_MCP_CLIENTS.replace('https://coach', 'http://coach') },
    { SETPIECE_MCP_CLIENTS: config.SETPIECE_MCP_CLIENTS.replace('/callback', '/callback#fragment') },
  ]) assert.equal(readMcpConfig({ ...config, ...override }), null);
  const result = readMcpConfig(config);
  assert.equal(result.resource.href, resource);
  assert.deepEqual([...result.allowedOrigins], [origin, 'https://coach.example.test']);
  assert.equal(result.clients.get(clientId).token_endpoint_auth_method, 'none');
  assert.equal(claudeClientId(result), null);
  const claude = { id: 'claude', name: 'Claude', redirectUris: ['https://claude.ai/api/mcp/auth_callback'] };
  const withClaude = client => claudeClientId(readMcpConfig({ ...config, SETPIECE_MCP_CLIENTS: JSON.stringify([client]) }));
  assert.equal(withClaude(claude), 'claude');
  assert.equal(withClaude({ ...claude, secret: 's'.repeat(32) }), null, 'a client with a secret is never offered to coaches');
});

const connectionString = process.env.SETPIECE_AI_TEST_DATABASE_URL;
test('Remote MCP connects through PKCE and enforces team, scope, replays and revocation', { skip: !connectionString }, async t => {
  const fixture = await openIsolatedAiTestDb(connectionString);
  t.after(fixture.close);
  const { pool, orm } = fixture;
  for (const migration of ['20261202_ai_drafts.sql', '20261202_mcp_connections.sql']) {
    await pool.query(await readFile(new URL(`../../../lib/db/migrations/${migration}`, import.meta.url), 'utf8'));
  }
  const users = ['head', 'assistant', 'player', 'outsider'];
  await pool.query('INSERT INTO users (id) SELECT unnest($1::varchar[])', [users]);
  await pool.query(`INSERT INTO teams (id,name,owner_id,tier) VALUES
    ('lake','FC See & Berg','head','team'),('ridge','FC Grat','outsider','team'),('free','FC Tal','head','free')`);
  await pool.query(`INSERT INTO memberships (user_id,team_id,role) VALUES ('head','lake','head_coach'),
    ('assistant','lake','assistant_coach'),('player','lake','player'),('outsider','ridge','head_coach'),('head','free','head_coach')`);
  for (const id of users) {
    await pool.query('INSERT INTO sessions (sid,sess,expire) VALUES ($1,$2,$3)',
      [`test-${id}`, { user: { id } }, new Date(Date.now() + 600_000)]);
  }
  await pool.query(`INSERT INTO set_piece_templates (id,slug,title,category,description) VALUES
    ('demo','demo-corner','Kurze Ecke','defensive_corner_left','Absicherung'),('unlisted',NULL,'Sonderentwurf','defensive_corner_left',NULL)`);

  const restore = new Map();
  for (const [key, value] of Object.entries({ ...config, SETPIECE_AI_DRAFTS_OPENAI_API_KEY: undefined,
    SETPIECE_AI_DRAFTS_TEAM_IDS: undefined, SETPIECE_PILOT_ENABLED: 'false', SETPIECE_GOOGLE_EDGE: undefined })) {
    restore.set(key, process.env[key]);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  t.after(() => {
    for (const [key, value] of restore) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  const { makeMcpRouter, mcpSettingsRouter, authMiddleware } = await loadDbRouter(
    new URL('./fixtures/mcp-entry.ts', import.meta.url), orm,
  );
  const app = express();
  app.use(cookieParser());
  app.use(makeMcpRouter());
  app.use('/api', express.json(), authMiddleware, mcpSettingsRouter);
  const server = app.listen(0, '127.0.0.1');
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, 'listening');
  const root = `http://127.0.0.1:${server.address().port}`;
  function request(path, options = {}) {
    const { user, token, form, json, headers = {}, ...init } = options;
    const body = form ? new URLSearchParams(form) : json ? JSON.stringify(json) : undefined;
    return fetch(`${root}${path}`, { redirect: 'manual', ...init, body, headers: {
      ...(user ? { Cookie: `sid=test-${user}` } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(json ? { 'Content-Type': 'application/json' } : {}), ...headers,
    } });
  }
  const authorize = (params, user) => request(`/authorize?${params}`, { user });
  const originHeader = { Origin: origin };
  const toggle = (team, user, enabled, headers = originHeader) => request(`/api/teams/${team}/mcp`, {
    user, method: 'PUT', headers, json: { enabled },
  });
  const sendToken = form => request('/token', { method: 'POST', form: { client_id: clientId, ...form } });
  const rpc = (token, method, params, headers = {}) => request('/mcp', { token, method: 'POST',
    headers: { Accept: 'application/json, text/event-stream', ...headers }, json: { jsonrpc: '2.0', id: 1, method, params } });

  const discovery = await rpc(undefined, 'tools/list', {});
  assert.equal(discovery.status, 401);
  assert.match(discovery.headers.get('www-authenticate'), /resource_metadata="https:\/\/setpiece\.example\.test\/\.well-known\/oauth-protected-resource\/mcp"/);
  const metadata = await (await request('/.well-known/oauth-protected-resource/mcp')).json();
  assert.equal(metadata.resource, resource);
  const issuer = await (await request('/.well-known/oauth-authorization-server')).json();
  assert.deepEqual(issuer.code_challenge_methods_supported, ['S256']);
  assert.equal(issuer.registration_endpoint, undefined);

  assert.equal((await toggle('lake', 'assistant', true)).status, 403);
  assert.equal((await toggle('lake', 'head', true, { Origin: callback })).status, 403);
  assert.equal((await toggle('lake', 'outsider', true)).status, 403);
  assert.equal((await toggle('free', 'head', true)).status, 403);
  assert.equal((await toggle('lake', 'head', true)).status, 200);

  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  function params(overrides = {}) {
    return new URLSearchParams({ client_id: clientId, redirect_uri: callback, response_type: 'code',
      code_challenge: challenge, code_challenge_method: 'S256', state: 'test-state', resource, ...overrides });
  }
  const unauthenticated = await authorize(params());
  assert.equal(unauthenticated.status, 303);
  assert.match(unauthenticated.headers.get('location'), /^\/login\?returnTo=/);
  assert.equal((await authorize(params({ redirect_uri: `${callback}/wrong` }), 'head')).status, 400);
  const wrongResource = await authorize(params({ resource: `${origin}/other` }), 'head');
  assert.equal(new URL(wrongResource.headers.get('location')).searchParams.get('error'), 'invalid_target');

  if (process.env.SETPIECE_MCP_TEST_BROWSER_CHANNEL) {
    await t.test('the browser can submit consent and follow the external OAuth callback', async () => {
      const require = createRequire(new URL('../../setpiece/package.json', import.meta.url));
      const { chromium } = require('@playwright/test');
      const browser = await chromium.launch({ channel: process.env.SETPIECE_MCP_TEST_BROWSER_CHANNEL, headless: true });
      try {
        const context = await browser.newContext();
        await context.addCookies([{ name: 'sid', value: 'test-head', url: origin, secure: true, sameSite: 'Lax' }]);
        const page = await context.newPage();
        await page.route(`${origin}/**`, async route => {
          const path = new URL(route.request().url());
          const response = await route.fetch({ url: `${root}${path.pathname}${path.search}`, maxRedirects: 0 });
          await route.fulfill({ response });
        });
        await page.goto(`${origin}/authorize?${params()}`);
        await page.getByLabel('Team').selectOption('lake');
        const [redirect] = await Promise.all([
          page.waitForRequest(request => request.url().startsWith(`${callback}?`)),
          page.getByRole('button', { name: 'Zugriff erlauben' }).click({ noWaitAfter: true }),
        ]);
        const result = new URL(redirect.url());
        assert.ok(result.searchParams.get('code'));
        assert.equal(result.searchParams.get('state'), 'test-state');
      } finally {
        await browser.close();
      }
    });
  }

  async function consent(user, scope, teamId = 'lake') {
    const response = await authorize(params(scope ? { scope } : {}), user);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const html = await response.text();
    if (user === 'player') assert.doesNotMatch(html, /<option value="lake"/);
    else assert.match(html, /FC See &amp; Berg/);
    const value = /name="consent" value="([^"\s]+)"/.exec(html)?.[1];
    assert.ok(value);
    const finish = (asUser, headers = originHeader) => request('/mcp/consent', {
      user: asUser, method: 'POST', headers, form: { consent: value, action: 'allow', teamId },
    });
    assert.equal((await finish('outsider')).status, 400, 'Consent is bound to the original browser session');
    assert.equal((await finish(user, { Origin: 'https://unknown.example.test' })).status, 403);
    const approved = await finish(user);
    assert.equal(approved.status, 303);
    const result = new URL(approved.headers.get('location'));
    assert.equal(result.origin + result.pathname, callback);
    assert.equal(result.searchParams.get('state'), 'test-state');
    return result.searchParams;
  }
  assert.equal((await consent('player')).get('error'), 'access_denied');
  const code = (await consent('head')).get('code');
  assert.ok(code);
  const authorizationCode = { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: callback, resource };
  assert.equal((await sendToken({ ...authorizationCode, code_verifier: 'z'.repeat(43) })).status, 400);
  assert.equal((await sendToken({ ...authorizationCode, resource: `${resource}/other` })).status, 400);
  const exchanges = await Promise.all([sendToken(authorizationCode), sendToken(authorizationCode)]);
  assert.deepEqual(exchanges.map(response => response.status).sort(), [200, 400]);
  const grant = await exchanges.find(response => response.ok).json();
  const access = grant.access_token;
  assert.equal((await rpc(access, 'tools/list', {}, { Origin: 'https://unknown.example.test' })).status, 403);
  const initialized = await (await rpc(access, 'initialize', { protocolVersion: '2025-11-25',
    capabilities: {}, clientInfo: { name: 'synthetic', version: '1.0' } })).json();
  assert.equal(initialized.result.serverInfo.name, 'SETPIECE Team');
  const tools = await (await rpc(access, 'tools/list', {})).json();
  assert.deepEqual(tools.result.tools.map(tool => tool.name).sort(), ['create_set_piece_draft', 'list_templates']);
  const templateResponse = await (await rpc(access, 'tools/call', { name: 'list_templates', arguments: { query: 'Kurze' } })).json();
  assert.deepEqual(templateResponse.result.structuredContent.templates.map(template => template.slug), ['demo-corner']);

  const draft = { title: 'Kurze Ecke', description: 'Rückraum sichern', category: 'defensive_corner_left',
    roles: [{ id: 'near', name: 'Kurzer Pfosten', task: 'Deckt den Pfosten', position: { x: 0.1, y: 0.15 } }],
    opponents: [], ball: { x: 0, y: 0 }, steps: [{ label: 'Ausgangslage', arrows: [] }], uncertainties: [], suggestions: [] };
  const create = (token, input) => rpc(token, 'tools/call', { name: 'create_set_piece_draft', arguments: { input } });
  const input = { source: 'structured', requestId: randomUUID(), draft };
  const first = (await (await create(access, input)).json()).result.structuredContent;
  assert.match(first.editorUrl, new RegExp(`^${origin}/`));
  const repeat = (await (await create(access, input)).json()).result.structuredContent;
  assert.deepEqual(repeat, first);
  assert.deepEqual((await pool.query('SELECT id, team_id, status FROM set_pieces')).rows, [{ id: first.id, team_id: 'lake', status: 'draft' }]);
  const injection = (await (await create(access, { ...input, teamId: 'ridge' })).json()).result;
  assert.equal(injection.isError, true);
  const textInput = { source: 'text', requestId: randomUUID(), category: draft.category, direction: 'up', text: JSON.stringify(draft) };
  const textFirst = (await (await create(access, textInput)).json()).result;
  assert.match(textFirst.structuredContent.editorUrl, /editor|set-pieces/);
  const textRepeat = (await (await create(access, textInput)).json()).result;
  assert.deepEqual(textFirst, textRepeat);

  const readOnlyCode = (await consent('assistant', 'templates:read')).get('code');
  const readOnly = await (await sendToken({ ...authorizationCode, code: readOnlyCode })).json();
  assert.equal((await (await create(readOnly.access_token, input)).json()).result.isError, true);
  await pool.query("UPDATE memberships SET role='player' WHERE user_id='assistant'");
  assert.equal((await rpc(readOnly.access_token, 'tools/list', {})).status, 401);
  await pool.query("UPDATE teams SET tier='free' WHERE id='lake'");
  assert.equal((await rpc(access, 'tools/list', {})).status, 401);
  await pool.query("UPDATE teams SET tier='team' WHERE id='lake'");
  const refreshRequest = { grant_type: 'refresh_token', refresh_token: grant.refresh_token, resource };
  const refresh = await (await sendToken(refreshRequest)).json();
  assert.equal((await sendToken(refreshRequest)).status, 400);
  assert.equal((await rpc(access, 'tools/list', {})).status, 401);
  assert.equal((await rpc(refresh.access_token, 'tools/list', {})).status, 200);
  assert.equal((await toggle('lake', 'head', false)).status, 200);
  assert.equal((await toggle('lake', 'head', true)).status, 200);
  assert.equal((await rpc(refresh.access_token, 'tools/list', {})).status, 401);
  assert.equal((await sendToken({ ...refreshRequest, refresh_token: refresh.refresh_token })).status, 400);

  process.env.SETPIECE_GOOGLE_EDGE = 'true';
  const attempt = ip => request('/token', { method: 'POST', form: { client_id: clientId }, headers: { 'X-Setpiece-Client-Ip': ip } });
  for (let i = 0; i < 50; i++) assert.equal((await attempt('192.0.2.1')).status, 400);
  assert.equal((await attempt('192.0.2.1')).status, 429);
  assert.equal((await attempt('192.0.2.2')).status, 400, 'one busy address never blocks the others behind the load balancer');
});
