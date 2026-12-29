import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import express from 'express';
import sharp from 'sharp';
import { aiDraftAnalyzeSchema, aiDraftSchema } from '../src/lib/aiDraftModel.ts';
import { imageToPitch, pitchLandmarks } from '../src/lib/aiDraftGeometry.ts';
import { playerContent, publishContent } from '../src/lib/variantContent.ts';
import { loadDbRouter, openIsolatedAiTestDb } from './fixtures/ai-draft-db.mjs';

const category = 'defensive_corner_left';
const otherCategory = 'offensive_corner_right';
const teamId = 'donau';
const fakeCoach = 'coach-donau';
const fakeAssistant = 'assistant-donau';
const fakePlayer = 'player-donau';
const otherCoach = 'coach-jura';
const sketch = () => ({
  title: 'Kurze Ecke · Donau',
  category,
  description: 'Bei einer kurzen Ecke den Rückraum abdecken.',
  roles: [
    { id: 'near', name: 'Kurzer Pfosten', position: { x: 0.1, y: 0.2 }, task: 'Sichert den ersten Pfosten.' },
    { id: 'edge', name: 'Rückraum', position: { x: 0.5, y: 0.6 }, task: 'Schliesst den Rückpass.' },
  ],
  ball: { x: 0, y: 0 },
  opponents: [{ id: 'opp', position: { x: 0.3, y: 0.2 } }],
  steps: [
    {
      label: 'Ausgangslage',
      arrows: [
        { id: 'a-run', kind: 'run', roleId: 'near', from: { x: 0.1, y: 0.2 }, to: { x: 0.2, y: 0.3 } },
        { id: 'a-pass', kind: 'pass', from: { x: 0, y: 0 }, to: { x: 0.3, y: 0.2 } },
      ],
    },
    { label: 'Kurzer Pass', arrows: [], positions: { near: { x: 0.2, y: 0.3 }, ball: { x: 0.3, y: 0.2 } } },
  ],
  uncertainties: [{ id: 'u', message: 'Gebogener Pfeil unklar.', stepIndex: 0, arrowId: 'a-pass' }],
  suggestions: [
    { id: 'cover', title: 'Rückraum schützen', detail: 'Eine Rolle auf den Abpraller vorbereiten.' },
    { id: 'third', title: 'Dritte Station', detail: 'Hier bleibt die dritte Station offen.' },
  ],
});
const analyzeRequest = (overrides = {}) => ({
  requestId: randomUUID(), category, direction: 'up', text: 'Den Rückraum bei kurzen Ecken sichern.', ...overrides,
});
const saveRequest = (overrides = {}) => ({ requestId: randomUUID(), draft: sketch(), ...overrides });

test('AI board validation rejects out-of-field coordinates and dangling phase, marker and role references', () => {
  assert.equal(aiDraftSchema.safeParse(sketch()).success, true);
  const changes = [
    draft => { draft.steps[0].arrows[0].roleId = 'unassigned'; },
    draft => { draft.roles[0].position.x = 1.001; },
    draft => { draft.roles[0].id = 'ball'; },
    draft => { draft.opponents[0].id = 'near'; },
    draft => { draft.steps[1].positions.unassigned = { x: .3, y: .2 }; },
    draft => { draft.uncertainties[0].stepIndex = 1; },
    draft => { draft.steps[0].arrows[0].to = draft.steps[0].arrows[0].from; },
    draft => { draft.steps[1].arrows = [...draft.steps[0].arrows]; },
    draft => { draft.steps.push({ label: 'Dritte', arrows: [] }, { label: 'Vierte', arrows: [] }); },
    draft => { draft.publishedContent = { version: 'fake' }; },
  ];
  for (const change of changes) {
    const draft = sketch();
    change(draft);
    assert.equal(aiDraftSchema.safeParse(draft).success, false, change.toString());
  }
});

