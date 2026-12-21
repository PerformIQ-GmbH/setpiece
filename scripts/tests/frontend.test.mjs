import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { clearClientSession } from '../../artifacts/setpiece/src/lib/session-cleanup.ts';
import { computeStructural } from '../../artifacts/setpiece/src/lib/board-health.ts';
import { safeReturnTo } from '../../artifacts/setpiece/src/lib/auth-return-to.ts';
import { demoTeam, demoPlayers, demoSetPiece, demoSetPieceShort, demoSetPieces, demoQuestions, demoStartRole, demoMatchday, demoMatchDate, demoReadinessFor, demoStatusKey } from '../../artifacts/setpiece/src/lib/demo-fixture.ts';
import { moveMarker, sceneAt } from '../../artifacts/setpiece/src/lib/setPiecePlayback.ts';

const swSource = await readFile(new URL('../../artifacts/setpiece/public/sw.js', import.meta.url), 'utf8');

test('auth return destinations stay inside the app, including after percent decoding', () => {
  for (const path of ['/dashboard', '/teams/demo/templates?from=login#roles', '/join/some-token', '/teams/a?name=FC%20Beispiel']) assert.equal(safeReturnTo(path), path);
  for (const path of [null, '', '//evil.example', '/\\evil.example', '\\evil.example', 'https://evil.example', 'javascript:alert(1)', '/\nevil.example', '/\tevil.example', '/%2Fevil.example', '/%5Cevil.example', '/%250Aevil.example', '/%252F%252Fevil.example', '/%invalid']) assert.equal(safeReturnTo(path), '/dashboard', String(path));
});

function serviceWorker({ offline = false, base = '/', existing = [] } = {}) {
  const handlers = {}, stored = new Map(), deleted = [], writes = [];
  const cache = {
    addAll: async () => {},
    match: async request => stored.get(typeof request === 'string' ? request : request.url),
    put: async (request, response) => { writes.push(request.url); stored.set(request.url, response); },
  };
  const caches = {
    keys: async () => existing,
    open: async () => cache,
    delete: async key => { deleted.push(key); return true; },
    match: async path => path.endsWith('offline.html') ? new Response('Verbindung erforderlich') : undefined,
  };
  vm.runInNewContext(swSource, {
    URL, Response, caches,
    fetch: async () => { if (offline) throw new Error('offline'); return new Response('private team data'); },
    self: {
      registration: { scope: `https://setpiece.example${base}` },
      location: { origin: 'https://setpiece.example' },
      addEventListener: (name, handler) => { handlers[name] = handler; },
      skipWaiting() {}, clients: { claim: async () => {} },
    },
  });
  const request = (path, { method = 'GET', mode = 'cors' } = {}) => {
    let result;
    handlers.fetch({ request: { url: new URL(path, 'https://setpiece.example').href, method, mode }, respondWith: value => { result = value; } });
    return result;
  };
  return { handlers, request, deleted, writes };
}

test('service worker leaves APIs, mutations, cross-origin and unhashed files to the network', () => {
  const sw = serviceWorker({ base: '/app/' });
  for (const path of ['/api/teams', '/api/auth/me', '/api/billing', '/app/api/players', '/app/config.json', '/app/assets/private.json', '/app/assets/main.js', 'https://other.example/a.js']) {
    assert.equal(sw.request(path), undefined, path);
  }
  assert.equal(sw.request('/app/assets/index-abc12345.js', { method: 'POST' }), undefined);
  assert.deepEqual(sw.writes, []);
});

test('authenticated HTML is fetched without caching, including navigation at a nested base path', async () => {
  const sw = serviceWorker({ base: '/app/' });
  const response = await sw.request('/app/teams/private', { mode: 'navigate' });
  assert.equal(await response.text(), 'private team data');
  assert.deepEqual(sw.writes, []);
});

test('offline navigation shows a connection notice and never an earlier team page', async () => {
  const sw = serviceWorker({ offline: true });
  const response = await sw.request('/teams/private', { mode: 'navigate' });
  assert.equal(await response.text(), 'Verbindung erforderlich');
  assert.deepEqual(sw.writes, []);
});

