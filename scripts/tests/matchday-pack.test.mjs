import test from 'node:test';
import assert from 'node:assert/strict';
import { describeShareError, isLinkValid, isReleased, releasedContent, resolvePrintLink } from '../../artifacts/setpiece/src/lib/matchdayPack.ts';
import { describeError } from '../../artifacts/setpiece/src/lib/apiErrors.ts';

const now = new Date('2026-12-21T12:00:00Z');
const link = (token, extra = {}) => ({ token, matchdayScope: 'match', playerScope: null, allowedSetPieceIds: null, expiresAt: null, revokedAt: null, ...extra });
const limitError = (entityType, limit) => Object.assign(new Error('HTTP 403'), { status: 403, data: { error: 'Plan limit reached', limit, current: limit, entityType } });
const headCoachError = Object.assign(new Error('HTTP 403'), { status: 403, data: { error: 'Head coach access required' } });

test('a set piece released for the matchday counts as ready; drafts and archived ones do not', () => {
  assert.deepEqual(['ready', 'active_matchday', 'draft', 'archived', undefined].map(isReleased), [true, true, false, false, false]);
});

test('printed material shows the released version like the player view, otherwise nothing', () => {
  const roles = [{ id: 'r1', name: 'Entwurf' }, { id: 'r2', name: 'Neu' }];
  const publishedContent = { title: 'Freigegeben', description: null, coachingNotes: 'Kurz', boardData: { steps: [] }, roles: [{ id: 'r1', name: 'Schütze' }, { id: 'gone', name: 'Gelöscht' }] };
  const piece = { title: 'Entwurf', description: 'Offen', coachingNotes: null, status: 'active_matchday', boardData: { schemaVersion: 2, variants: [{}], publishedContent } };
  assert.deepEqual(releasedContent(piece, roles), { title: 'Freigegeben', description: null, coachingNotes: 'Kurz', boardData: { steps: [] }, roles: [{ id: 'r1', name: 'Schütze' }] });
  assert.equal(releasedContent({ ...piece, status: 'draft' }, roles), null);
  assert.equal(releasedContent({ ...piece, boardData: { schemaVersion: 2, variants: [{}] } }, roles), null);
  const older = { ...piece, status: 'ready', boardData: { annotations: [] } };
  assert.deepEqual(releasedContent(older, roles), { title: 'Entwurf', description: 'Offen', coachingNotes: null, boardData: { annotations: [] }, roles });
});

test('revoked and expired links are not valid', () => {
  assert.equal(isLinkValid(link('a'), now), true);
  assert.equal(isLinkValid(link('a', { expiresAt: '2026-12-21T13:00:00Z' }), now), true);
  assert.equal(isLinkValid(link('a', { expiresAt: '2026-12-21T11:00:00Z' }), now), false);
  assert.equal(isLinkValid(link('a', { revokedAt: '2026-12-20T11:00:00Z' }), now), false);
});

test('printing reuses the permanent team link of this matchday and creates one only if there is none', async () => {
  let created = 0;
  const create = async () => { created += 1; return { token: 'new' }; };
  const unusable = [
    link('other-match', { matchdayScope: 'other' }), link('whole-team', { matchdayScope: null }), link('one-player', { playerScope: ['p1'] }),
    link('some-pieces', { allowedSetPieceIds: ['s1'] }), link('revoked', { revokedAt: '2026-12-20T11:00:00Z' }), link('expired', { expiresAt: '2026-12-21T11:00:00Z' }),
  ];
  assert.deepEqual(await resolvePrintLink([...unusable, link('short', { expiresAt: '2026-12-21T13:00:00Z' }), link('permanent')], 'match', create, now), { token: 'permanent', expiresAt: null });
  assert.equal(created, 0);
  assert.deepEqual(await resolvePrintLink(unusable, 'match', create, now), { token: 'new', expiresAt: null });
  assert.equal(created, 1);
});

test('if no link can be created, the longest valid temporary link is used with its expiry, otherwise the error surfaces', async () => {
  for (const error of [limitError('share_links', 5), headCoachError]) {
    const create = async () => { throw error; };
    const temporary = [link('1h', { expiresAt: '2026-12-21T13:00:00Z' }), link('1w', { expiresAt: '2026-12-28T12:00:00Z' })];
    assert.deepEqual(await resolvePrintLink(temporary, 'match', create, now), { token: '1w', expiresAt: '2026-12-28T12:00:00Z' });
    await assert.rejects(resolvePrintLink([], 'match', create, now), error);
  }
});

test('messages separate plan limit, missing head coach rights, sign-out and connection errors', () => {
  assert.match(describeShareError(limitError('share_links', 3)), /höchstens 3 Spielerlinks.*Preise/);
  assert.match(describeShareError(headCoachError), /nur der Cheftrainer/);
  assert.match(describeShareError(new TypeError('Failed to fetch')), /Verbindung/);
  assert.match(describeError(limitError('matchdays', 2), 'Fallback'), /höchstens 2 Spieltage/);
  assert.match(describeError(limitError('players', 15), 'Fallback'), /höchstens 15 Spieler\./);
  assert.match(describeError({ status: 401 }, 'Fallback'), /abgemeldet/);
  assert.equal(describeError(headCoachError, 'Fallback'), 'Fallback');
});
