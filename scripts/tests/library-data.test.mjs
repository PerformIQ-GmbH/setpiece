import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src');
const ts = createRequire(import.meta.url)('typescript');
const cache = {};
// library-data.ts imports sibling .ts files without extension (tsx style), so load them like the app does.
function load(name) {
  if (cache[name]) return cache[name];
  const out = ts.transpileModule(fs.readFileSync(path.join(dir, `${name}.ts`), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(out, { URL, module, exports: module.exports, require: (n) => load(n.replace('./', '')) });
  return (cache[name] = module.exports);
}
// Objects from the vm context have another prototype; compare plain JSON copies.
const plain = (value) => JSON.parse(JSON.stringify(value));
const LIBRARY = plain(load('library-data').LIBRARY);
const SPECS = plain(load('library-specs').SPECS);

test('every template has a drawing whose roles, steps and positions are consistent', () => {
  assert.ok(LIBRARY.length >= 29);
  assert.deepEqual(Object.keys(SPECS).filter((slug) => !LIBRARY.some((e) => e.slug === slug)), [], 'drawings without template');
  for (const e of LIBRARY) {
    const ids = e.defaultRoles.map((r) => r.id);
    assert.equal(new Set(ids).size, ids.length, `${e.slug}: role ids unique`);
    const [variant] = e.boardData.variants;
    const stepIds = variant.steps.map((s) => s.id);
    assert.ok(stepIds.length >= 2, `${e.slug}: at least two steps`);
    assert.ok(variant.annotations.length >= 2, `${e.slug}: has runs or passes`);
    for (const a of variant.annotations) {
      assert.ok(stepIds.includes(a.stepId), `${e.slug}: annotation step`);
      if (a.linkedRoleId) assert.ok(ids.includes(a.linkedRoleId), `${e.slug}: run belongs to a role`);
      assert.ok(a.points.every((p) => p.x >= 0 && p.x <= 100 && p.y >= 0 && p.y <= 100), `${e.slug}: points on the pitch`);
    }
    for (const id of stepIds) assert.deepEqual(Object.keys(variant.stepPositions[id]).sort(), [...ids].sort(), `${e.slug}: every role placed in ${id}`);
    for (const r of e.defaultRoles) assert.deepEqual(variant.stepPositions[stepIds[0]][r.id], r.startPosition, `${e.slug}: ${r.name} starts where the role says`);
    assert.ok(variant.entities.some((x) => x.type === 'ball'), `${e.slug}: ball`);
  }
});

const LEVELS = ['easy', 'medium', 'hard'];
const AGAINST = ['zone', 'man', 'hybrid', 'deep', 'high', 'wall', 'unset'];

test('every template has a complete, honest profile (filters, pros, cons, tip, basis, sources)', () => {
  const slugs = LIBRARY.map((e) => e.slug);
  const PROFILES = plain(load('library-profiles').PROFILES);
  assert.deepEqual(Object.keys(PROFILES).filter((slug) => !slugs.includes(slug)), [], 'profiles without template');
  for (const e of LIBRARY) {
    const p = e.profile;
    assert.ok(p, `${e.slug}: profile`);
    assert.ok(LEVELS.includes(p.level), `${e.slug}: level`);
    assert.ok(Array.isArray(p.against) && p.against.every((a) => AGAINST.includes(a)), `${e.slug}: against values`);
    assert.equal(typeof p.juniors, 'boolean', `${e.slug}: juniors`);
    assert.equal(typeof p.needsHeader, 'boolean', `${e.slug}: needsHeader`);
    assert.ok(p.effort.length >= 5 && p.effort.length <= 60, `${e.slug}: effort`);
    assert.ok(p.pros.length >= 2 && p.pros.length <= 4, `${e.slug}: 2 to 4 pros`);
    assert.ok(p.cons.length >= 2 && p.cons.length <= 3, `${e.slug}: 2 to 3 cons`);
    for (const line of [...p.pros, ...p.cons]) assert.ok(line.length >= 15 && line.length <= 170, `${e.slug}: line length «${line}»`);
    assert.ok(p.tip.length >= 15 && p.tip.length <= 200, `${e.slug}: tip`);
    assert.ok(['research', 'ai'].includes(p.basis), `${e.slug}: basis`);
    if (p.basis === 'research') assert.ok(p.sources?.length >= 1, `${e.slug}: research needs sources`);
    for (const src of p.sources ?? []) assert.ok(src.label && /^https:\/\//.test(src.url), `${e.slug}: source url`);
    // Level must agree with the «Niveau:» sentence in the description.
    const stated = /Niveau: (einfach|mittel|anspruchsvoll)/.exec(e.description ?? '')?.[1];
    if (stated) assert.equal(p.level, { einfach: 'easy', mittel: 'medium', anspruchsvoll: 'hard' }[stated], `${e.slug}: level matches description`);
    // Honesty: no promises of goals.
    assert.ok(![...p.pros, ...p.cons, p.tip].some((t) => /garantier|sicher(es)? Tor|führt immer/i.test(t)), `${e.slug}: no guarantees`);
    // Attacking corners and free kicks say against whom they are meant.
    if (/^(offensive_corner|direct_free_kick|indirect_free_kick)/.test(e.category)) assert.ok(p.against.length >= 1, `${e.slug}: against`);
  }
});

const NEW_SLUGS = ['corner-left-carry-cross', 'corner-man-free-run', 'corner-man-cross-run', 'corner-mixed-zone-gap', 'corner-short-feint', 'corner-def-mixed',
  'freistoss-zwei-am-ball-fluegel', 'corner-edge-cluster', 'corner-short-edge-cross', 'kickoff-outside-runner', 'kickoff-inside-run'];
const metres = (e, p) => [(p.x * 68) / 100, (p.y * (['throw_in', 'kickoff'].some((k) => e.category.endsWith(k)) ? 105 : 52.5)) / 100];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

test('slugs and titles are unique, the clip templates are present with texts', () => {
  assert.equal(new Set(LIBRARY.map((e) => e.slug)).size, LIBRARY.length, 'slugs unique');
  assert.equal(new Set(LIBRARY.map((e) => e.title)).size, LIBRARY.length, 'titles unique');
  assert.ok(LIBRARY.length >= 39);
  for (const slug of NEW_SLUGS) {
    const e = LIBRARY.find((x) => x.slug === slug);
    assert.ok(e, `${slug} exists`);
    assert.ok(e.title && e.description?.length > 60 && e.coachingNote?.length > 60, `${slug}: texts`);
    assert.match(e.description, /Trainingsclip/, `${slug}: names its clip origin`);
    assert.match(e.coachingNote, /Rückmeldung nach dem Training/, `${slug}: feedback line`);
    assert.equal(e.profile.basis, 'ai', `${slug}: clip-derived, no research claim`);
    const ids = e.boardData.variants[0].steps.length;
    assert.ok(ids >= 4, `${slug}: at least four steps`);
  }
});

test('the two Anstoss templates use the kickoff category, not Einwurf', () => {
  for (const slug of ['kickoff-outside-runner', 'kickoff-inside-run']) {
    const e = LIBRARY.find((x) => x.slug === slug);
    assert.equal(e.category, 'kickoff', slug);
    assert.match(e.title, /^Anstoss: /, `${slug}: title keeps the prefix`);
    assert.doesNotMatch(e.description, /technisch bei den Einwürfen|keine eigene Anstoss-Kategorie/, `${slug}: outdated workaround note removed`);
  }
  assert.deepEqual(LIBRARY.filter((e) => e.category === 'kickoff').map((e) => e.slug).sort(), ['kickoff-inside-run', 'kickoff-outside-runner']);
});

test('free kicks keep the wall at least 9.15 m from the ball', () => {
  for (const e of LIBRARY.filter((x) => x.category.includes('free_kick'))) {
    const v = e.boardData.variants[0];
    const ball = metres(e, v.entityStepPositions.s1['ball-1']);
    for (const [id, p] of Object.entries(v.entityStepPositions.s1)) if (id.startsWith('opp-')) assert.ok(dist(metres(e, p), ball) >= 9.15, `${e.slug}: ${id} only ${dist(metres(e, p), ball).toFixed(1)} m from the ball`);
  }
});

test('clip templates: markers apart, runs chain, passes start at the ball holder and end at a player or the goal', () => {
  for (const slug of NEW_SLUGS) {
    const e = LIBRARY.find((x) => x.slug === slug);
    const full = ['throw_in', 'kickoff'].some((k) => e.category.endsWith(k));
    const v = e.boardData.variants[0];
    const ids = e.defaultRoles.map((r) => r.id);
    const roleAt = (step) => ids.map((id) => metres(e, v.stepPositions[step][id]));
    for (const s of v.steps) {
      const marks = [...roleAt(s.id).map((p) => ['role', p]), ...Object.entries(v.entityStepPositions[s.id]).filter(([id]) => id !== 'ball-1').map(([id, p]) => [id, metres(e, p)])];
      for (let i = 0; i < marks.length; i++) for (let j = i + 1; j < marks.length; j++) {
        const wall = e.category.includes('free_kick') && marks[i][0].startsWith('opp-') && marks[j][0].startsWith('opp-'); // Mauer steht Schulter an Schulter
        assert.ok(dist(marks[i][1], marks[j][1]) >= (wall ? 1.5 : full ? 2.5 : 2), `${slug} ${s.id}: two markers on top of each other`);
      }
    }
    const defensive = e.category.startsWith('defensive');
    v.annotations.forEach((a) => {
      const i = v.steps.findIndex((s) => s.id === a.stepId);
      const first = metres(e, a.points[0]), last = metres(e, a.points.at(-1));
      if (a.type.includes('run')) {
        assert.equal(a.points.length, 2, `${slug}: run without detours`);
        assert.ok(dist(first, metres(e, v.stepPositions[a.stepId][a.linkedRoleId])) < 0.2, `${slug}: run starts at its player`);
        if (v.steps[i + 1]) assert.ok(dist(last, metres(e, v.stepPositions[v.steps[i + 1].id][a.linkedRoleId])) < 0.2, `${slug}: run ends where the next step starts`);
      } else {
        if (!defensive) assert.ok(roleAt(a.stepId).some((p) => dist(p, first) <= (full ? 3 : 2.5)), `${slug}: pass starts at a player`);
        const goal = last[1] < 1 && last[0] > 30.3 && last[0] < 37.7;
        const next = v.steps[i + 1] ? roleAt(v.steps[i + 1].id) : v.annotations.filter((q) => q.stepId === a.stepId && q.linkedRoleId).map((q) => metres(e, q.points.at(-1)));
        assert.ok(goal || next.some((p) => dist(p, last) <= 1), `${slug}: pass ends at a player or in the goal`);
      }
    });
    if (full) { // Anstoss: Gegner in ihrer Hälfte und ≥ 9,15 m vom Ball, Angreifer in der eigenen Hälfte
      const ball = metres(e, v.entityStepPositions.s1['ball-1']);
      for (const [id, p] of Object.entries(v.entityStepPositions.s1)) if (id.startsWith('opp-')) { const m = metres(e, p); assert.ok(m[1] <= 52.5 && dist(m, ball) >= 9.15, `${slug}: ${id} illegal at kick-off`); }
      for (const p of roleAt('s1')) assert.ok(p[1] >= 52.5, `${slug}: attacker in the opponent half at kick-off`);
    }
  }
});

test('November goal clips map one-to-one to playable templates with continuous ball paths', () => {
  const batch = LIBRARY.filter(e => e.slug.startsWith('2611-') && !e.category.startsWith('defensive_'));
  const { standardtore2611Media } = load('library-standardtore-2611');
  const base = new URL('https://example.test/');
  assert.equal(batch.length, 13);
  assert.equal(batch.filter(e => e.category.includes('corner')).length, 9);
  assert.equal(batch.filter(e => e.profile.needsHeader).length, 9);
  const clipNumbers = new Set();
  for (const e of batch) {
    const [clip] = standardtore2611Media(e.slug, base);
    const number = e.description.match(/^Referenzszene ([0-9]{2})\./)?.[1];
    assert.ok(number, e.slug);
    clipNumbers.add(number);
    assert.match(clip.videoId, new RegExp(`^clips/2611/${number}-${e.slug.slice(5)}-[0-9a-f]{10}\\.mp4$`));
    assert.equal(clip.url, base.href + clip.videoId);
    assert.equal(standardtore2611Media(e.slug), undefined);

    const [variant] = e.boardData.variants;
    assert.equal(Object.keys(variant.roleTasks).length, e.defaultRoles.length, e.slug);
    const passes = variant.annotations.filter(a => a.snappedStartRef === 'ball-1');
    assert.equal(new Set(passes.map(a => a.stepId)).size, passes.length, e.slug);
    for (const pass of passes) {
      const step = variant.steps.findIndex(s => s.id === pass.stepId);
      assert.deepEqual(pass.points[0], variant.entityStepPositions[pass.stepId]['ball-1'], e.slug);
      const next = variant.steps[step + 1];
      if (next) assert.deepEqual(pass.points.at(-1), variant.entityStepPositions[next.id]['ball-1'], e.slug);
    }
    const goal = passes.at(-1).points.at(-1);
    assert.ok(goal.y < 1 && goal.x >= 44.6 && goal.x <= 55.4, e.slug);
  }
  assert.deepEqual([...clipNumbers].sort(), Array.from({ length: 13 }, (_, i) => String(i + 1).padStart(2, '0')));
  assert.equal(standardtore2611Media('near-post-flick', base), undefined);
});

test('defensive corner templates keep direct and short assignments selectable and import six dated clips', () => {
  const batch = LIBRARY.filter(e => e.slug.startsWith('2611-def-'));
  const { defensiveCorners2611Media } = load('library-defensive-corners-2611');
  const base = new URL('https://example.test/');
  assert.equal(batch.length, 3);
  const files = [];
  for (const e of batch) {
    const ids = e.defaultRoles.map(role => role.id);
    assert.equal(ids.length, 10, e.slug);
    assert.deepEqual(e.boardData.requiredVariantIds, ['v1', 'kurz']);
    const [direct, short] = e.boardData.variants;
    assert.deepEqual([direct.id, short.id], ['v1', 'kurz']);
    assert.notEqual(direct.recognitionCue, short.recognitionCue);
    assert.notEqual(direct.roleTasks.r1.description, short.roleTasks.r1.description);
    assert.notDeepEqual(direct.stepPositions.s1.r1, short.stepPositions.s1.r1);
    for (const variant of [direct, short]) {
      assert.deepEqual(Object.keys(variant.roleTasks), ids);
      const attackers = variant.entities.filter(e => e.type === 'opponent');
      assert.deepEqual(attackers.map(e => e.label), attackers.map((_, i) => `A${i + 1}`));
      const ball = variant.entityStepPositions.s1['ball-1'];
      assert.deepEqual(ball, { x: e.category.endsWith('left') ? 0.7 : 99.3, y: 0.9 });
      assert.ok(Object.values(variant.stepPositions.s1).every(p => dist(metres(e, p), metres(e, ball)) >= 9.15), e.slug);
      const passes = variant.annotations.filter(a => a.snappedStartRef === 'ball-1');
      for (const pass of passes) {
        assert.deepEqual(pass.points[0], variant.entityStepPositions[pass.stepId]['ball-1'], e.slug);
        const next = variant.steps[variant.steps.findIndex(step => step.id === pass.stepId) + 1];
        if (next) assert.deepEqual(pass.points.at(-1), variant.entityStepPositions[next.id]['ball-1'], e.slug);
      }
    }
    assert.equal(defensiveCorners2611Media(e.slug), undefined);
    const clips = defensiveCorners2611Media(e.slug, base);
    assert.equal(clips.length, e.slug.includes('paris-fc') ? 4 : 1);
    for (const clip of clips) {
      assert.equal(clip.url, base.href + clip.videoId);
      assert.match(clip.videoId, /^clips\/2611-def\/0[1-6]-.+-[a-f0-9]{10}\.mp4$/);
      files.push(clip.videoId);
    }
  }
  assert.equal(new Set(files).size, 6);
  assert.equal(defensiveCorners2611Media('near-post-flick', base), undefined);
});

test('Batch imports require matching media and preserve legacy and admin rows', async () => {
  const prior = { slug: 'near-post-flick', title: 'Legacy choice', boardData: {} };
  const edited = { slug: '2611-def-psg-mischdeckung', title: 'Admin choice', boardData: { editedByAdminAt: 'fixture' } };
  let rows = new Map([[prior.slug, prior], [edited.slug, edited]]);
  let writes = 0;
  const db = {
    select: () => ({ from: async () => [...rows.values()] }),
    transaction: async callback => {
      const staged = new Map(rows);
      await callback({
        insert: () => ({ values: entry => ({ onConflictDoUpdate: async ({ set }) => {
          writes++;
          staged.set(entry.slug, staged.has(entry.slug) ? { ...staged.get(entry.slug), ...set } : entry);
        } }) }),
      });
      rows = staged;
    },
  };
  const command = ts.transpileModule(fs.readFileSync(path.join(dir, 'template-library.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const run = (argv, env = {}) => new Promise((resolve, reject) => {
    const mod = { exports: {} };
    vm.runInNewContext(command, {
      URL,
      module: mod, exports: mod.exports,
      require: name => name === '@workspace/db'
        ? { db, setPieceTemplatesTable: { slug: 'slug', boardData: 'boardData' } }
        : load(name.replace('./', '')),
      process: { argv, env, exit: code => code && reject(new Error('Import aborted')) || resolve() },
      console: { log() {}, error: reject },
    });
  });
  await run(['--2611']);
  assert.equal(writes, 0);
  await assert.rejects(run(['--2611', '--apply']), /beide Medien/);
  assert.equal(writes, 0);
  await run(['--2611', '--apply'], {
    SETPIECE_2611_MEDIA_BASE_URL: 'https://example.test/',
    SETPIECE_2611_DEF_MEDIA_BASE_URL: 'https://example.test/',
  });
  assert.equal(writes, 15);
  assert.equal(rows.size, 17);
  assert.equal(rows.get(prior.slug), prior);
  assert.equal(rows.get(edited.slug), edited);
  assert.equal([...rows.values()].filter(row => row.media?.length).length, 15);
  await run(['--1412']);
  await assert.rejects(run(['--1412', '--apply']), /SETPIECE_1412_MEDIA_BASE_URL/);
  await assert.rejects(run(['--1412', '--2611', '--apply']), /Nur eine Serie/);
  assert.equal(writes, 15);
  await run(['--1412', '--apply'], { SETPIECE_1412_MEDIA_BASE_URL: 'https://example.test/' });
  assert.equal(writes, 19);
  assert.equal(rows.size, 21);
  const key = 'ecke-angetippt-dribbling';
  await assert.rejects(run(['--slug=', '--apply']), /Genau eine/);
  await assert.rejects(run(['--slug=unbekannt', '--apply']), /nicht eindeutig/);
  await assert.rejects(run(['--slug=' + key, '--1412', '--apply']), /Genau eine/);
  await run(['--slug=' + key]);
  assert.equal(writes, 19);
  await run(['--slug=' + key, '--apply']);
  assert.equal(writes, 20);
  assert.equal(rows.get(key).title, 'Kurze Ecke mit Doppelpass');
  for (const row of rows.values()) if (row.slug.startsWith('1412-')) {
    assert.ok(row.media[0].url.startsWith('https://example.test/clips/1412/'));
  }
});

test('December clips have distinct media, continuous ball paths and a visible final position', () => {
  const { standardtore1412Media } = load('library-standardtore-1412');
  const batch = LIBRARY.filter(e => e.slug.startsWith('1412-'));
  assert.equal(batch.length, 4);
  const ids = new Set();
  for (const e of batch) {
    assert.equal(standardtore1412Media(e.slug), undefined);
    assert.equal(e.media.length, 1);
    assert.equal(e.media[0].url, 'https://storage.googleapis.com/setpiece-mediathek/' + e.media[0].videoId);
    const [clip] = standardtore1412Media(e.slug, new URL('https://example.test/'));
    assert.equal(clip.url, 'https://example.test/' + clip.videoId);
    assert.match(clip.videoId, /^clips\/1412\/0[1-4]-[a-f0-9]{10}\.mp4$/);
    ids.add(clip.videoId);
    const [v] = e.boardData.variants;
    const paths = v.annotations.filter(a => a.snappedStartRef === 'ball-1');
    assert.equal(paths.length, e.slug.includes('klaerung') ? 3 : 2);
    for (const a of paths) {
      const next = v.steps[v.steps.findIndex(s => s.id === a.stepId) + 1];
      assert.deepEqual(a.points[0], v.entityStepPositions[a.stepId]['ball-1']);
      assert.deepEqual(a.points.at(-1), v.entityStepPositions[next.id]['ball-1']);
    }
    const goal = v.entityStepPositions[v.steps.at(-1).id]['ball-1'];
    assert.ok(goal.y < 1 && goal.x >= 44.6 && goal.x <= 55.4);
  }
  assert.equal(ids.size, 4);
});

test('clip manifest links each original match sequence to its own matching board', () => {
  const { clips } = JSON.parse(fs.readFileSync(path.join(dir, '../clips/clips.json'), 'utf8'));
  for (const { id, template } of clips) {
    const linked = LIBRARY.filter(e => e.media?.some(clip => clip.videoId.startsWith('clips/' + id + '-')));
    assert.deepEqual(linked.map(e => e.slug), [template], id);
  }
  const board = slug => LIBRARY.find(e => e.slug === slug).boardData.variants[0];
  assert.match(board('freistoss-hochlegen-volley').steps[2].label, /hochlegen/);
  assert.match(board('kurze-ecke-neuer-winkel').steps.at(-1).label, /Flacher Abschluss/);
  assert.match(board('corner-left-carry-cross').steps[3].label, /mitnehmen/);
});

test('Bournemouth corner returns to the overlapping taker before the late heel finish', () => {
  const e = LIBRARY.find(entry => entry.slug === 'ecke-angetippt-dribbling');
  const [v] = e.boardData.variants;
  const passes = v.annotations.filter(a => a.type === 'pass_line');
  assert.deepEqual(passes.map(p => p.label), ['Kurzpass', 'Mitnahme', 'in den Lauf', 'flach quer', 'Hacke']);
  for (const [i, role] of ['r1', 'r2', 'r2', 'r1', 'r3'].entries()) {
    const pass = passes[i];
    assert.deepEqual(pass.points[0], v.stepPositions[pass.stepId][role]);
    assert.deepEqual(pass.points.at(-1), v.entityStepPositions[v.steps[i + 2].id]['ball-1']);
  }
  assert.ok(v.stepPositions.s5.r1.y < v.stepPositions.s5.r2.y);
  assert.ok(v.stepPositions.s5.r1.x < v.stepPositions.s5.r2.x);
  assert.deepEqual(v.stepPositions.s5.r3, v.stepPositions.s1.r3);
  assert.ok(v.stepPositions.s6.r3.y < v.stepPositions.s5.r3.y);
  assert.ok(v.entityStepPositions.s7['ball-1'].y < 1);
});