test('only versioned static build files are cached', async () => {
  const sw = serviceWorker();
  await sw.request('/assets/index-abc12345.js');
  assert.deepEqual(sw.writes, ['https://setpiece.example/assets/index-abc12345.js']);
});

test('service worker activation removes private caches left by earlier releases', async () => {
  const sw = serviceWorker({ existing: ['setpiece-v1', 'setpiece-api', 'setpiece-static-v3', 'setpiece-static-v4', 'setpiece-static-v5', 'another-app'] });
  let completed;
  sw.handlers.activate({ waitUntil: value => { completed = value; } });
  await completed;
  assert.deepEqual(sw.deleted.sort(), ['setpiece-api', 'setpiece-static-v3', 'setpiece-static-v4', 'setpiece-v1']);
});

function storage(values) {
  return Object.assign(Object.create({ removeItem(key) { delete this[key]; } }), values);
}

test('logout and identity changes remove client queries, old caches and player selections', async () => {
  const old = Object.fromEntries(['localStorage', 'sessionStorage', 'caches'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  const events = [];
  try {
    Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage({ sp_player_secret: 'player-1', 'setpiece-lang': 'de' }) });
    Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: storage({ sp_player_other: 'player-2' }) });
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { keys: async () => ['setpiece-api', 'other-app'], delete: async key => events.push(key) } });
    await clearClientSession({ cancelQueries: async () => events.push('cancel'), clear: () => events.push('clear') });
    assert.deepEqual(events, ['cancel', 'clear', 'setpiece-api']);
    assert.equal(globalThis.localStorage.sp_player_secret, undefined);
    assert.equal(globalThis.sessionStorage.sp_player_other, undefined);
    assert.equal(globalThis.localStorage['setpiece-lang'], 'de');
    globalThis.localStorage.sp_player_retry = 'player-3';
    Object.defineProperty(globalThis, 'caches', { configurable: true, value: { keys: async () => { throw new Error('storage denied'); } } });
    await clearClientSession({ cancelQueries: async () => { throw new Error('cancel failed'); }, clear: () => events.push('clear-again') });
    assert.equal(globalThis.localStorage.sp_player_retry, undefined);
    assert.ok(events.includes('clear-again'));
  } finally {
    for (const [name, descriptor] of Object.entries(old)) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
});

test('the fictional demo has a complete, consistent team, set pieces and matchday', () => {
  assert.equal(demoSetPieces.length, 2);
  assert.deepEqual(demoMatchday.setPieces.map(item => item.id), demoSetPieces.map(item => item.id));
  for (const piece of demoSetPieces) {
    assert.equal(piece.teamId, demoTeam.id);
    for (const role of piece.roles) {
      const assignment = piece.assignments.find(item => item.roleId === role.id);
      assert.ok(assignment);
      assert.ok(demoPlayers.some(player => player.id === assignment.playerId));
      assert.ok(Number.isFinite(role.startPosition.x) && Number.isFinite(role.startPosition.y));
    }
  }
  assert.ok(demoSetPiece.boardData.annotations.some(item => item.linkedRoleId === 'edge-role-9' && item.points.length >= 2));
});