test('pitch lines in a tilted photo place points on the pitch', () => {
  // Perspective photo: the far edge is narrower than the near edge.
  const photo = ({ x, y }) => { const w = 1 + 0.4 * (1 - y); return { x: 0.5 + (x - 0.5) * 0.8 / w, y: 0.1 + 0.8 * y / w }; };
  const close = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 0.01, JSON.stringify([a, b]));
  const drawn = (full, pattern) => Object.entries(pitchLandmarks(full)).filter(([name]) => pattern.test(name)).map(([name, point]) => ({ name, ...photo(point) }));
  const toHalf = imageToPitch(drawn(false, /./), false);
  close(toHalf(photo({ x: 0.3, y: 0.7 })), { x: 0.3, y: 0.7 });
  // A sketch of one half: its closing line is the halfway line, even if it was read as the other goal line.
  const oneHalf = drawn(true, /^(top|halfway)/).map(({ name, ...point }) => ({ name: name.replace('halfway', 'bottom_corner'), ...point }));
  close(imageToPitch(oneHalf, true)(photo({ x: 0.2, y: 0.4 })), { x: 0.2, y: 0.4 });
  assert.equal(imageToPitch(drawn(false, /corner/), false), null);
  const mixedUp = drawn(false, /./).map((landmark, index, all) => ({ ...landmark, name: all[(index * 5 + 3) % all.length].name }));
  assert.equal(imageToPitch(mixedUp, false), null);
});

test('AI analysis accepts one source and corners, free kicks and throw-ins', () => {
  for (const accepted of [category, 'direct_free_kick_central', 'indirect_free_kick_wide', 'attacking_throw_in', 'defensive_throw_in']) {
    assert.equal(aiDraftAnalyzeSchema.safeParse(analyzeRequest({ category: accepted })).success, true, accepted);
  }
  for (const overrides of [
    { text: undefined },
    { image: { mimeType: 'image/jpeg', data: 'YQ==' } },
    { requestId: 'invalid' },
    { category: 'kickoff' },
    { direction: 'left' },
    { language: 'en' },
    { text: 'x'.repeat(24_001) },
    { text: undefined, image: { mimeType: 'image/jpeg', data: '!!' } },
  ]) {
    assert.equal(aiDraftAnalyzeSchema.safeParse(analyzeRequest(overrides)).success, false, JSON.stringify(overrides));
  }
});

const connectionString = process.env.SETPIECE_AI_TEST_DATABASE_URL;
const nativeFetch = globalThis.fetch;

async function seed(pool) {
  const migration = new URL('../../../lib/db/migrations/20261202_ai_drafts.sql', import.meta.url);
  await pool.query(await readFile(migration, 'utf8'));
  await pool.query(
    'INSERT INTO users (id) VALUES ($1), ($2), ($3), ($4)',
    [fakeCoach, fakeAssistant, fakePlayer, otherCoach],
  );
  await pool.query(
    "INSERT INTO teams (id, name, owner_id, tier) VALUES ($1, 'FC Donau', $2, 'team'), ('jura', 'FC Jura', $3, 'team')",
    [teamId, fakeCoach, otherCoach],
  );
  await pool.query(
    `INSERT INTO memberships (user_id, team_id, role)
     VALUES ($1, $2, 'head_coach'), ($3, $2, 'assistant_coach'), ($4, $2, 'player'), ($5, 'jura', 'head_coach')`,
    [fakeCoach, teamId, fakeAssistant, fakePlayer, otherCoach],
  );
}

