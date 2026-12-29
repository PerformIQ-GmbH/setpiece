import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { loadDbRouter } from './fixtures/ai-draft-db.mjs';
import { startApp } from './fixtures/app-db.mjs';

// Ganze App mit PostgreSQL, nur erfundene Personen. Läuft, wenn SETPIECE_AI_TEST_DATABASE_URL auf die lokale Testdatenbank zeigt.
const connectionString = process.env.SETPIECE_AI_TEST_DATABASE_URL;

test('SETPIECE server on PostgreSQL', { skip: !connectionString }, async t => {
  const { pool, request, insert, addUser, addTeam, counter } = await startApp(t, connectionString);

  await t.test('one free team per coach; paid teams do not count and existing teams stay', async () => {
    for (const id of ['neu', 'solo', 'bestand']) await addUser(id);
    const create = (user, name) => request(user, 'POST', '/teams', { name });
    const names = async user => (await request(user, 'GET', '/teams')).body.map(team => team.name).sort();

    // Zuerst drei Verbindungen öffnen. Sonst ist die erste Anfrage fertig, bevor die nächste ihre hat.
    await Promise.all([1, 2, 3].map(() => names('neu')));
    const race = await Promise.all([create('neu', 'FC Eins'), create('neu', 'FC Eins'), create('neu', 'FC Eins')]);
    assert.deepEqual(race.map(r => r.status).sort(), [201, 403, 403], 'simultaneous requests create one team');
    assert.deepEqual(race.find(r => r.status === 403).body, { error: 'Plan limit reached', limit: 1, current: 1, tier: 'free', entityType: 'teams' });
    assert.deepEqual(await names('neu'), ['FC Eins']);

    await addTeam('bezahlt', 'solo', 'solo_coach');
    assert.equal((await create('solo', 'FC Zwei')).status, 201);
    assert.equal((await create('solo', 'FC Drei')).status, 403);
    await pool.query("INSERT INTO complimentary_access (team_id, tier) SELECT id, 'solo_coach' FROM teams WHERE name = 'FC Zwei'");
    assert.equal((await create('solo', 'FC Drei')).status, 201, 'complimentary access counts like a paid plan');

    await addTeam('alt-a', 'bestand');
    await addTeam('alt-b', 'bestand');
    assert.equal((await create('bestand', 'FC Vier')).status, 403);
    assert.deepEqual(await names('bestand'), ['FC alt-a', 'FC alt-b']);

    // Wer nicht mehr Mitglied ist, sieht sein altes Team nicht und könnte es auch nicht ausbauen.
    await addUser('weg');
    await addTeam('abgegeben', 'weg');
    await pool.query("DELETE FROM memberships WHERE user_id = 'weg'");
    assert.equal((await create('weg', 'FC Neustart')).status, 201);
    assert.equal((await create('weg', 'FC Zweites')).status, 403);
  });

  await t.test('player links need the same queries for any number of set pieces and keep notes for others private', async () => {
    await addUser('link-trainer');
    await addTeam('link', 'link-trainer', 'team');
    await insert('players', ...['anna', 'ben', 'cem'].map(id => ({ id, team_id: 'link', first_name: id, last_name: 'Muster' })));
    for (const id of Array.from({ length: 12 }, (_, i) => `ecke-${i}`)) {
      await insert('set_pieces', { id, team_id: 'link', title: id, category: 'offensive_corner_left', status: 'ready', board_data: { annotations: [] } });
      await insert('set_piece_roles', { id: `${id}-kurz`, set_piece_id: id, name: 'Kurz' }, { id: `${id}-lang`, set_piece_id: id, name: 'Lang' });
      await insert('role_assignments',
        { role_id: `${id}-kurz`, player_id: 'anna', backup_player_id: 'cem', notes: 'Für Anna' },
        { role_id: `${id}-lang`, player_id: 'ben', backup_player_id: 'cem', notes: 'Für Ben' });
    }
    await insert('share_links', { team_id: 'link', token: 'alle' }, { team_id: 'link', token: 'zwei', allowed_set_piece_ids: ['ecke-5', 'ecke-1'] });

    const load = async path => {
      const before = counter.queries;
      const { status, body } = await request(null, 'GET', path);
      assert.equal(status, 200);
      return { queries: counter.queries - before, pieces: body.setPieces };
    };
    for (const player of ['', '/player/anna']) {
      const all = await load(`/p/alle${player}`);
      const two = await load(`/p/zwei${player}`);
      assert.equal(all.pieces.length, 12);
      assert.deepEqual(two.pieces.map(piece => piece.id), ['ecke-5', 'ecke-1'], 'order of the link stays');
      assert.ok(all.queries <= two.queries, `${player || 'team'}: ${all.queries} queries for 12 set pieces, ${two.queries} for 2`);
      for (const piece of all.pieces) {
        assert.deepEqual(piece.assignments.map(a => [a.roleId, a.playerId]), [[`${piece.id}-kurz`, 'anna'], [`${piece.id}-lang`, 'ben']]);
        assert.deepEqual(piece.assignments.map(a => a.notes ?? null), [player ? 'Für Anna' : null, null]);
        assert.ok(piece.assignments.every(a => !('backupPlayerId' in a)));
      }
    }
  });

  await t.test('invalid input and server faults answer with JSON', async () => {
    await addUser('fehler');
    await addTeam('fehler', 'fehler', 'team');
    for (const [method, path, body] of [
      ['POST', '/teams/fehler/share-links', { expiresAt: 'morgen' }],
      ['POST', '/teams/fehler/matchdays', { title: 'Spiel', date: 'morgen' }],
      ['PATCH', '/teams/fehler/matchdays/keiner', { date: 'morgen' }],
    ]) {
      const response = await request('fehler', method, path, body);
      assert.deepEqual([response.status, response.body.error], [400, 'Validation failed'], path);
    }
    assert.equal((await request('fehler', 'POST', '/teams/fehler/matchdays', { title: 'Spiel', date: '2027-03-06' })).status, 201);
    assert.deepEqual(await request('fehler', 'POST', '/teams', '{"name":'), { status: 400, body: { error: 'Bad Request' } });
    // PostgreSQL lehnt das Nullzeichen ab; es steht hier für jeden unerwarteten Fehler.
    const fault = await request('fehler', 'POST', '/teams/fehler/players', { firstName: 'A\u0000', lastName: 'B' });
    assert.deepEqual(fault, { status: 500, body: { error: 'Internal Server Error' } });
  });

  await t.test('a set piece is in a matchday once and becomes ready again when its last matchday is deleted', async () => {
    await addUser('spieltag');
    await addTeam('spieltag', 'spieltag', 'team');
    await insert('matchdays', { id: 'hin', team_id: 'spieltag', title: 'Hinspiel' }, { id: 'rueck', team_id: 'spieltag', title: 'Rückspiel' });
    for (const [id, status] of [['einwurf', 'ready'], ['freistoss', 'ready'], ['skizze', 'draft']]) {
      await insert('set_pieces', { id, team_id: 'spieltag', title: id, category: 'offensive_corner_left', status });
    }
    const add = (matchday, setPieceId) => request('spieltag', 'POST', `/teams/spieltag/matchdays/${matchday}/set-pieces`, { setPieceId });
    const status = async () => Object.fromEntries((await pool.query("SELECT id, status FROM set_pieces WHERE team_id = 'spieltag'")).rows.map(row => [row.id, row.status]));

    const clicks = await Promise.all([add('hin', 'einwurf'), add('hin', 'einwurf'), add('hin', 'einwurf')]);
    assert.deepEqual(clicks.map(r => r.status), [201, 201, 201]);
    assert.equal(new Set(clicks.map(r => r.body.id)).size, 1, 'a double click returns the same entry');
    assert.equal((await pool.query("SELECT id FROM matchday_set_pieces WHERE matchday_id = 'hin'")).rowCount, 1);

    for (const [matchday, piece] of [['rueck', 'einwurf'], ['hin', 'freistoss'], ['hin', 'skizze']]) assert.equal((await add(matchday, piece)).status, 201);
    assert.deepEqual(await status(), { einwurf: 'active_matchday', freistoss: 'active_matchday', skizze: 'draft' });
    assert.equal((await request('neu', 'DELETE', '/teams/spieltag/matchdays/hin')).status, 403);
    assert.equal((await request('spieltag', 'DELETE', '/teams/spieltag/matchdays/hin')).status, 204);
    assert.deepEqual(await status(), { einwurf: 'active_matchday', freistoss: 'ready', skizze: 'draft' }, 'the other matchday still needs einwurf');
    assert.equal((await request('spieltag', 'DELETE', '/teams/spieltag/matchdays/rueck')).status, 204);
    assert.equal((await status()).einwurf, 'ready');

    // Gleichzeitig: zwei Spieltage mit denselben Standards löschen und in einem davon einen Standard entfernen.
    for (let round = 0; round < 10; round++) {
      const [a, b] = [`a${round}`, `b${round}`];
      await insert('matchdays', { id: a, team_id: 'spieltag', title: 'Turnier' }, { id: b, team_id: 'spieltag', title: 'Turnier' });
      for (const [matchday, piece] of [[a, 'einwurf'], [a, 'freistoss'], [b, 'freistoss'], [b, 'einwurf']]) await add(matchday, piece);
      const answers = await Promise.all([
        request('spieltag', 'DELETE', `/teams/spieltag/matchdays/${a}/set-pieces`, { setPieceId: 'einwurf' }),
        ...[a, b].map(id => request('spieltag', 'DELETE', `/teams/spieltag/matchdays/${id}`)),
      ]);
      assert.ok(answers.every(r => r.status < 500), `round ${round}: ${answers.map(r => r.status)}`);
      assert.deepEqual(await status(), { einwurf: 'ready', freistoss: 'ready', skizze: 'draft' }, `round ${round}`);
    }
  });

  await t.test('a new matchday takes over set pieces, available players and takers of an earlier one', async () => {
    for (const id of ['folge', 'fremd', 'leser']) await addUser(id);
    await addTeam('folge', 'folge', 'team');
    await addTeam('fremd', 'fremd', 'team');
    await insert('memberships', { user_id: 'leser', team_id: 'folge', role: 'player' });
    await insert('players', ...[['ada', 'active'], ['bo', 'injured'], ['cleo', 'suspended'], ['dan', 'active'], ['eda', 'inactive']]
      .map(([id, status]) => ({ id, team_id: 'folge', first_name: id, last_name: 'Muster', status })));
    for (const [id, status, team] of [['f-ecke', 'active_matchday', 'folge'], ['f-frei', 'ready', 'folge'], ['f-skizze', 'draft', 'folge'], ['f-weg', 'ready', 'folge'], ['f-neu', 'ready', 'folge'], ['x-ecke', 'ready', 'fremd']]) {
      await insert('set_pieces', { id, team_id: team, title: id, category: 'offensive_corner_left', status });
    }
    await insert('matchdays', { id: 'letzte', team_id: 'folge', title: 'Runde 1', opponent: 'FC Alt', notes: 'Alte Notiz',
      squad: { starters: ['ada', 'bo', 'geloescht'], bench: ['cleo', 'dan', 'eda'], takers: { penalty: ['bo', 'dan'], directFreeKick: ['ada'] }, marking: [{ playerId: 'ada', number: 9 }] } },
      { id: 'leer', team_id: 'folge', title: 'Ohne Aufgebot' }, { id: 'x-runde', team_id: 'fremd', title: 'Fremd' });
    for (const id of ['f-ecke', 'f-frei', 'f-skizze', 'f-weg']) await insert('matchday_set_pieces', { matchday_id: 'letzte', set_piece_id: id });
    await insert('matchday_set_pieces', { matchday_id: 'x-runde', set_piece_id: 'x-ecke' });
    await insert('share_links', { team_id: 'folge', token: 'alt', matchday_scope: 'letzte' });
    const create = (user, team, matchdayId, setPieceIds) => request(user, 'POST', `/teams/${team}/matchdays`, { title: 'Runde 2', copyFrom: { matchdayId, setPieceIds } });
    const status = async () => Object.fromEntries((await pool.query("SELECT id, status FROM set_pieces WHERE team_id = 'folge'")).rows.map(row => [row.id, row.status]));
    const count = async () => (await pool.query("SELECT 1 FROM matchdays WHERE team_id = 'folge'")).rowCount;

    // f-neu gehört nicht zum alten Spieltag, x-ecke nicht zum Team, f-ecke steht doppelt.
    const { status: code, body } = await create('folge', 'folge', 'letzte', ['f-skizze', 'f-ecke', 'f-frei', 'f-ecke', 'f-neu', 'x-ecke']);
    assert.equal(code, 201);
    // Die Gegenspieler gehören zum alten Gegner.
    assert.deepEqual([body.title, body.opponent, body.notes], ['Runde 2', null, null]);
    assert.deepEqual(body.squad, { starters: ['ada'], bench: ['dan'], takers: { penalty: ['dan'], directFreeKick: ['ada'] } });
    const detail = (await request('folge', 'GET', `/teams/folge/matchdays/${body.id}`)).body;
    assert.deepEqual(detail.setPieces.map(piece => piece.id), ['f-skizze', 'f-ecke', 'f-frei'], 'order as sent');
    assert.deepEqual(await status(), { 'f-ecke': 'active_matchday', 'f-frei': 'active_matchday', 'f-skizze': 'draft', 'f-weg': 'ready', 'f-neu': 'ready' });
    assert.equal((await pool.query('SELECT 1 FROM share_links WHERE matchday_scope = $1', [body.id])).rowCount, 0);
    assert.equal((await request('folge', 'GET', '/teams/folge/matchdays/letzte')).body.setPieces.length, 4, 'the earlier matchday stays');

    assert.equal((await create('folge', 'folge', 'leer', [])).body.squad, null);
    const before = await count();
    assert.equal((await create('folge', 'folge', 'x-runde', ['x-ecke'])).status, 404, 'matchday of another team');
    assert.equal((await create('folge', 'folge', 'keiner', [])).status, 404);
    assert.equal((await create('leser', 'folge', 'letzte', ['f-ecke'])).status, 403, 'players cannot create');
    assert.equal((await create('fremd', 'folge', 'letzte', ['f-ecke'])).status, 403);
    assert.equal((await request('folge', 'POST', '/teams/folge/matchdays', { title: 'Runde 3', copyFrom: 'letzte' })).status, 400);
    assert.equal(await count(), before, 'a refused copy leaves nothing behind');

    // Gleichzeitig übernehmen und den alten Spieltag löschen: kein Fehler, nie ein halber Spieltag.
    for (let round = 0; round < 10; round++) {
      await insert('matchdays', { id: `r${round}`, team_id: 'folge', title: 'Turnier' });
      for (const id of ['f-weg', 'f-neu']) await insert('matchday_set_pieces', { matchday_id: `r${round}`, set_piece_id: id });
      const [copy, removed] = await Promise.all([create('folge', 'folge', `r${round}`, ['f-weg', 'f-neu']), request('folge', 'DELETE', `/teams/folge/matchdays/r${round}`)]);
      assert.ok([201, 404].includes(copy.status) && removed.status === 204, `round ${round}: ${copy.status} ${removed.status}`);
      if (copy.status === 404) continue;
      assert.equal((await request('folge', 'GET', `/teams/folge/matchdays/${copy.body.id}`)).body.setPieces.length, 2);
      assert.equal((await status())['f-neu'], 'active_matchday');
      await request('folge', 'DELETE', `/teams/folge/matchdays/${copy.body.id}`);
    }
  });

  await t.test('feedback shows when a task was opened and counts only players who have one', async () => {
    await addUser('echo');
    await addTeam('echo', 'echo', 'team');
    await insert('players', ...['dana', 'elia', 'fynn'].map(id => ({ id, team_id: 'echo', first_name: id, last_name: 'Muster' })));
    const variant = { id: 'v1', name: 'Kurz', steps: [{ id: 's1', sortOrder: 0 }], annotations: [], entities: [], stepPositions: {} };
    const role = { id: 'echo-rolle', name: 'Kurz', description: null, coachingPoint: null, startPosition: null, movementPath: null };
    const boardData = { schemaVersion: 2, defaultVariantId: 'v1', variants: [variant] };
    await insert('set_pieces', { id: 'echo-ecke', team_id: 'echo', title: 'Ecke', category: 'offensive_corner_left', status: 'ready',
      board_data: { ...boardData, publishedContent: { version: 'p1', requiredVariantIds: ['v1'], title: 'Ecke', boardData, roles: [role, { ...role, id: 'echo-lang' }] } } });
    await insert('set_piece_roles', { id: 'echo-rolle', set_piece_id: 'echo-ecke', name: 'Kurz' }, { id: 'echo-lang', set_piece_id: 'echo-ecke', name: 'Lang' });
    await insert('role_assignments', { role_id: 'echo-rolle', player_id: 'dana' }, { role_id: 'echo-lang', player_id: 'elia' });
    await insert('share_links', { team_id: 'echo', token: 'echo' });

    const [{ tasks: [task] }] = (await request(null, 'GET', '/p/echo/player/dana')).body.setPieces;
    const { roleId, variantId, contentVersion } = task;
    for (let i = 0; i < 2; i++) assert.equal((await request(null, 'POST', '/p/echo/ready', { playerId: 'dana', setPieceId: 'echo-ecke', roleId, variantId, contentVersion })).status, 200);

    const { summary, players } = (await request('echo', 'GET', '/teams/echo/readiness')).body;
    assert.deepEqual(summary, { total: 2, notOpened: 1, opened: 1, passed: 0, needsReview: 0 });
    const rows = Object.fromEntries(players.map(entry => [entry.player.id, entry.readiness]));
    assert.equal(rows.dana[0].viewCount, 2);
    assert.ok(Date.now() - Date.parse(rows.dana[0].lastOpenedAt) < 60_000);
    assert.deepEqual([rows.elia[0].viewCount, rows.elia[0].lastOpenedAt], [0, null]);
    assert.deepEqual(rows.fynn, []);
  });

  await t.test('a duplicate keeps the video scenes, and cleared player details are removed', async () => {
    await addUser('kopie');
    await addTeam('kopie', 'kopie', 'team');
    const media = [{ url: 'https://youtu.be/dQw4w9WgXcQ', provider: 'youtube', videoId: 'dQw4w9WgXcQ', startSec: 3, endSec: 9, title: 'Block' }];
    await insert('set_pieces', { id: 'vorlage', team_id: 'kopie', title: 'Ecke', category: 'offensive_corner_left', media: JSON.stringify(media), board_data: JSON.stringify({ annotations: [], outcomes: [{ id: 'tor', result: 'goal', opponent: 'FC Fiktiv' }] }) });
    const copy = await request('kopie', 'POST', '/teams/kopie/set-pieces/vorlage/clone');
    assert.equal(copy.status, 201);
    assert.deepEqual(copy.body.media, media);
    assert.deepEqual(copy.body.boardData, { annotations: [] });

    await insert('players', { id: 'gia', team_id: 'kopie', first_name: 'Gia', last_name: 'Muster', shirt_number: 7, dominant_foot: 'left', height: 170, heading_strength: 6, speed: 8, notes: 'Nur links' });
    const cleared = { shirtNumber: null, dominantFoot: null, height: null, headingStrength: null, speed: null, notes: null };
    const { status, body } = await request('kopie', 'PATCH', '/teams/kopie/players/gia', cleared);
    assert.equal(status, 200);
    assert.deepEqual(Object.fromEntries(Object.keys(cleared).map(key => [key, body[key]])), cleared);
    assert.equal(body.firstName, 'Gia');
    assert.equal((await request('kopie', 'POST', '/teams/kopie/players', { firstName: 'Hua', lastName: 'Muster', ...cleared })).status, 201);
  });

  await t.test('simultaneous requests never pass a plan limit', async t => {
    const log = t.mock.method(console, 'error');
    await addUser('limit');
    await addTeam('limit', 'limit');
    await insert('players', ...Array.from({ length: 14 }, (_, i) => ({ id: `limit-${i}`, team_id: 'limit', first_name: 'Nummer', last_name: `${i}` })));
    await insert('matchdays', { team_id: 'limit', title: 'Runde 1' });
    await insert('share_links', { team_id: 'limit', token: 'limit-a' }, { team_id: 'limit', token: 'limit-b' }, { team_id: 'limit', token: 'limit-alt', revoked_at: new Date() });
    await insert('set_pieces', { id: 'limit-ecke', team_id: 'limit', title: 'Ecke', category: 'offensive_corner_left' });
    const burst = async (path, body) => (await Promise.all(Array.from({ length: 5 }, () => request('limit', 'POST', `/teams/limit${path}`, body)))).map(r => r.status).sort();

    const player = { firstName: 'Ida', lastName: 'Muster' };
    assert.deepEqual(await burst('/players', player), [201, 403, 403, 403, 403]);
    assert.deepEqual(await burst('/matchdays', { title: 'Runde 2' }), [201, 403, 403, 403, 403]);
    const [{ id: matchdayId }] = (await pool.query("SELECT id FROM matchdays WHERE team_id = 'limit' LIMIT 1")).rows;
    assert.deepEqual(await burst('/matchdays', { title: 'Runde 3', copyFrom: { matchdayId, setPieceIds: [] } }), [403, 403, 403, 403, 403], 'a copy counts like any matchday');
    assert.deepEqual(await burst('/share-links', {}), [201, 403, 403, 403, 403]);
    assert.deepEqual(await burst('/set-pieces/limit-ecke/clone'), [201, 201, 403, 403, 403]);
    await pool.query("DELETE FROM set_pieces WHERE team_id = 'limit' AND id <> 'limit-ecke'");
    assert.deepEqual(await burst('/set-pieces', { title: 'Freistoss', category: 'offensive_corner_left' }), [201, 201, 403, 403, 403]);
    assert.deepEqual((await request('limit', 'POST', '/teams/limit/players', player)).body,
      { error: 'Plan limit reached', limit: 15, current: 15, tier: 'free', entityType: 'players' });
    assert.equal(log.mock.callCount(), 0, 'every request is answered exactly once');
  });

  await t.test('a member with the player role sees no coach data', async () => {
    for (const id of ['chef', 'kicker']) await addUser(id);
    await addTeam('rolle', 'chef', 'team');
    await pool.query("UPDATE teams SET stripe_customer_id = 'cus_fiktiv', stripe_subscription_id = 'sub_fiktiv', stripe_subscription_status = 'active' WHERE id = 'rolle'");
    await insert('memberships', { user_id: 'kicker', team_id: 'rolle', role: 'player' });
    await insert('players', { id: 'jon', team_id: 'rolle', first_name: 'Jon', last_name: 'Muster', notes: 'Nur für Trainer' });
    await insert('matchdays', { id: 'runde', team_id: 'rolle', title: 'Runde 1', notes: 'Nur für Trainer', squad: { starters: ['jon'], bench: [] } });
    const get = (user, path) => request(user, 'GET', `/teams${path}`);

    for (const path of ['/rolle/players', '/rolle/players/jon', '/rolle/members']) {
      assert.equal((await get('kicker', path)).status, 403, path);
      assert.equal((await get('chef', path)).status, 200, path);
    }
    for (const path of ['/rolle/matchdays', '/rolle/matchdays/runde']) {
      const [seen] = [(await get('kicker', path)).body].flat(), [full] = [(await get('chef', path)).body].flat();
      assert.deepEqual([seen.title, seen.notes, seen.squad], ['Runde 1', null, null], path);
      assert.deepEqual([full.notes, full.squad.starters], ['Nur für Trainer', ['jon']], path);
    }
    for (const path of ['', '/rolle']) {
      const [seen] = [(await get('kicker', path)).body].flat(), [full] = [(await get('chef', path)).body].flat();
      assert.equal(seen.name, 'FC rolle');
      assert.deepEqual(Object.keys(seen).filter(key => key.startsWith('stripe')), [], path);
      assert.equal(full.stripeCustomerId, 'cus_fiktiv');
    }
  });

  await t.test('a player sees only the own opponent, only in defence and only through the link of that matchday', async () => {
    for (const id of ['deckung', 'deckung-spieler']) await addUser(id);
    await addTeam('deckung', 'deckung', 'team');
    await insert('memberships', { user_id: 'deckung-spieler', team_id: 'deckung', role: 'player' });
    await insert('players', ...['ina', 'jo'].map(id => ({ id, team_id: 'deckung', first_name: id, last_name: 'Muster' })));
    for (const [id, category] of [['d-wehr', 'defensive_corner_left'], ['d-ecke', 'offensive_corner_left']]) {
      await insert('set_pieces', { id, team_id: 'deckung', title: id, category, status: 'ready', board_data: { annotations: [] } });
      await insert('set_piece_roles', { id: `${id}-1`, set_piece_id: id, name: 'Eins' }, { id: `${id}-2`, set_piece_id: id, name: 'Zwei' });
      await insert('role_assignments', { role_id: `${id}-1`, player_id: 'ina' }, { role_id: `${id}-2`, player_id: 'jo' });
    }
    await insert('matchdays', { id: 'd-heute', team_id: 'deckung', title: 'Heute' }, { id: 'd-spaeter', team_id: 'deckung', title: 'Später' });
    for (const matchday of ['d-heute', 'd-spaeter']) for (const id of ['d-wehr', 'd-ecke']) await insert('matchday_set_pieces', { matchday_id: matchday, set_piece_id: id });
    await insert('share_links', { team_id: 'deckung', token: 'd-heute', matchday_scope: 'd-heute' }, { team_id: 'deckung', token: 'd-spaeter', matchday_scope: 'd-spaeter' }, { team_id: 'deckung', token: 'd-team' });

    const save = marking => request('deckung', 'PATCH', '/teams/deckung/matchdays/d-heute', { squad: { starters: ['ina', 'jo'], bench: [], marking } });
    for (const wrong of [[{ playerId: 'ina', number: 0 }], [{ playerId: 'ina', number: 100 }], [{ playerId: 'ina', number: 9, hint: 'x'.repeat(61) }]]) assert.equal((await save(wrong)).status, 400);
    const marking = [{ playerId: 'ina', number: 9, hint: 'kopfballstark' }, { playerId: 'jo', number: 4 }];
    assert.deepEqual((await save(marking)).body.squad.marking, marking);

    const seen = async (token, player) => Object.fromEntries((await request(null, 'GET', `/p/${token}/player/${player}`)).body.setPieces.map(piece => [piece.id, piece.marking]));
    assert.deepEqual(await seen('d-heute', 'ina'), { 'd-wehr': { number: 9, hint: 'kopfballstark' }, 'd-ecke': null });
    assert.deepEqual(await seen('d-heute', 'jo'), { 'd-wehr': { number: 4 }, 'd-ecke': null });
    for (const token of ['d-spaeter', 'd-team']) assert.deepEqual(await seen(token, 'ina'), { 'd-wehr': null, 'd-ecke': null }, token);
    assert.ok(!JSON.stringify((await request(null, 'GET', '/p/d-heute')).body).includes('kopfballstark'), 'the team view shows no opponents');
    assert.ok(!JSON.stringify((await request(null, 'GET', '/p/d-heute/player/jo')).body).includes('kopfballstark'), 'nobody sees the opponent of others');
    assert.equal((await request('deckung-spieler', 'GET', '/teams/deckung/matchdays/d-heute')).body.squad, null);
  });

  await t.test('complimentary Solo Coach by email starts once the address is confirmed', async () => {
    process.env.SETPIECE_COMPLIMENTARY_SOLO_EMAILS = 'gratis@example.invalid';
    try {
      await addUser('gratis', { email_verified: false });
      await addTeam('gratis', 'gratis');
      const tier = async () => (await request('gratis', 'GET', '/teams/gratis')).body.effectiveTier;
      assert.equal(await tier(), 'free');
      await insert('password_reset_tokens', { user_id: 'gratis', token: 'gratis', expires_at: new Date(Date.now() + 60_000) });
      assert.equal((await request(null, 'POST', '/auth/reset-password', { token: 'gratis', password: 'synthetic-password' })).status, 200);
      await insert('sessions', { sid: 'test-gratis', sess: { user: { id: 'gratis' } }, expire: new Date(Date.now() + 600_000) });
      assert.equal(await tier(), 'solo_coach', 'a reset link proves the address as well');
    } finally { delete process.env.SETPIECE_COMPLIMENTARY_SOLO_EMAILS; }
  });

  await t.test('a new password also ends connected AI apps, with or without the MCP tables', async () => {
    const later = new Date(Date.now() + 600_000);
    for (const id of ['reset', 'andere']) {
      await addUser(id);
      await addTeam(id, id, 'team');
      await insert('team_mcp_connections', { id, team_id: id });
      await insert('mcp_authorization_codes', { hash: id, connection_id: id, user_id: id, client_id: 'app', resource: 'https://setpiece.example.test/mcp', scopes: ['drafts:write'], redirect_uri: 'https://app.example.test', challenge: 'x', expires_at: later });
      await insert('mcp_grants', { access_hash: id, refresh_hash: id, connection_id: id, user_id: id, client_id: 'app', resource: 'https://setpiece.example.test/mcp', scopes: ['drafts:write'], access_expires_at: later, refresh_expires_at: later });
      await insert('password_reset_tokens', { user_id: id, token: id, expires_at: later });
    }
    const reset = token => request(null, 'POST', '/auth/reset-password', { token, password: 'synthetic-password' });
    const users = async table => (await pool.query(`SELECT user_id FROM ${table}`)).rows.map(row => row.user_id);
    assert.equal((await reset('reset')).status, 200);
    assert.deepEqual([await users('mcp_grants'), await users('mcp_authorization_codes')], [['andere'], ['andere']]);

    await pool.query('ALTER TABLE mcp_authorization_codes RENAME TO mcp_fehlt');
    assert.equal((await reset('andere')).status, 200, 'a server without the MCP migration can still reset passwords');
    await pool.query('ALTER TABLE mcp_fehlt RENAME TO mcp_authorization_codes');
    const { rows: [account] } = await pool.query("SELECT password_hash IS NOT NULL AS saved, (SELECT count(*)::int FROM sessions WHERE sid = 'test-andere') AS sessions FROM users WHERE id = 'andere'");
    assert.deepEqual(account, { saved: true, sessions: 0 });

    // An app redeems its code (deletes it, stores the grant) while the password is being reset.
    await insert('password_reset_tokens', { user_id: 'andere', token: 'gleichzeitig', expires_at: later });
    const app = await pool.connect();
    const { rows: [{ pid }] } = await app.query('SELECT pg_backend_pid() AS pid');
    await app.query('BEGIN');
    await app.query('DELETE FROM mcp_authorization_codes');
    let answered = false;
    const answer = reset('gleichzeitig').finally(() => { answered = true; });
    while (!answered && !(await pool.query('SELECT pid FROM pg_stat_activity WHERE $1 = ANY(pg_blocking_pids(pid))', [pid])).rowCount) await wait(20);
    try {
      await app.query(`INSERT INTO mcp_grants (access_hash, refresh_hash, connection_id, user_id, client_id, resource, scopes, access_expires_at, refresh_expires_at)
        VALUES ('neu', 'neu', 'andere', 'andere', 'app', 'https://setpiece.example.test/mcp', '{}', $1, $1)`, [later]);
    } finally {
      await app.query('COMMIT');
      app.release();
    }
    assert.equal((await answer).status, 200);
    assert.deepEqual(await users('mcp_grants'), [], 'the access redeemed meanwhile ends as well');
  });
});

test('a connection closed by PostgreSQL does not stop the server', { skip: !connectionString }, async t => {
  process.env.DATABASE_URL = connectionString;
  const { db, pool } = await loadDbRouter(new URL('../../../lib/db/src/index.ts', import.meta.url));
  const admin = await pool.connect();
  // Released here, or closing the pool waits forever after a failure.
  t.after(() => { admin.release(); return pool.end(); });
  const log = t.mock.method(console, 'error', () => {});
  const close = async ({ rows: [{ pid }] }) => { await admin.query('SELECT pg_terminate_backend($1)', [pid]); await wait(100); };

  await close(await pool.query('SELECT pg_backend_pid() AS pid'));
  await assert.rejects(db.transaction(async tx => {
    await close(await tx.execute('SELECT pg_backend_pid() AS pid'));
    await tx.execute('SELECT 1');
  }));
  assert.deepEqual((await pool.query('SELECT 1 AS ok')).rows, [{ ok: 1 }], 'the next query gets a new connection');
  assert.ok(log.mock.callCount() >= 2);
});