test('the short-corner demo matches the reel (cover-b8.js): positions, legal offside set-up, step-wise movement, quiz for player 8', () => {
  // Stored 0-100 positions back to metres: depth in front of the goal line, side from the goal centre (+ towards the flag).
  const m = point => ({ depth: point.y / 100 * 52.5, side: point.x / 100 * 68 - 34 });
  const near = (point, depth, side) => { const v = m(point); assert.ok(Math.abs(v.depth - depth) < 0.2 && Math.abs(v.side - side) < 0.2, JSON.stringify([v, depth, side])); };
  const board = demoSetPieceShort.boardData;
  const role = id => demoSetPieceShort.roles.find(item => item.id === id).startPosition;
  const entity = id => board.entities.find(item => item.id === id).position;
  const stepIds = board.steps.map(step => step.id);
  assert.equal(demoSetPieceShort.title, 'Ecke · Kurz in den Rückraum');
  near(role('short-role-10'), 18, 22);
  near(role('short-role-8'), 24, 6);
  near(role('short-role-11'), 8, 18);
  near(role('short-role-4'), 4.6, 0.5); near(role('short-role-5'), 4.6, 3.6); near(role('short-role-9'), 2.0, 2.1); near(role('short-role-3'), 2.0, 5.2);
  near(entity('gk-1'), 0.7, -0.3);
  near(board.entityStepPositions['short-2']['opp-1'], 3.1, 23.6);
  // 10 stands outside the penalty area (depth > 16.5 or |side| > 20.16); 8 finishes on its edge (depth 16 to 18).
  const ten = m(role('short-role-10'));
  assert.ok(ten.depth > 16.5 || Math.abs(ten.side) > 20.16);
  const finish = board.annotations.find(item => item.id === 'short-run-8').points.at(-1);
  assert.ok(m(finish).depth >= 16 && m(finish).depth <= 18);
  // the five-metre blockers are inside the goal area and not nearer the goal line than the second-last opponent at the 10's pass
  const atPass = [entity('gk-1'), ...board.entities.filter(item => item.type === 'opponent').map(item => board.entityStepPositions['short-2'][item.id] ?? item.position)];
  const secondLast = atPass.map(point => m(point).depth).sort((a, b) => a - b)[1];
  for (const id of ['short-role-9', 'short-role-3', 'short-role-4', 'short-role-5']) {
    const v = m(role(id));
    assert.ok(v.depth <= 5.5 && Math.abs(v.side) <= 9.16, id);
    assert.ok(v.depth >= secondLast, `${id} offside at the pass`);
  }
  for (const annotation of board.annotations) assert.ok(stepIds.includes(annotation.stepId));
  for (const item of board.entities) assert.ok(item.position.x >= 0 && item.position.x <= 100 && item.position.y >= 0 && item.position.y <= 100);
  assert.ok(board.annotations.some(item => item.linkedRoleId === 'short-role-11' && item.type === 'run_path'));
  assert.equal(demoStartRole[demoSetPieceShort.id], 'short-role-8');
  assert.ok(demoSetPieceShort.assignments.some(item => item.roleId === 'short-role-8' && item.playerId === 'demo-8'));
  assert.equal(demoQuestions['short-role-8'].question, 'Wann startest du aus dem Rückraum?');
  assert.equal(demoQuestions['short-role-8'].options[0], 'Wenn die 10 den Ball annimmt');
});

const metres = point => ({ depth: point.y / 100 * 52.5, side: point.x / 100 * 68 - 34 });
const gap = (a, b) => { const p = metres(a), q = metres(b); return Math.hypot(p.depth - q.depth, p.side - q.side); };
const placeOf = (scene, id) => [...scene.roles, ...scene.entities].find(item => item.id === id).position;
const markersOf = piece => [...piece.roles.map(item => item.id), ...piece.boardData.entities.map(item => item.id)];
// The editor stores every position in every phase; fill them in the same way before moving something.
const storedBoard = piece => {
  const scenes = piece.boardData.steps.map((step, index) => [step.id, sceneAt(piece.boardData, piece.roles, index, 0)]);
  const store = key => Object.fromEntries(scenes.map(([id, scene]) => [id, Object.fromEntries(scene[key].map(item => [item.id, item.position]))]));
  return { ...piece.boardData, stepPositions: store('roles'), entityStepPositions: store('entities') };
};
const assertContinuous = (piece, board) => {
  for (let index = 1; index < board.steps.length; index++) for (const id of markersOf(piece)) {
    const end = placeOf(sceneAt(board, piece.roles, index - 1, 1), id), start = placeOf(sceneAt(board, piece.roles, index, 0), id);
    assert.ok(gap(end, start) < 0.05, `${piece.id}: ${id} jumps ${gap(end, start).toFixed(2)} m into phase ${index + 1}`);
  }
};

test('every demo role has a question, and the match is always ahead', () => {
  for (const piece of demoSetPieces) {
    assert.ok(piece.roles.some(role => role.id === demoStartRole[piece.id]));
    for (const role of piece.roles) {
      const item = demoQuestions[role.id];
      assert.ok(item, role.id);
      assert.equal(new Set(item.options).size, 3, role.id);
      assert.ok(item.right && item.retry && role.description && role.coachingPoint, role.id);
    }
  }
  assert.ok(Date.parse(demoMatchDate()) > Date.now());
  assert.equal(new Date(demoMatchday.date).getDay(), 6);
});