test('AI team access, analysis limits and persistence with PostgreSQL', { skip: !connectionString }, async t => {
  const { pool, orm, close } = await openIsolatedAiTestDb(connectionString);
  let server;
  const previousEnv = {};
  function setEnv(name, value) {
    if (!(name in previousEnv)) previousEnv[name] = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  t.after(async () => {
    globalThis.fetch = nativeFetch;
    for (const [name, value] of Object.entries(previousEnv)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await close();
  });
  await seed(pool);

  setEnv('SETPIECE_AI_DRAFTS_ENABLED', 'true');
  setEnv('SETPIECE_AI_DRAFTS_OPENAI_API_KEY', 'synthetic-only');
  setEnv('SETPIECE_AI_DRAFTS_MODEL', 'synthetic-only');
  setEnv('SETPIECE_AI_DRAFTS_TEAM_IDS', undefined);
  setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', '8');
  setEnv('SETPIECE_PILOT_ENABLED', 'false');
  const providerCalls = [];
  let providerBehavior;
  globalThis.fetch = async (requestUrl, init) => {
    assert.equal(String(requestUrl), 'https://api.openai.com/v1/responses');
    providerCalls.push(JSON.parse(init.body));
    if (providerBehavior) return providerBehavior(init);
    return providerResult(sketch());
  };
  function providerResult(draft) {
    return Response.json({
      status: 'completed',
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(draft) }] }],
    });
  }
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use((req, res, next) => {
    const actor = req.get('x-test-actor');
    if (actor) req.user = { id: actor };
    req.isAuthenticated = () => Boolean(req.user);
    next();
  });
  const routes = await Promise.all(['aiDrafts', 'setPieces', 'roles', 'matchdays', 'sharing'].map(name =>
    loadDbRouter(new URL(`../src/routes/${name}.ts`, import.meta.url), orm)));
  for (const { default: router } of routes) app.use(router);
  server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  async function request(path, { body, actor = fakeCoach, team = teamId, signal } = {}) {
    const response = await nativeFetch(`${base}/teams/${team}/ai-drafts${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(actor ? { 'x-test-actor': actor } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    const data = await response.text();
    assert.match(response.headers.get('content-type') ?? '', /^application\/json/, data);
    return { status: response.status, body: JSON.parse(data) };
  }
  const assertOk = result => assert.ok(result.status >= 200 && result.status < 300, JSON.stringify(result));
  const count = async table => (await pool.query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;
  const possibleTables = ['set_pieces', 'set_piece_roles', 'audit_events'];
  const writeCounts = () => Promise.all(possibleTables.map(count));

  await t.test('feature off, logged-out, cross-team, player, Solo Coach and expired grant cannot write', async () => {
    const body = saveRequest();
    setEnv('SETPIECE_AI_DRAFTS_ENABLED', undefined);
    const disabled = await request('/status');
    assert.equal(disabled.body.enabled, false);
    assert.ok((await request('', { body })).status >= 400);
    setEnv('SETPIECE_AI_DRAFTS_ENABLED', 'true');
    assert.equal((await request('', { body, actor: null })).status, 401);
    assert.equal((await request('', { body, actor: fakePlayer })).status, 403);
    assert.equal((await request('', { body, team: 'jura' })).status, 403);
    setEnv('SETPIECE_AI_DRAFTS_TEAM_IDS', 'jura');
    assert.ok((await request('', { body })).status >= 400);
    setEnv('SETPIECE_AI_DRAFTS_TEAM_IDS', undefined);
    await pool.query("UPDATE teams SET tier = 'solo_coach' WHERE id = 'donau'");
    assert.equal((await request('', { body })).status, 403);
    await pool.query("INSERT INTO complimentary_access VALUES ('donau', 'team', now() - interval '1 minute')");
    assert.equal((await request('/analyze', { body: analyzeRequest() })).status, 403);
    assert.equal(providerCalls.length, 0);
    await pool.query("UPDATE complimentary_access SET expires_at = now() + interval '1 hour' WHERE team_id = 'donau'");
    const granted = await request('/status', { actor: fakeAssistant });
    assertOk(granted);
    assert.equal(granted.body.enabled, true);
    await pool.query("DELETE FROM complimentary_access WHERE team_id = 'donau'");
    await pool.query("UPDATE teams SET tier = 'team' WHERE id = 'donau'");
    assert.deepEqual(await writeCounts(), [0, 0, 0]);
  });

  await t.test('one provider call per request, monthly team quota and concurrent reservation', async () => {
    const first = analyzeRequest();
    const initial = await request('/status');
    assertOk(initial);
    assert.ok(initial.body.limit > 0);
    const concurrently = await Promise.all([
      request('/analyze', { body: first }),
      request('/analyze', { body: first }),
    ]);
    assert.equal(providerCalls.length, 1);
    assert.ok(concurrently.some(result => result.status === 200), JSON.stringify(concurrently));
    const replay = await request('/analyze', { body: first });
    assertOk(replay);
    assert.deepEqual(replay.body.draft, sketch());
    assert.equal(providerCalls.length, 1);
    const conflict = await request('/analyze', { body: { ...first, text: 'Geänderter Ablauf' } });
    assert.equal(conflict.status, 409);
    const status = await request('/status');
    assert.equal(status.body.remaining, initial.body.remaining - 1);
    assert.deepEqual((await pool.query("SELECT result FROM ai_draft_requests WHERE action = 'analyze'")).rows, [{ result: null }]);
    assert.deepEqual(await writeCounts(), [0, 0, 0]);
  });

  await t.test('a decoded photo reaches the provider as clean JPEG and invalid or failed analysis creates no draft', async () => {
    const bottomHalf = await sharp({ create: { width: 80, height: 40, channels: 3, background: '#0000ff' } }).png().toBuffer();
    const png = await sharp({ create: { width: 80, height: 80, channels: 3, background: '#ff0000' } })
      .composite([{ input: bottomHalf, left: 0, top: 40 }])
      .withExif({ IFD0: { Copyright: 'Synthetic original metadata' } }).png().toBuffer();
    assert.ok((await sharp(png).metadata()).exif?.includes('Synthetic original metadata'));
    const image = { mimeType: 'image/png', data: png.toString('base64') };
    const asPhoto = analyzeRequest({ text: undefined, image });
    const callsBefore = providerCalls.length;
    const invalid = await request('/analyze', { body: { ...asPhoto, image: { ...image, mimeType: 'image/jpeg' } } });
    assert.ok(invalid.status >= 400 && invalid.status < 500, JSON.stringify(invalid));
    assert.equal(providerCalls.length, callsBefore);
    // The provider answers in image coordinates: this sketch shows the penalty area in the middle of the picture.
    const landmarks = [['goal_line_left', 0.3, 0.2], ['goal_line_right', 0.7, 0.2], ['front_left', 0.3, 0.6], ['front_right', 0.7, 0.6]]
      .map(([name, x, y]) => ({ name: `top_penalty_area_${name}`, x, y }));
    const inImage = ({ x, y }) => ({ x: 0.3 + (x - 0.204) * 0.4 / 0.592, y: 0.2 + y * 0.4 / (16.5 / 52.5) });
    const photo = structuredClone(sketch());
    photo.roles.forEach(role => { role.position = inImage(role.position); });
    photo.steps[0].arrows.forEach(arrow => { arrow.from = inImage(arrow.from); arrow.to = inImage(arrow.to); });
    photo.steps[1].positions = Object.fromEntries(Object.entries(photo.steps[1].positions).map(([id, point]) => [id, inImage(point)]));
    photo.ball = inImage(photo.ball);
    photo.opponents[0].position = inImage(photo.opponents[0].position);
    providerBehavior = () => providerResult({ ...photo, landmarks });
    const result = await request('/analyze', { body: { ...asPhoto, requestId: randomUUID(), direction: 'down' } });
    providerBehavior = undefined;
    assertOk(result);
    for (const [index, { position }] of sketch().roles.entries()) {
      const placed = result.body.draft.roles[index].position;
      assert.ok(Math.hypot(placed.x - position.x, placed.y - position.y) < 0.001, JSON.stringify(placed));
    }
    assert.equal('landmarks' in result.body.draft, false);
    const jpegMatch = /data:image\/jpeg;base64,([a-zA-Z0-9+/=]+)/.exec(JSON.stringify(providerCalls.at(-1)));
    assert.ok(jpegMatch, 'A decoded, re-encoded JPEG is forwarded to the configured provider');
    const forwarded = Buffer.from(jpegMatch[1], 'base64');
    const metadata = await sharp(forwarded).metadata();
    assert.equal(metadata.format, 'jpeg');
    assert.equal(metadata.exif, undefined);
    const [red, , blue] = await sharp(forwarded).extract({ left: 20, top: 20, width: 1, height: 1 }).raw().toBuffer();
    assert.ok(blue > red, 'Direction down rotates the crop before provider recognition');
    assert.equal(providerCalls.at(-1).store, false);
    providerBehavior = () => providerResult(photo);
    const withoutLines = await request('/analyze', { body: { ...asPhoto, requestId: randomUUID() } });
    assert.equal(withoutLines.body.code, 'analysis_invalid', 'A photo without recognizable pitch lines is rejected');
    providerBehavior = () => new Response('unavailable', { status: 503 });
    try {
      const broken = await request('/analyze', { body: analyzeRequest() });
      assert.ok(broken.status >= 500 && broken.status < 600, JSON.stringify(broken));
    } finally {
      providerBehavior = undefined;
    }
    assert.deepEqual(await writeCounts(), [0, 0, 0]);
  });

  await t.test('the provider receives the pitch reference that matches the set piece', async () => {
    setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', '500');
    try {
      for (const [requested, meters, language] of [['indirect_free_kick_left', '52.5 m', 'German'], ['attacking_throw_in', '105 m', 'French']]) {
        providerBehavior = () => providerResult({ ...sketch(), category: requested });
        assertOk(await request('/analyze', { body: analyzeRequest({ category: requested, ...(language === 'French' ? { language: 'fr' } : {}) }) }));
        const { instructions, input } = providerCalls.at(-1);
        assert.match(input[0].content[0].text, /JSON/);
        assert.ok(instructions.includes(meters) && instructions.includes(`Respond in ${language}`), requested);
      }
      providerBehavior = undefined;
      const mismatch = await request('/analyze', { body: analyzeRequest({ category: 'attacking_throw_in' }) });
      assert.equal(mismatch.body.code, 'analysis_invalid');
    } finally {
      providerBehavior = undefined;
      await pool.query("DELETE FROM ai_draft_requests WHERE request_id IN (SELECT request_id FROM ai_draft_requests ORDER BY created_at DESC LIMIT 3)");
      setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', '8');
    }
  });

  await t.test('Gemini takes precedence over OpenAI when both keys are set', async () => {
    const openaiFetch = globalThis.fetch;
    const urls = [];
    setEnv('SETPIECE_AI_DRAFTS_GEMINI_API_KEY', 'synthetic-only');
    globalThis.fetch = async (requestUrl) => {
      urls.push(String(requestUrl));
      return Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(sketch()) }] } }] });
    };
    try {
      const result = await request('/analyze', { body: analyzeRequest() });
      assertOk(result);
      assert.deepEqual(result.body.draft, sketch());
      assert.deepEqual(urls, ['https://generativelanguage.googleapis.com/v1beta/models/synthetic-only:generateContent']);
    } finally {
      globalThis.fetch = openaiFetch;
      setEnv('SETPIECE_AI_DRAFTS_GEMINI_API_KEY', undefined);
      await pool.query("DELETE FROM ai_draft_requests WHERE request_id IN (SELECT request_id FROM ai_draft_requests ORDER BY created_at DESC LIMIT 1)");
    }
  });

  await t.test('structured JSON remains available with no recognition provider', async () => {
    setEnv('SETPIECE_AI_DRAFTS_OPENAI_API_KEY', undefined);
    const status = await request('/status');
    assert.equal(status.body.textEnabled, true);
    assert.equal(status.body.photoEnabled, false);
    const callsBefore = providerCalls.length;
    const result = await request('/analyze', { body: analyzeRequest({ text: JSON.stringify(sketch()) }) });
    assertOk(result);
    assert.deepEqual(result.body.draft, sketch());
    assert.equal(providerCalls.length, callsBefore);
    setEnv('SETPIECE_AI_DRAFTS_OPENAI_API_KEY', 'synthetic-only');
  });

  await t.test('aborting the HTTP request cancels provider work and provider timeout stays retryable', async () => {
    function untilAborted(signal) {
      return new Promise((_resolve, reject) => {
        if (signal.aborted) reject(signal.reason);
        else signal.addEventListener('abort', () => reject(signal.reason), { once: true });
      });
    }
    const controller = new AbortController();
    const body = analyzeRequest();
    const providerStarted = Promise.withResolvers();
    providerBehavior = ({ signal }) => {
      providerStarted.resolve();
      return untilAborted(signal);
    };
    const cancelled = request('/analyze', { body, signal: controller.signal });
    try {
      await Promise.race([
        providerStarted.promise,
        cancelled.then(result => assert.fail(`Provider was never started: ${JSON.stringify(result)}`)),
      ]);
      controller.abort();
      await assert.rejects(cancelled, { name: 'AbortError' });
      for (let attempt = 0; attempt < 30; attempt++) {
        const [analysis] = (await pool.query('SELECT status FROM ai_draft_requests WHERE request_id = $1', [body.requestId])).rows;
        if (analysis?.status === 'failed') break;
        if (attempt === 29) assert.fail('Database reservation did not leave the pending state after cancellation');
        await delay(20);
      }
      assert.deepEqual(await writeCounts(), [0, 0, 0]);
    } finally {
      controller.abort();
      providerBehavior = undefined;
    }

    const nativeTimeout = AbortSignal.timeout;
    AbortSignal.timeout = ms => nativeTimeout(ms === 90_000 ? 20 : ms);
    providerBehavior = ({ signal }) => untilAborted(signal);
    const timedOut = analyzeRequest();
    try {
      const result = await request('/analyze', { body: timedOut });
      assert.equal(result.status, 503);
      assert.equal(result.body.code, 'provider_timeout');
    } finally {
      AbortSignal.timeout = nativeTimeout;
      providerBehavior = undefined;
    }
    const old = await request('/analyze', { body: timedOut });
    assert.equal(old.status, 409);
    assert.equal(old.body.code, 'analysis_retry');
    setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', '9');
    assertOk(await request('/analyze', { body: { ...timedOut, requestId: randomUUID() } }));
    assert.deepEqual(await writeCounts(), [0, 0, 0]);
  });

  await t.test('a request the provider refuses does not use up the limit and can be repeated', async () => {
    const before = (await request('/status')).body.remaining;
    const body = analyzeRequest();
    providerBehavior = () => new Response('synthetic refusal', { status: 402 });
    try {
      const refused = await request('/analyze', { body });
      assert.equal(refused.status, 503);
      assert.equal(refused.body.code, 'provider_rejected');
      assert.doesNotMatch(JSON.stringify(refused.body), /synthetic refusal/);
      assert.equal((await request('/status')).body.remaining, before);
    } finally {
      providerBehavior = undefined;
    }
    setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', '10');
    assertOk(await request('/analyze', { body }));
  });

  await t.test('two trainers competing for the final slot cannot exceed the monthly limit', async () => {
    const initial = await request('/status');
    const used = initial.body.limit - initial.body.remaining;
    setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', String(used + 1));
    const before = providerCalls.length;
    const race = await Promise.all([
      request('/analyze', { body: analyzeRequest(), actor: fakeAssistant }),
      request('/analyze', { body: analyzeRequest() }),
    ]);
    assert.deepEqual(race.map(result => result.status).sort(), [200, 429], JSON.stringify(race));
    assert.equal(providerCalls.length - before, 1);
    assert.equal((await request('/status')).body.remaining, 0);
    assert.ok((await request('/status', { team: 'jura', actor: otherCoach })).body.remaining > 0);
    setEnv('SETPIECE_AI_DRAFTS_MONTHLY_LIMIT', '8');
  });

  let savedId;
  let existingRoles;
  let retriedRequest;
  let retriedId;
  await t.test('saving the same request twice stores one editable, private draft and only selected suggestions', async () => {
    const body = saveRequest({ acceptedSuggestionIds: ['cover'] });
    const [first, second] = await Promise.all([
      request('', { body, actor: fakeAssistant }),
      request('', { body, actor: fakeAssistant }),
    ]);
    assertOk(first);
    assertOk(second);
    assert.deepEqual(second.body, first.body);
    savedId = first.body.id;
    assert.equal(first.body.editorPath, `/teams/${teamId}/set-pieces/${savedId}/editor`);
    assert.deepEqual(await writeCounts(), [1, 2, 1]);
    const edited = { ...body.draft, title: 'Bearbeitete Ecke' };
    assert.equal((await request('', { body: { ...body, draft: edited }, actor: fakeAssistant })).status, 409);
    const piece = (await pool.query(
      'SELECT status, board_data AS "boardData", title, description, coaching_notes AS "coachingNotes", created_by AS "createdBy" FROM set_pieces WHERE id = $1',
      [savedId],
    )).rows[0];
    existingRoles = (await pool.query(
      'SELECT id, name, description, start_position AS "startPosition", coaching_point AS "coachingPoint", movement_path AS "movementPath" FROM set_piece_roles WHERE set_piece_id = $1 ORDER BY sort_order',
      [savedId],
    )).rows;
    assert.equal(piece.status, 'draft');
    assert.equal(piece.createdBy, fakeAssistant);
    assert.equal(playerContent(piece, existingRoles), null);
    assert.equal(piece.boardData.schemaVersion, 2);
    assert.equal('publishedContent' in piece.boardData, false);
    const [variant] = piece.boardData.variants;
    assert.deepEqual(Object.keys(variant.roleTasks).sort(), existingRoles.map(role => role.id).sort());
    assert.equal(variant.annotations.find(path => path.type === 'run_path').linkedRoleId, existingRoles[0].id);
    assert.deepEqual(variant.stepPositions[variant.steps[1].id][existingRoles[0].id], { x: 20, y: 30 });
    const savedContent = JSON.stringify(piece);
    assert.match(savedContent, /Eine Rolle auf den Abpraller vorbereiten/);
    assert.doesNotMatch(savedContent, /Hier bleibt die dritte Station offen/);
  });

  await t.test('an audit insert failure rolls back piece, roles and receipt, and the same request can be retried', async () => {
    retriedRequest = saveRequest();
    await pool.query("ALTER TABLE audit_events ADD CONSTRAINT disable_audit_fixture CHECK (event_type = 'never') NOT VALID");
    try {
      const failure = await request('', { body: retriedRequest });
      assert.equal(failure.status, 500);
      assert.doesNotMatch(JSON.stringify(failure.body), /insert|audit_events|Kurze Ecke/i);
      assert.deepEqual(await writeCounts(), [1, 2, 1]);
      assert.equal((await pool.query('SELECT 1 FROM ai_draft_requests WHERE request_id = $1', [retriedRequest.requestId])).rowCount, 0);
    } finally {
      await pool.query('ALTER TABLE audit_events DROP CONSTRAINT disable_audit_fixture');
    }
    const successful = await request('', { body: retriedRequest });
    assertOk(successful);
    retriedId = successful.body.id;
    assert.deepEqual(await writeCounts(), [2, 4, 2]);
  });

  await t.test('variant role mapping and optimistic version preserve the existing player publication', async () => {
    const [board] = (await pool.query('SELECT board_data AS "boardData", title FROM set_pieces WHERE id = $1', [savedId])).rows;
    const publication = publishContent({ id: savedId, ...board }, existingRoles);
    await pool.query("UPDATE set_pieces SET board_data = $1, status = 'ready' WHERE id = $2", [
      { ...board.boardData, publishedContent: publication }, savedId,
    ]);
    const [near, edge] = existingRoles;
    const body = saveRequest({
      setPieceId: savedId, expectedVersion: 1, roleMap: { near: near.id, edge: edge.id },
    });
    for (const change of [
      { roleMap: { near: near.id } },
      { roleMap: { near: near.id, edge: near.id } },
      { roleMap: { near: near.id, edge: 'foreign-role' } },
      { draft: { ...body.draft, category: otherCategory } },
      { expectedVersion: 99 },
    ]) {
      const invalid = await request('/variants', { body: { ...body, ...change } });
      assert.ok(invalid.status >= 400 && invalid.status < 500, JSON.stringify(invalid));
    }
    assert.ok((await request('/variants', { body, team: 'jura', actor: otherCoach })).status >= 400);
    const added = await request('/variants', { body });
    assertOk(added);
    assert.equal(added.body.id, savedId);
    assert.deepEqual(await request('/variants', { body }).then(r => r.body), added.body);
    assert.deepEqual(await writeCounts(), [2, 4, 3]);
    const [updated] = (await pool.query(
      'SELECT id, title, status, version_number AS "version", board_data AS "boardData" FROM set_pieces WHERE id = $1', [savedId],
    )).rows;
    assert.equal(updated.status, 'ready');
    assert.equal(updated.version, 2);
    assert.equal(updated.boardData.variants.length, 2);
    assert.deepEqual(updated.boardData.variants[0], board.boardData.variants[0]);
    assert.deepEqual(updated.boardData.requiredVariantIds, board.boardData.requiredVariantIds);
    assert.deepEqual(updated.boardData.publishedContent, JSON.parse(JSON.stringify(publication)));
    assert.equal(playerContent(updated, existingRoles).piece.boardData.variants.length, 1);
    const imported = updated.boardData.variants[1];
    assert.equal(imported.annotations.find(path => path.type === 'run_path').linkedRoleId, near.id);
    assert.deepEqual(Object.keys(imported.roleTasks).sort(), [near.id, edge.id].sort());
  });

  await t.test('player and QR endpoints project the published board while the coach still sees both drafts', async () => {
    await pool.query(`
      CREATE TABLE players (id varchar PRIMARY KEY, team_id varchar, first_name varchar, last_name varchar,
        shirt_number integer, dominant_foot varchar, height integer, status varchar, tags text[], heading_strength integer,
        speed integer, notes text, created_at timestamptz, updated_at timestamptz);
      CREATE TABLE role_assignments (id varchar PRIMARY KEY, role_id varchar, player_id varchar, backup_player_id varchar,
        notes text, created_at timestamptz, updated_at timestamptz);
      CREATE TABLE matchdays (id varchar PRIMARY KEY, team_id varchar, title varchar, date timestamptz, opponent varchar,
        notes text, squad jsonb, created_at timestamptz, updated_at timestamptz);
      CREATE TABLE matchday_set_pieces (id varchar PRIMARY KEY DEFAULT gen_random_uuid(), matchday_id varchar, set_piece_id varchar,
        sort_order integer, created_at timestamptz, updated_at timestamptz);
      CREATE TABLE share_links (id varchar PRIMARY KEY, team_id varchar, token varchar UNIQUE, player_scope text[],
        matchday_scope varchar, allowed_set_piece_ids text[], expires_at timestamptz, revoked_at timestamptz,
        last_accessed_at timestamptz, created_by varchar, created_at timestamptz, updated_at timestamptz);
    `);
    await pool.query("INSERT INTO matchdays (id, team_id, title) VALUES ('test-matchday', $1, 'Testspiel')", [teamId]);
    await pool.query("INSERT INTO matchday_set_pieces (matchday_id, set_piece_id) VALUES ('test-matchday', $1), ('test-matchday', $2)", [savedId, retriedId]);
    await pool.query("INSERT INTO share_links (id, team_id, token, allowed_set_piece_ids) VALUES ('share', $1, 'fixture-token', $2)", [teamId, [savedId, retriedId]]);
    await pool.query(`
      UPDATE set_pieces SET title = 'Privater Testtitel', coaching_notes = 'Privater Testhinweis',
      last_saved_board_snapshot = '{"note":"Privater Testverlauf"}' WHERE id = $1
    `, [savedId]);
    async function get(path, actor) {
      const response = await nativeFetch(base + path, { headers: actor ? { 'x-test-actor': actor } : {} });
      return { status: response.status, body: await response.json() };
    }
    const teamPath = `/teams/${teamId}`;
    const list = await get(teamPath + '/set-pieces', fakePlayer);
    assertOk(list);
    assert.deepEqual(list.body.map(piece => piece.id), [savedId]);
    assert.equal(list.body[0].boardData.variants.length, 1);
    const coach = await get(teamPath + '/set-pieces', fakeCoach);
    assertOk(coach);
    assert.deepEqual(coach.body.map(piece => piece.id).sort(), [savedId, retriedId].sort());
    assert.equal(coach.body.find(piece => piece.id === savedId).boardData.variants.length, 2);
    const detail = await get(teamPath + '/set-pieces/' + savedId, fakePlayer);
    assertOk(detail);
    assert.equal(detail.body.title, sketch().title);
    assert.equal(detail.body.lastSavedBoardSnapshot, null);
    assert.equal(detail.body.boardData.variants.length, 1);
    assert.doesNotMatch(JSON.stringify(detail.body), /Privater Test/);
    assert.equal((await get(teamPath + '/set-pieces/' + retriedId, fakePlayer)).status, 404);
    for (const suffix of ['/roles', '/assignments', '/match-pack', '/preview']) {
      assert.equal((await get(teamPath + '/set-pieces/' + savedId + suffix, fakePlayer)).status, 403, suffix);
    }
    const matchday = await get(teamPath + '/matchdays/test-matchday', fakePlayer);
    assertOk(matchday);
    assert.deepEqual(matchday.body.setPieces.map(piece => piece.id), [savedId]);
    assert.equal(matchday.body.setPieces[0].boardData.variants.length, 1);
    assert.doesNotMatch(JSON.stringify(matchday.body), /Privater Test/);
    const shared = await get('/p/fixture-token');
    assertOk(shared);
    assert.deepEqual(shared.body.setPieces.map(piece => piece.id), [savedId]);
    assert.equal(shared.body.setPieces[0].title, sketch().title);
    assert.doesNotMatch(JSON.stringify(shared.body), /Privater Test/);
  });

  await t.test('deleting an imported draft cannot create it again by replaying the old request', async () => {
    await pool.query('DELETE FROM set_pieces WHERE id = $1', [retriedId]);
    const replay = await request('', { body: retriedRequest });
    assert.equal(replay.status, 410, JSON.stringify(replay));
    assert.deepEqual(await writeCounts(), [1, 2, 3]);
  });

  await t.test('direct AI save obeys the existing Team standard limit, including archived pieces', async () => {
    await pool.query(`
      INSERT INTO set_pieces (team_id, title, category, status)
      SELECT 'jura', 'Fiktiver Archivstandard ' || n, $1, 'archived' FROM generate_series(1, 100) AS n
    `, [category]);
    const response = await request('', { body: saveRequest(), actor: otherCoach, team: 'jura' });
    assert.equal(response.status, 403, JSON.stringify(response));
    assert.equal(response.body.code, 'set_piece_limit');
    assert.equal(await count('set_pieces'), 101);
  });

  await t.test('the first variant import on a legacy published board preserves its player view', async () => {
    const legacyId = 'legacy-donau';
    const legacyBoard = { steps: [{ id: 's1', label: 'Alt', sortOrder: 0 }], annotations: [], entities: [] };
    await pool.query("INSERT INTO set_pieces (id, team_id, title, category, status, board_data) VALUES ($1, $2, 'Historische Ecke', $3, 'ready', $4)", [
      legacyId, teamId, category, legacyBoard,
    ]);
    await pool.query("INSERT INTO set_piece_roles (id, set_piece_id, name) VALUES ('legacy1', $1, 'Alt eins'), ('legacy2', $1, 'Alt zwei')", [legacyId]);
    const roles = [{ id: 'legacy1' }, { id: 'legacy2' }];
    const result = await request('/variants', { body: saveRequest({
      setPieceId: legacyId, expectedVersion: 1, roleMap: { near: 'legacy1', edge: 'legacy2' },
    }) });
    assertOk(result);
    const [piece] = (await pool.query('SELECT id, title, status, board_data AS "boardData" FROM set_pieces WHERE id = $1', [legacyId])).rows;
    assert.equal(piece.boardData.schemaVersion, 2);
    assert.equal(piece.boardData.variants.length, 2);
    assert.deepEqual(playerContent(piece, roles).piece.boardData, legacyBoard);
  });
});