test('demo set pieces play without jumps, start in the corner arc, and the target stays onside', () => {
  for (const piece of demoSetPieces) {
    assertContinuous(piece, piece.boardData);
    const ball = metres(placeOf(sceneAt(piece.boardData, piece.roles, 0, 0), piece.boardData.entities.find(item => item.type === 'ball').id));
    assert.ok(Math.hypot(ball.depth, 34 - ball.side) <= 1.05, `${piece.id}: ${JSON.stringify(ball)}`);
  }
  // When the 8 crosses (start of phase 3), the 9 may not be nearer the goal line than ball and second-last opponent.
  const scene = sceneAt(demoSetPiece.boardData, demoSetPiece.roles, 2, 0);
  const defenders = scene.entities.filter(item => item.type !== 'ball').map(item => metres(item.position).depth).sort((a, b) => a - b);
  const ballDepth = metres(scene.entities.find(item => item.type === 'ball').position).depth;
  for (const id of ['edge-role-9', 'edge-role-11']) assert.ok(metres(placeOf(scene, id)).depth >= Math.min(defenders[1], ballDepth), id);
});

test('moving any demo marker in any phase keeps the playback free of jumps and leaves the fixture alone', () => {
  for (const piece of demoSetPieces) {
    const stored = storedBoard(piece), before = structuredClone(stored);
    const ballId = piece.boardData.entities.find(item => item.type === 'ball').id;
    for (let index = 0; index < piece.boardData.steps.length; index++) for (const id of markersOf(piece)) {
      if (id === ballId) continue;
      const from = placeOf(sceneAt(piece.boardData, piece.roles, index, 0), id);
      const to = { x: Math.max(2, from.x - 6), y: Math.min(98, from.y + 6) };
      const board = moveMarker(stored, index, id, to);
      assert.ok(gap(placeOf(sceneAt(board, piece.roles, index, 0), id), to) < 0.05, `${id} in phase ${index + 1}`);
      assertContinuous(piece, board);
      const ball = metres(placeOf(sceneAt(board, piece.roles, 0, 0), ballId));
      assert.ok(Math.hypot(ball.depth, 34 - ball.side) <= 1.05, `${id} moved the ball out of the corner arc`);
    }
    assert.deepEqual(stored, before);
  }
});

test('a visitor answer changes only that player and set piece in the coach view', () => {
  const start = demoReadinessFor({});
  assert.equal(start.details.length, demoSetPieces.reduce((sum, piece) => sum + piece.roles.length, 0));
  assert.ok(start.details.every(item => !item.own));
  for (const status of ['passed', 'needs_review']) {
    const next = demoReadinessFor({ [demoStatusKey(demoSetPiece.id, 'demo-9')]: status });
    const changed = next.details.filter((item, index) => item.status !== start.details[index].status);
    assert.deepEqual(changed.map(item => [item.setPieceId, item.playerId, item.status, item.own]), [[demoSetPiece.id, 'demo-9', status, true]]);
    assert.equal(Object.values(next.summary).reduce((a, b) => a + b, 0), next.details.length);
  }
  assert.deepEqual(demoReadinessFor({}), start);
});

test('a stationary, assigned role needs no movement path; missing or unavailable players remain visible', () => {
  const roles = [{ id: 'cover', name: 'Rückraum sichern' }];
  const assignments = [{ roleId: 'cover', playerId: 'p6' }];
  const players = [{ id: 'p6', firstName: 'Spieler', lastName: '6' }];
  assert.deepEqual(computeStructural(roles, assignments, players), []);
  assert.equal(computeStructural(roles, [], players)[0].severity, 'red');
  assert.equal(computeStructural(roles, assignments, [{ ...players[0], status: 'injured' }])[0].severity, 'red');
  assert.equal(computeStructural(roles, assignments, [{ ...players[0], status: 'inactive' }])[0].severity, 'amber');
});
