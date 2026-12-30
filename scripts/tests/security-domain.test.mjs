import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import * as variantContent from "../../artifacts/api-server/src/lib/variantContent.ts";
import * as quizLib from "../../artifacts/api-server/src/lib/quiz.ts";
import * as videoClip from "../../artifacts/api-server/src/lib/videoClip.ts";
import * as platformAdmin from "../../artifacts/api-server/src/lib/platformAdmin.ts";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const require = createRequire(path.join(root, "artifacts/api-server/package.json"));
const ts = createRequire(import.meta.url)("typescript");
const schema = Object.fromEntries(Object.entries({
  usersTable: ["id", "email", "emailVerified", "passwordHash"], sessionsTable: ["sid", "sess", "expire"],
  passwordResetTokensTable: ["id", "userId", "token", "usedAt", "expiresAt"], emailVerificationTokensTable: ["id", "userId", "usedAt"],
  setPieceTemplatesTable: ["id", "slug"],
  playersTable: ["id", "teamId", "firstName", "lastName"],
  playerJoinKeysTable: ["playerId", "keyHash"],
  teamInvitesTable: ["id", "teamId", "token", "useCount", "maxUses", "expiresAt", "revokedAt"],
  teamsTable: ["id", "name", "clubName", "logoUrl", "tier"],
  setPiecesTable: ["id", "teamId", "status", "createdAt"],
  membershipsTable: ["userId", "teamId", "role"], setPieceCollectionsTable: ["id", "teamId"],
  setPieceRolesTable: ["id", "setPieceId", "createdAt", "updatedAt"],
  roleAssignmentsTable: ["roleId", "playerId", "backupPlayerId"], quizAttemptsTable: ["id", "playerId", "setPieceId", "roleId"], auditEventsTable: ["id"],
  playerReadinessTable: ["id", "playerId", "setPieceId"], matchdaysTable: ["id", "teamId", "squad"], matchdaySetPiecesTable: ["matchdayId", "setPieceId"],
  shareLinksTable: ["id", "teamId", "token", "matchdayScope", "expiresAt", "revokedAt"],
  mcpAuthorizationCodesTable: ["userId"], mcpGrantsTable: ["userId"],
}).map(([name, columns]) => [name, { name, ...Object.fromEntries(columns.map((column) => [column, { table: name, column }])) }]));
const orm = {
  eq: (a, b) => ({ op: "eq", a, b }), gt: (a, b) => ({ op: "gt", a, b }),
  isNull: (a) => ({ op: "null", a }), and: (...items) => ({ op: "and", items }), or: (...items) => ({ op: "or", items }),
  inArray: (a, b) => ({ op: "in", a, b }), sql: (strings, ...values) => ({ op: strings[1] === " + 1" ? "increment" : "sessionUser", values }),
};
const value = (row, column) => column?.table ? row[column.table]?.[column.column] : column;
function matches(row, condition) {
  if (!condition) return true;
  if (condition.op === "and") return condition.items.every((item) => matches(row, item));
  if (condition.op === "or") return condition.items.some((item) => matches(row, item));
  if (condition.op === "eq") return value(row, condition.a) === value(row, condition.b);
  if (condition.op === "gt") return value(row, condition.a) > value(row, condition.b);
  if (condition.op === "null") return value(row, condition.a) == null;
  if (condition.op === "in") return condition.b.includes(value(row, condition.a));
  if (condition.op === "sessionUser") return value(row, condition.values[0])?.user?.id === condition.values[1];
  throw new Error(`Unexpected condition ${condition.op}`);
}
const tableName = table => table.name?.table ?? table.name;
const project = (row, shape, table) => shape
  ? Object.fromEntries(Object.entries(shape).map(([key, column]) => [key, value(row, column)]))
  : { ...row[tableName(table)] };

function database(initial = {}) {
  const data = Object.fromEntries(Object.keys(schema).map((name) => [name, structuredClone(initial[name] ?? [])]));
  let transactionTail = Promise.resolve();
  const db = { data, calls: [], failDelete: false,
    select(shape) {
      return { from(table) {
        let rows = data[tableName(table)].map((record) => ({ [tableName(table)]: record }));
        const query = {
          // `await db.select().from(table)` without where, as drizzle allows.
          then: (resolve, reject) => query.where(undefined).then(resolve, reject),
          innerJoin(join, condition) {
            rows = rows.flatMap((row) => data[tableName(join)].map((record) => ({ ...row, [tableName(join)]: record }))).filter((row) => matches(row, condition));
            return query;
          },
          where(condition) {
            const run = async () => {
              db.calls.push({ action: "select", table: tableName(table) });
              return rows.filter((row) => matches(row, condition)).map((row) => project(row, shape, table));
            };
            return { then: (...args) => run().then(...args), orderBy() { return this; }, for: async (mode) => {
              db.calls.push({ action: "lock", table: tableName(table), mode });
              return run();
            } };
          },
        };
        return query;
      } };
    },
    update(table) { return { set(patch) { return { where(condition) {
      let result;
      const run = () => {
        if (result) return result;
        db.calls.push({ action: "update", table: tableName(table) });
        result = data[tableName(table)].filter((record) => matches({ [tableName(table)]: record }, condition));
        result.forEach((record) => {
          for (const [key, val] of Object.entries(patch)) {
            record[key] = val?.op === "increment" ? record[key] + 1 : val;
          }
        });
        return result;
      };
      return { returning: async (shape) => run().map((record) => project({ [tableName(table)]: record }, shape, table)), then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject) };
    } }; } }; },
    insert(table) { return { values(record) {
      let result;
      const run = (conflict) => {
        if (result) return result;
        db.calls.push({ action: "insert", table: tableName(table) });
        const columns = conflict && (Array.isArray(conflict.target) ? conflict.target : [conflict.target]);
        const existing = columns && data[tableName(table)].find((candidate) => columns.every((column) => candidate[column.column] === record[column.column]));
        if (existing) {
          if (conflict.nothing) result = [];
          else { Object.assign(existing, conflict.set); result = [existing]; }
        }
        else { result = [{ id: `test-${data[tableName(table)].length}`, ...record }]; data[tableName(table)].push(...result); }
        return result;
      };
      return { returning: async () => run(), onConflictDoUpdate: async (conflict) => run(conflict),
        onConflictDoNothing: (conflict) => ({ returning: async () => run({ ...conflict, nothing: true }) }),
        then: (resolve, reject) => Promise.resolve().then(() => run()).then(resolve, reject) };
    } }; },
    delete(table) { return { where(condition) {
      const run = async () => {
        if (db.failDelete) throw new Error("synthetic delete failure");
        db.calls.push({ action: "delete", table: tableName(table) });
        const deleted = data[tableName(table)].filter((record) => matches({ [tableName(table)]: record }, condition));
        data[tableName(table)] = data[tableName(table)].filter((record) => !deleted.includes(record));
        return deleted;
      };
      return { returning: run, then: (resolve, reject) => run().then(resolve, reject) };
    } }; },
    async transaction(callback) {
      const previous = transactionTail;
      let unlock;
      transactionTail = new Promise((resolve) => { unlock = resolve; });
      await previous;
      await db.beforeTransaction?.();
      const before = structuredClone(data);
      // Eine Transaktion in der Transaktion wartet nicht auf die äussere.
      const tx = { ...db, transaction: (inner) => inner(tx) };
      try { return await callback(tx); } catch (error) { Object.assign(data, before); throw error; }
      finally { unlock(); }
    },
  };
  return db;
}
function load(relative, mocks, clock = Date, globals = {}) {
  const filename = path.join(root, relative);
  const compiled = ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(compiled, { module, exports: module.exports, Buffer, URLSearchParams, Date: clock, ...globals,
    require: (name) => {
      if (name in mocks) return mocks[name];
      throw new Error(`Unmocked import forbidden (no DB/network access): ${name}`);
    },
  }, { filename });
  return module.exports;
}
const rateLimit = (clock = Date) => load("artifacts/api-server/src/lib/rateLimit.ts", {}, clock);
function harness() {
  const routes = {};
  return { routes, express: { Router: () => Object.fromEntries(["get", "post", "patch", "put", "delete"].map(method => [method, (url, handler) => { routes[`${method.toUpperCase()} ${url}`] = handler; }])) } };
}
function response() {
  return { statusCode: 200, headers: {}, cookies: [], cleared: [],
    status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; },
    sendStatus(code) { this.statusCode = code; return this; },
    setHeader(name, val) { this.headers[name] = val; }, cookie(...args) { this.cookies.push(args); },
    clearCookie(...args) { this.cleared.push(args); }, redirect(url) { this.redirected = url; },
  };
}
const request = (body = {}, extra = {}) => ({ body, query: {}, headers: { host: "synthetic.example.invalid" }, ip: "203.0.113.1", socket: {}, acceptsLanguages: () => false, log: { info() {}, warn() {}, error() {} }, ...extra });
function authFixture(initial = {}, clock = Date, googleProfile, googleEnv = { GOOGLE_CLIENT_ID: "synthetic-client", GOOGLE_CLIENT_SECRET: "synthetic-secret" }) {
  const db = database(initial);
  const h = harness();
  const auth = load("artifacts/api-server/src/lib/auth.ts", { crypto, express: {}, "node:net": require("node:net"), "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "./rateLimit": rateLimit(clock), "./teamAccess": {} }, clock, { process: { env: googleEnv } });
  const hashes = [];
  const sentEmails = [];
  const waits = [];
  load("artifacts/api-server/src/routes/auth.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, crypto, "zod/v4": require("zod/v4"),
    "node:timers/promises": { setTimeout: async ms => { waits.push(ms); } },
    bcrypt: { hash: async (password) => { hashes.push(password); return `hash:${password}`; }, compare: async (password, hash) => { await db.beforeCompare?.(); return hash === `hash:${password}`; } },
    "@workspace/api-zod": {
      ExchangeMobileAuthorizationCodeBody: require("zod/v4").z.object({ email: require("zod/v4").z.string(), password: require("zod/v4").z.string() }),
      ExchangeMobileAuthorizationCodeResponse: { parse: value => value },
    },
    "../lib/auth": auth, "../lib/attribution": load("artifacts/api-server/src/lib/attribution.ts", { "zod/v4": require("zod/v4") }),
    "../lib/email": {
      async sendVerificationEmail(...args) { sentEmails.push({ type: "verification", args }); },
      async sendPasswordResetEmail(...args) { sentEmails.push({ type: "reset", args }); },
    },
  }, clock, {
    process: { env: { APP_DOMAIN: "synthetic.example.invalid", REPLIT_DOMAINS: "trusted-preview.example.invalid", ...googleEnv } },
    fetch: async (url) => {
      if (!googleProfile) throw new Error("Network access forbidden in tests");
      return { ok: true, async json() { return url.includes("/token") ? { access_token: "synthetic-token" } : googleProfile; } };
    },
  });
  return { db, ...h, auth, hashes, sentEmails, waits };
}
async function invoke(routes, method, req) { const res = response(); await routes[method](req, res); return res; }

test("Google login returns to the login form if either OAuth credential is absent", async () => {
  for (const googleEnv of [{}, { GOOGLE_CLIENT_ID: "synthetic-client" }, { GOOGLE_CLIENT_SECRET: "synthetic-secret" }]) {
    const { routes } = authFixture({}, Date, undefined, googleEnv);
    const result = await invoke(routes, "GET /auth/google", request({}, { query: { returnTo: "/dashboard" } }));
    assert.equal(result.redirected, "/login?error=google_not_configured&returnTo=%2Fdashboard");
  }
});

test("coaching collections keep membership and edits inside the team without touching set piece status", async () => {
  const db = database({
    membershipsTable: [
      { userId: "coach", teamId: "A", role: "assistant_coach" },
      { userId: "player", teamId: "A", role: "player" },
    ],
    setPiecesTable: [
      { id: "corner", teamId: "A", status: "ready" },
      { id: "foreign-piece", teamId: "B", status: "ready" },
    ],
    setPieceCollectionsTable: [{ id: "foreign", teamId: "B", name: "Private", setPieceIds: ["foreign-piece"] }],
  });
  const h = harness();
  const mocks = { "@workspace/db": { db, ...schema }, "drizzle-orm": orm };
  const auth = load("artifacts/api-server/src/lib/authorization.ts", { ...mocks, "./rateLimit": rateLimit() });
  load("artifacts/api-server/src/routes/setPieceCollections.ts", {
    ...mocks, express: h.express, "zod/v4": require("zod/v4"), "../lib/authorization": auth,
  });
  const call = (method, { userId = "coach", teamId = "A", collectionId, body } = {}) =>
    invoke(h.routes, `${method} /teams/:teamId/set-piece-collections${collectionId ? "/:collectionId" : ""}`,
      request(body, { params: { teamId, collectionId }, user: { id: userId }, isAuthenticated: () => !!userId }));
  assert.equal((await call("GET", { userId: "" })).statusCode, 401);
  assert.equal((await call("GET", { userId: "player" })).statusCode, 403);
  assert.equal((await call("GET", { teamId: "B" })).statusCode, 403);
  assert.equal((await call("POST", { body: { name: "  ", setPieceIds: [] } })).statusCode, 400);
  assert.equal((await call("POST", { body: { name: "Corners", setPieceIds: ["foreign-piece"] } })).statusCode, 400);
  const created = await call("POST", { body: { name: "  Corners  ", setPieceIds: ["corner", "corner"] } });
  assert.equal(created.statusCode, 201);
  assert.equal(created.body.name, "Corners");
  assert.equal(created.body.setPieceIds.join(","), "corner");
  assert.deepEqual((await call("GET")).body.map(item => item.id), [created.body.id]);
  assert.equal((await call("PUT", { collectionId: "foreign", body: { name: "Overwrite", setPieceIds: ["corner"] } })).statusCode, 404);
  await call("DELETE", { collectionId: "foreign" });
  const edited = await call("PUT", { collectionId: created.body.id, body: { name: "Zonal marking", setPieceIds: [] } });
  assert.equal(edited.statusCode, 200);
  assert.equal(edited.body.name, "Zonal marking");
  assert.equal(edited.body.setPieceIds.length, 0);
  assert.equal((await call("DELETE", { collectionId: created.body.id })).statusCode, 204);
  assert.equal((await call("GET")).body.length, 0);
  assert.equal(db.data.setPieceCollectionsTable[0].name, "Private");
  assert.equal(db.data.setPiecesTable[0].status, "ready");
  assert.equal(db.calls.some(call => call.action !== "select" && call.table === "setPiecesTable"), false);
});

test("registration refuses an existing Google identity without changing credentials or issuing a session", async () => {
  const f = authFixture({ usersTable: [{ id: "google-user", email: "coach@example.invalid", passwordHash: null, authProvider: "google", emailVerified: true }] });
  const res = await invoke(f.routes, "POST /auth/register", request({ email: " Coach@Example.invalid ", password: "new-password" }));
  assert.equal(res.statusCode, 409);
  assert.equal(f.db.data.usersTable[0].passwordHash, null);
  assert.equal(f.db.data.sessionsTable.length, 0);
  assert.equal(f.hashes.length, 0);
});

test("new registration still creates a normalized account; malformed input and bcrypt-truncated passwords are rejected", async () => {
  const f = authFixture();
  const invalid = await invoke(f.routes, "POST /auth/register", request({ email: {}, password: "new-password" }));
  assert.equal(invalid.statusCode, 400);
  const long = await invoke(f.routes, "POST /auth/register", request({ email: "long@example.invalid", password: "é".repeat(37) }));
  assert.equal(long.statusCode, 400);
  const res = await invoke(f.routes, "POST /auth/register", request({ email: " Coach@Example.invalid ", password: "new-password" }));
  assert.equal(res.statusCode, 201);
  assert.equal(f.db.data.usersTable[0].email, "coach@example.invalid");
  assert.equal(f.db.data.sessionsTable.length, 1);
});

test("reset and verification links ignore attacker-controlled forwarded hosts", async () => {
  const f = authFixture({ usersTable: [{ id: "coach", email: "coach@example.invalid" }] });
  const headers = { host: "attacker.example.invalid", "x-forwarded-host": "attacker.example.invalid", "x-forwarded-proto": "http" };
  await invoke(f.routes, "POST /auth/forgot-password", request({ email: "coach@example.invalid" }, { headers }));
  await invoke(f.routes, "POST /auth/resend-verification", request({ email: "coach@example.invalid" }, { headers }));
  assert.equal(f.sentEmails.length, 2);
  assert.ok(f.sentEmails.every(email => email.args[2] === "https://synthetic.example.invalid"));
  await invoke(f.routes, "POST /auth/forgot-password", request({ email: "coach@example.invalid" }, { headers, acceptsLanguages: () => "fr" }));
  assert.deepEqual(f.sentEmails.map(email => email.args[3]), ["de", "de", "fr"]);
  const oauth = await invoke(f.routes, "GET /auth/google", request({}, { headers, query: { returnTo: "/\\attacker.example.invalid" } }));
  const params = new URL(oauth.redirected).searchParams;
  assert.equal(params.get("redirect_uri"), "https://synthetic.example.invalid/api/auth/google/callback");
  assert.equal(JSON.parse(Buffer.from(params.get("state"), "base64url").toString()).returnTo, "/");
  const preview = await invoke(f.routes, "GET /auth/google", request({}, { headers: { host: "trusted-preview.example.invalid" } }));
  assert.equal(new URL(preview.redirected).searchParams.get("redirect_uri"), "https://trusted-preview.example.invalid/api/auth/google/callback");
});

test("password and confirmation mails leave before the answer, which takes equally long without an account", async () => {
  const f = authFixture({ usersTable: [{ id: "coach", email: "coach@example.invalid" }] });
  for (const [path, type] of [["forgot-password", "reset"], ["resend-verification", "verification"]]) {
    const answers = [];
    for (const email of ["coach@example.invalid", "unknown@example.invalid"]) {
      f.sentEmails.length = f.waits.length = 0;
      const res = response();
      res.json = ({ message }) => { answers.push({ message, mails: f.sentEmails.map(mail => mail.type), waits: [...f.waits] }); };
      await f.routes[`POST /auth/${path}`](request({ email }), res);
    }
    const [known, unknown] = answers;
    assert.deepEqual([known.mails, unknown.mails], [[type], []]);
    assert.equal(known.message, unknown.message);
    assert.ok(known.waits.length === 1 && known.waits[0] >= 1000);
    assert.deepEqual(known.waits, unknown.waits);
  }
});

const googleRequest = () => request({}, {
  cookies: { oauth_state: "synthetic-nonce" },
  query: { code: "synthetic-code", state: Buffer.from(JSON.stringify({ nonce: "synthetic-nonce", returnTo: "/dashboard" })).toString("base64url") },
});
test("verified Google login removes credentials and sessions planted by an unverified signup", async () => {
  const f = authFixture({
    usersTable: [{ id: "coach", email: "coach@example.invalid", emailVerified: false, passwordHash: "planted-hash", authProvider: "email" }],
    sessionsTable: [{ sid: "planted-session", sess: { user: { id: "coach" } } }],
  }, Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
  const res = await invoke(f.routes, "GET /auth/google/callback", googleRequest());
  assert.equal(res.redirected, "/dashboard");
  assert.equal(f.db.data.usersTable[0].passwordHash, null);
  assert.equal(f.db.data.usersTable[0].authProvider, "google");
  assert.ok(f.db.data.sessionsTable.every((session) => session.sid !== "planted-session"));
  assert.equal(f.db.data.sessionsTable.length, 1);
});

test("Google linking requires a verified email and preserves an already verified account's credentials", async () => {
  const initial = { usersTable: [{ id: "coach", email: "coach@example.invalid", emailVerified: true, passwordHash: "verified-hash", authProvider: "email" }] };
  const invalid = authFixture(initial, Date, { id: "google-id", email: "coach@example.invalid", verified_email: false });
  assert.equal((await invoke(invalid.routes, "GET /auth/google/callback", googleRequest())).redirected, "/login?error=google_profile_failed");
  assert.equal(invalid.db.data.sessionsTable.length, 0);
  const external = authFixture(initial, Date, { id: "google-id", email: "coach@example.invalid", verified_email: true });
  assert.equal((await invoke(external.routes, "GET /auth/google/callback", googleRequest())).redirected, "/login?error=google_profile_failed");
  assert.equal(external.db.data.sessionsTable.length, 0);
  const gmail = authFixture({}, Date, { id: "google-id", email: "synthetic-coach@gmail.com", verified_email: true });
  assert.equal((await invoke(gmail.routes, "GET /auth/google/callback", googleRequest())).redirected, "/dashboard");
  const valid = authFixture(initial, Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
  assert.equal((await invoke(valid.routes, "GET /auth/google/callback", googleRequest())).redirected, "/dashboard");
  assert.equal(valid.db.data.usersTable[0].passwordHash, "verified-hash");
});

test("Google reads current credentials under its user lock instead of overwriting a concurrent verified password", async () => {
  const f = authFixture({ usersTable: [{ id: "coach", email: "coach@example.invalid", emailVerified: false, passwordHash: "planted-hash", authProvider: "email" }] },
    Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
  f.db.beforeTransaction = () => {
    Object.assign(f.db.data.usersTable[0], { emailVerified: true, passwordHash: "newly-verified-hash" });
  };
  assert.equal((await invoke(f.routes, "GET /auth/google/callback", googleRequest())).redirected, "/dashboard");
  assert.equal(f.db.data.usersTable[0].passwordHash, "newly-verified-hash");
  assert.ok(f.db.calls.some(call => call.action === "lock" && call.table === "usersTable" && call.mode === "no key update"));
});

test("Google claim invalidates old tokens and rolls back credentials, sessions and tokens together on failure", async () => {
  const initial = {
    usersTable: [{ id: "coach", email: "coach@example.invalid", emailVerified: false, passwordHash: "planted-hash", authProvider: "email" }],
    sessionsTable: [{ sid: "planted-session", sess: { user: { id: "coach" } } }],
    passwordResetTokensTable: [{ id: "r1", userId: "coach", usedAt: null }],
    emailVerificationTokensTable: [{ id: "v1", userId: "coach", usedAt: null }],
    mcpAuthorizationCodesTable: [{ userId: "coach" }], mcpGrantsTable: [{ userId: "coach" }],
  };
  const f = authFixture(initial, Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
  await invoke(f.routes, "GET /auth/google/callback", googleRequest());
  assert.ok(f.db.data.passwordResetTokensTable[0].usedAt instanceof Date);
  assert.ok(f.db.data.emailVerificationTokensTable[0].usedAt instanceof Date);
  assert.deepEqual([f.db.data.mcpAuthorizationCodesTable, f.db.data.mcpGrantsTable], [[], []]);
  const failed = authFixture(initial, Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
  failed.db.failDelete = true;
  const res = await invoke(failed.routes, "GET /auth/google/callback", googleRequest());
  assert.equal(res.redirected, "/login?error=google_failed");
  assert.equal(res.cookies.length, 0);
  assert.equal(failed.db.data.usersTable[0].passwordHash, "planted-hash");
  assert.equal(failed.db.data.passwordResetTokensTable[0].usedAt, null);
  assert.equal(failed.db.data.sessionsTable[0].sid, "planted-session");
});

test("new Google identities and a simultaneous email registration cannot create duplicate identities", async () => {
  const f = authFixture({}, Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
  await invoke(f.routes, "GET /auth/google/callback", googleRequest());
  assert.equal(f.db.data.usersTable.length, 1);
  assert.equal(f.db.data.usersTable[0].emailVerified, true);
  assert.equal(f.db.data.sessionsTable.length, 1);
  const registering = authFixture();
  registering.db.beforeTransaction = () => registering.db.data.usersTable.push({
    id: "google-won", email: "coach@example.invalid", emailVerified: true, passwordHash: null,
  });
  const res = await invoke(registering.routes, "POST /auth/register", request({ email: "coach@example.invalid", password: "planted-password" }));
  assert.equal(res.statusCode, 409);
  assert.equal(registering.db.data.usersTable.length, 1);
  assert.equal(registering.db.data.usersTable[0].passwordHash, null);
  assert.equal(registering.db.data.sessionsTable.length, 0);
});

for (const endpoint of ["POST /auth/login", "POST /mobile-auth/token-exchange"]) {
  test(`${endpoint}: Google claim revokes a login that was still verifying the old password`, async () => {
    const f = authFixture({ usersTable: [{ id: "coach", email: "coach@example.invalid", emailVerified: false, passwordHash: "hash:planted-password", authProvider: "email" }] },
      Date, { id: "google-id", email: "coach@example.invalid", verified_email: true, hd: "example.invalid" });
    let compareStarted, releaseCompare;
    const started = new Promise(resolve => { compareStarted = resolve; });
    const held = new Promise(resolve => { releaseCompare = resolve; });
    f.db.beforeCompare = async () => { compareStarted(); await held; };
    const loginResponse = response();
    const login = f.routes[endpoint](request({ email: "coach@example.invalid", password: "planted-password" }), loginResponse);
    await started;
    assert.ok(f.db.calls.some(call => call.action === "lock" && call.table === "usersTable" && call.mode === "update"));
    const google = invoke(f.routes, "GET /auth/google/callback", googleRequest());
    // Let an unlocked Google claim complete before releasing bcrypt. With the
    // shared user transaction it waits, then revokes the just-created old login.
    await new Promise(resolve => setImmediate(resolve));
    releaseCompare();
    await login;
    const googleResponse = await google;
    const oldSid = endpoint.includes("mobile") ? loginResponse.body.token : loginResponse.cookies[0][1];
    const googleSid = googleResponse.cookies[0][1];
    assert.ok(oldSid);
    assert.deepEqual(f.db.data.sessionsTable.map(session => session.sid), [googleSid]);
    assert.equal(await f.auth.getSession(oldSid), null);
    assert.equal(f.db.data.usersTable[0].passwordHash, null);
  });
}

const resetFixtures = () => ({
  usersTable: [{ id: "coach", passwordHash: "old-hash" }],
  passwordResetTokensTable: [
    { id: "r1", userId: "coach", token: "valid-token", usedAt: null, expiresAt: new Date(Date.now() + 60_000) },
    { id: "r2", userId: "coach", token: "other-token", usedAt: null, expiresAt: new Date(Date.now() + 60_000) },
  ],
  sessionsTable: [{ sid: "old-session", sess: { user: { id: "coach" } } }, { sid: "other-session", sess: { user: { id: "other-coach" } } }],
});
test("password reset consumes all reset tokens and revokes only the affected user's sessions atomically", async () => {
  const f = authFixture(resetFixtures());
  const res = await invoke(f.routes, "POST /auth/reset-password", request({ token: "valid-token", password: "new-password" }));
  assert.equal(res.statusCode, 200);
  assert.equal(f.db.data.usersTable[0].passwordHash, "hash:new-password");
  assert.ok(f.db.data.passwordResetTokensTable.every((token) => token.usedAt instanceof Date));
  assert.deepEqual(f.db.data.sessionsTable.map((session) => session.sid), ["other-session"]);
  assert.equal(res.cleared[0][0], "sid");
  assert.ok(f.db.calls.some(call => call.action === "lock" && call.table === "usersTable" && call.mode === "no key update"));
  assert.equal((await invoke(f.routes, "POST /auth/reset-password", request({ token: "valid-token", password: "another-password" }))).statusCode, 400);
});

test("a failed session revocation rolls back the password and token changes", async () => {
  const f = authFixture(resetFixtures()); f.db.failDelete = true;
  await assert.rejects(invoke(f.routes, "POST /auth/reset-password", request({ token: "valid-token", password: "new-password" })), /synthetic delete failure/);
  assert.equal(f.db.data.usersTable[0].passwordHash, "old-hash");
  assert.equal(f.db.data.passwordResetTokensTable[0].usedAt, null);
  assert.equal(f.db.data.sessionsTable.length, 2);
});

test("using the app extends the login at most once a day; idle, expired and revoked sessions still end", async () => {
  const day = 86_400_000, week = 7 * day;
  let now = Date.UTC(2026, 11, 1);
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const user = { id: "coach", email: "coach@example.invalid" };
  const f = authFixture({ sessionsTable: [{ sid: "web", sess: { user }, expire: new Date(now + week) }, { sid: "app", sess: { user }, expire: new Date(now + week) }] }, Clock);
  const { authMiddleware } = load("artifacts/api-server/src/middlewares/authMiddleware.ts", { "../lib/auth": f.auth }, Clock);
  const visit = async (extra) => {
    const req = request({}, extra), res = response();
    await authMiddleware(req, res, () => {});
    return { user: req.user?.id, cookies: res.cookies, writes: f.db.calls.splice(0).filter(call => call.action === "update").length };
  };
  const web = { cookies: { sid: "web" } };
  assert.deepEqual(await visit(web), { user: "coach", cookies: [], writes: 0 }, "a fresh login needs no write");
  now += 6 * day;
  const renewed = await visit(web);
  assert.equal(renewed.user, "coach"); assert.equal(renewed.writes, 1);
  assert.deepEqual(renewed.cookies.map(([name, sid, options]) => [name, sid, options.maxAge, options.httpOnly, options.secure, options.sameSite]), [["sid", "web", week, true, true, "lax"]]);
  assert.deepEqual(await visit(web), { user: "coach", cookies: [], writes: 0 }, "the same day needs no second write");
  assert.deepEqual(await visit({ headers: { authorization: "Bearer app" }, ...web }), { user: "coach", cookies: [], writes: 1 }, "a bearer session never becomes a browser cookie");
  now += 6 * day;
  const { update } = f.db, before = f.db.data.sessionsTable;
  f.db.update = table => { f.db.data.sessionsTable = []; return update(table); };
  await visit(web);
  assert.deepEqual(f.db.data.sessionsTable, [], "logged out between read and renewal");
  f.db.update = update; f.db.data.sessionsTable = before; f.db.calls.length = 0;
  assert.equal((await visit(web)).user, "coach", "still signed in 12 days after the login");
  now += week + 1;
  assert.equal((await visit(web)).user, undefined, "a week without use ends the session");
  f.db.data.sessionsTable = [];
  await visit(web);
  assert.deepEqual(f.db.data.sessionsTable, [], "a revoked session is never written back");
});

test("web and mobile login share account throttling and return Retry-After; the window expires", async () => {
  let now = Date.now();
  class Clock extends Date { static now() { return now; } }
  const f = authFixture({}, Clock);
  for (let n = 0; n < 10; n++) {
    const res = await invoke(f.routes, "POST /auth/login", request({ email: " Coach@Example.invalid ", password: "wrong" }, { ip: `203.0.113.${n + 1}` }));
    assert.equal(res.statusCode, 401);
  }
  const blocked = await invoke(f.routes, "POST /mobile-auth/token-exchange", request({ email: "coach@example.invalid", password: "wrong" }));
  assert.equal(blocked.statusCode, 429);
  assert.equal(blocked.headers["Retry-After"], "900");
  now += 15 * 60_000;
  assert.equal(f.auth.limitAuthAttempts(request({ email: "coach@example.invalid" }), response(), "login"), true);
});

test("login IP limits cannot be bypassed by changing email or supplying an untrusted forwarding header", () => {
  const f = authFixture();
  for (let n = 0; n < 50; n++) assert.equal(f.auth.limitAuthAttempts(request({ email: `coach${n}@example.invalid` }, { headers: { "x-forwarded-for": `203.0.113.${n}` } }), response(), "login"), true);
  const res = response();
  assert.equal(f.auth.limitAuthAttempts(request({ email: "fresh@example.invalid" }), res, "login"), false);
  assert.equal(res.statusCode, 429);
});

test("Google edge throttling requires one valid proxy address and separates clients", () => {
  const f = authFixture({}, Date, undefined, { SETPIECE_GOOGLE_EDGE: "true" });
  const bad = response();
  assert.equal(f.auth.limitAuthAttempts(request({}, { headers: { "x-setpiece-client-ip": "192.0.2.1, 192.0.2.2" } }), bad, "register"), false);
  assert.equal(bad.statusCode, 503);
  const first = { headers: { "x-setpiece-client-ip": "192.0.2.1" } };
  for (let n = 0; n < 20; n++) assert.equal(f.auth.limitAuthAttempts(request({}, first), response(), "register"), true);
  assert.equal(f.auth.limitAuthAttempts(request({}, first), response(), "register"), false);
  assert.equal(f.auth.limitAuthAttempts(request({}, { headers: { "x-setpiece-client-ip": "2001:db8::1" } }), response(), "register"), true);
});

const planStub = features => ({ getPlanFeatures: async () => features, quizIncluded: (f, id) => f.allFeatures || f.freeQuizSetPieceId === id });
const allFeatures = { allFeatures: true, transitionEndsAt: null, freeQuizSetPieceId: null };
function quizFixture(initial, link = { teamId: "team", playerScope: ["player"] }, features = allFeatures) {
  const db = database(initial); const h = harness();
  load("artifacts/api-server/src/routes/quiz.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"),
    "../lib/planFeatures": planStub(features), "../lib/variantContent": variantContent, "../lib/quiz": quizLib, "../lib/videoClip": videoClip,
    "../lib/authorization": { async requireShareToken(_req, res) { if (!link) res.status(403).json({ error: "revoked" }); return link; }, async isSetPieceInShareScope() { return true; } },
  });
  return { db, ...h };
}
const quizData = () => ({
  playersTable: [{ id: "player", teamId: "team" }], setPiecesTable: [{ id: "piece", teamId: "team", title: "Corner", status: "ready" }],
  setPieceRolesTable: [{ id: "own-role", setPieceId: "piece", name: "Near post", startPosition: { x: 10, y: 20 }, coachingPoint: null }, { id: "other-role", setPieceId: "piece", name: "Other", startPosition: null, coachingPoint: null }],
  roleAssignmentsTable: [{ roleId: "own-role", playerId: "player" }, { roleId: "other-role", playerId: "other-player" }],
});
test("quiz submission rejects someone else's role before persisting an attempt or readiness", async () => {
  const f = quizFixture(quizData());
  const res = await invoke(f.routes, "POST /p/:shareToken/quiz", request({ playerId: "player", setPieceId: "piece", roleId: "other-role", answers: [{ questionId: "q3_understand", answer: true }] }));
  assert.equal(res.statusCode, 400);
  assert.equal(f.db.data.quizAttemptsTable.length, 0);
  assert.equal(f.db.data.playerReadinessTable.length, 0);
});

test("valid quiz derives and stores the player's actual role, including submissions without roleId", async () => {
  const f = quizFixture(quizData());
  const res = await invoke(f.routes, "POST /p/:shareToken/quiz", request({ playerId: "player", setPieceId: "piece", answers: [
    { questionId: "q1_start_zone", answer: { x: 10, y: 20 } }, { questionId: "q2_role", answer: "Near post" }, { questionId: "q3_understand", answer: true },
  ] }));
  assert.equal(res.body.passed, true);
  assert.equal(f.db.data.quizAttemptsTable[0].roleId, "own-role");
  assert.equal(f.db.data.playerReadinessTable[0].roleId, "own-role");
});

test("quiz answers from a player link are stored only in the shapes the quiz asks for", async () => {
  const submit = async answers => {
    const f = quizFixture(quizData());
    const res = await invoke(f.routes, "POST /p/:shareToken/quiz", request({ playerId: "player", setPieceId: "piece", answers }));
    return { status: res.statusCode, stored: f.db.data.quizAttemptsTable };
  };
  const unwanted = {
    "long text": "x".repeat(256), "nested data": { x: 10, y: 20, extra: undefined, deep: { x: "y" } }, list: [1, 2, 3], number: 7,
  };
  for (const [name, answer] of Object.entries(unwanted)) {
    const { status, stored } = await submit([{ questionId: "q2_role", answer }]);
    if (name === "nested data") assert.deepEqual({ ...stored[0].answers.find(item => item.questionId === "q2_role").answer }, { x: 10, y: 20 }, "only the point is kept");
    else assert.deepEqual([status, stored.length], [400, 0], name);
  }
  assert.equal((await submit(Array(21).fill({ questionId: "q3_understand", answer: true }))).status, 400);
  // The longest role name a coach can save must stay a valid answer.
  assert.equal((await submit([{ questionId: "q2_role", answer: "x".repeat(255) }])).status, 200);
});

test("a player link takes 600 writes in 15 minutes; reading and other links go on", async () => {
  let now = Date.now();
  class Clock extends Date { static now() { return now; } }
  const db = database({ shareLinksTable: [{ id: "one", teamId: "team", token: "link-one" }, { id: "two", teamId: "team", token: "link-two" }] });
  const { requireShareToken } = load("artifacts/api-server/src/lib/authorization.ts", {
    "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "./rateLimit": rateLimit(Clock),
  });
  const use = async (method, shareToken) => {
    const res = response();
    const link = await requireShareToken(request({}, { method, params: { shareToken } }), res);
    return { link: link?.id ?? null, res };
  };
  for (let n = 0; n < 600; n++) assert.equal((await use("POST", "link-one")).link, "one");
  db.calls.length = 0;
  const blocked = await use("POST", "link-one");
  assert.deepEqual([blocked.link, blocked.res.statusCode, blocked.res.headers["Retry-After"]], [null, 429, "900"]);
  assert.deepEqual(db.calls.map(call => call.action), ["select"], "a blocked request writes nothing");
  assert.equal((await use("GET", "link-one")).link, "one");
  assert.equal((await use("POST", "link-two")).link, "two");
  now += 15 * 60_000;
  assert.equal((await use("POST", "link-one")).link, "one");
});

test("choice question: the response hides the answer, the server grades it, and a second own role is no wrong option", async () => {
  const f = quizFixture(publishedQuizData());
  const quiz = (await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("A"))).body;
  const question = quiz.questions.find(q => q.type === "choice");
  assert.deepEqual(Array.from(question.options, option => option.label), ["Near post", "Other"]);
  assert.doesNotMatch(JSON.stringify(quiz), /correct/i);
  const wrong = answerTask(quiz);
  wrong.answers[1].answer = "Other";
  const res = await invoke(f.routes, "POST /p/:shareToken/quiz", request(wrong));
  assert.deepEqual([res.body.passed, res.body.correct, res.body.total], [false, 2, 3]);
  assert.doesNotMatch(JSON.stringify(res.body), /Near post/);
  const stored = f.db.data.quizAttemptsTable[0];
  assert.equal(stored.passed, false);
  assert.deepEqual({ ...stored.answers[1] }, { questionId: "q2_role", answer: "Other", correct: false });
  assert.equal(stored.answers.at(-1).answer.status, "needs_review");
  f.db.data.roleAssignmentsTable.push({ roleId: "other-role", playerId: "player" });
  assert.ok((await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("A"))).body.questions.every(q => q.type !== "choice"));
});

test("quiz questions enforce player scope; foreign-team pieces and revoked links cannot be used", async () => {
  const f = quizFixture(quizData());
  const scoped = await invoke(f.routes, "GET /p/:shareToken/quiz", request({}, { query: { setPieceId: "piece", playerId: "other-player" } }));
  assert.equal(scoped.statusCode, 403);
  f.db.data.setPiecesTable[0].teamId = "foreign-team";
  const foreign = await invoke(f.routes, "POST /p/:shareToken/quiz", request({ playerId: "player", setPieceId: "piece", roleId: "own-role", answers: [] }));
  assert.equal(foreign.statusCode, 404);
  const revoked = quizFixture(quizData(), null);
  assert.equal((await invoke(revoked.routes, "POST /p/:shareToken/quiz", request({}))).statusCode, 403);
  assert.equal(revoked.db.calls.length, 0);
});

test("a scoped link cannot open or grade an unpublished legacy set piece", async () => {
  const f = quizFixture(quizData());
  f.db.data.setPiecesTable[0].status = "draft";
  const quiz = "/p/:shareToken/quiz";
  const scope = { playerId: "player", setPieceId: "piece", roleId: "own-role" };
  assert.equal((await invoke(f.routes, `GET ${quiz}`, request({}, { query: scope }))).statusCode, 409);
  assert.equal((await invoke(f.routes, `POST ${quiz}`, request({ ...scope, answers: [] }))).statusCode, 409);
  assert.equal(f.db.data.quizAttemptsTable.length, 0);
});

function readinessFixture(initial) {
  const db = database(initial); const h = harness();
  load("artifacts/api-server/src/routes/readiness.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"),
    "../lib/variantContent": variantContent, "../lib/videoClip": videoClip,
    "../lib/authorization": { async requireCoachAccess() { return "team"; } },
  });
  return { db, ...h };
}
const readinessData = () => ({
  playersTable: [{ id: "player", teamId: "team" }],
  setPiecesTable: [1, 2, 3].map((id) => ({ id: `piece${id}`, teamId: "team", status: "ready" })),
  setPieceRolesTable: [1, 2, 3].map((id) => ({ id: `role${id}`, setPieceId: `piece${id}`, createdAt: new Date(0), updatedAt: new Date(0) })),
  roleAssignmentsTable: [1, 2, 3].map((id) => ({ roleId: `role${id}`, playerId: "player" })),
  playerReadinessTable: [{ id: "done", playerId: "player", setPieceId: "piece1", roleId: "role1", status: "passed" }],
});
test("one completed task out of three cannot mark the player passed; GET projects pending tasks without writes", async () => {
  const f = readinessFixture(readinessData());
  const res = await invoke(f.routes, "GET /teams/:teamId/readiness", request());
  assert.equal(res.body.summary.passed, 0);
  assert.equal(res.body.players[0].readiness.length, 3);
  assert.deepEqual(Array.from(res.body.players[0].readiness, (item) => item.status), ["passed", "not_opened", "not_opened"]);
  assert.ok(f.db.calls.every((call) => call.action === "select"));
});

test("all current tasks must pass; reassigned roles invalidate historical completion and drafts are excluded", async () => {
  const data = readinessData();
  data.playerReadinessTable = [1, 2, 3].map((id) => ({ id: `done${id}`, playerId: "player", setPieceId: `piece${id}`, roleId: `role${id}`, status: "passed" }));
  const f = readinessFixture(data);
  assert.equal((await invoke(f.routes, "GET /teams/:teamId/readiness", request())).body.summary.passed, 1);
  f.db.data.playerReadinessTable[1].roleId = "previous-role";
  assert.equal((await invoke(f.routes, "GET /teams/:teamId/readiness", request())).body.summary.passed, 0);
  f.db.data.setPiecesTable[1].status = "draft";
  const current = await invoke(f.routes, "GET /teams/:teamId/readiness", request());
  assert.equal(current.body.summary.passed, 1);
  assert.equal(current.body.players[0].readiness.length, 2);
});

test("readiness rejects foreign-team matchday filters", async () => {
  const f = readinessFixture({ ...readinessData(), matchdaysTable: [{ id: "match", teamId: "foreign-team" }] });
  const res = await invoke(f.routes, "GET /teams/:teamId/readiness", request({}, { query: { matchdayId: "match" } }));
  assert.equal(res.statusCode, 404);
});

function publishedQuizData() {
  const data = quizData();
  const piece = data.setPiecesTable[0];
  piece.status = "ready";
  piece.boardData = { schemaVersion: 2, defaultVariantId: "A", activeVariantId: "B", variants: ["A", "B"].map(id => ({ id, name: id, recognitionCue: "Zonal", teamSignal: "One arm", roleTasks: {}, annotations: [], entities: [], steps: [{ id: "phase", sortOrder: 0 }], stepPositions: { phase: { "own-role": id === "A" ? { x: 10, y: 20 } : { x: 80, y: 90 } } }, entityStepPositions: {} })) };
  piece.boardData.publishedContent = variantContent.publishContent(piece, data.setPieceRolesTable);
  return data;
}
const quizQuery = (variantId = "A") => request({}, { query: { setPieceId: "piece", playerId: "player", roleId: "own-role", variantId } });
const answerTask = task => ({ playerId: "player", setPieceId: "piece", roleId: "own-role", variantId: task.variantId, contentVersion: task.contentVersion, answers: [{ questionId: "q1_start_zone", answer: task.variantId === "A" ? { x: 10, y: 20 } : { x: 80, y: 90 } }, { questionId: "q2_role", answer: "Near post" }, { questionId: "q3_understand", answer: true }] });

test("published quiz grades the selected variant, rejects wrong/stale scopes, and never writes unscoped completion", async () => {
  const f = quizFixture(publishedQuizData());
  const a = (await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("A"))).body;
  const b = (await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("B"))).body;
  assert.notEqual(a.contentVersion, b.contentVersion);
  assert.equal((await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("outside"))).statusCode, 400);
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/quiz", request({ ...answerTask(a), variantId: "B" }))).statusCode, 409);
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/quiz", request({ ...answerTask(a), roleId: undefined }))).statusCode, 409);
  assert.equal(f.db.data.quizAttemptsTable.length, 0);
  const passed = await invoke(f.routes, "POST /p/:shareToken/quiz", request(answerTask(b)));
  assert.equal(passed.body.passed, true);
  assert.equal(f.db.data.playerReadinessTable.length, 0);
  assert.equal(f.db.data.quizAttemptsTable[0].answers.at(-1).answer.variantId, "B");
  f.db.data.roleAssignmentsTable = [];
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/quiz", request(answerTask(a)))).statusCode, 400);
});

test("draft saves cannot change published quiz; republishing B invalidates only B and rejects its stale answer", async () => {
  const f = quizFixture(publishedQuizData());
  const a = (await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("A"))).body;
  const b = (await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("B"))).body;
  const piece = f.db.data.setPiecesTable[0];
  piece.boardData.variants[1].teamSignal = "Two arms";
  assert.equal((await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("B"))).body.contentVersion, b.contentVersion);
  piece.boardData.publishedContent = variantContent.publishContent(piece, f.db.data.setPieceRolesTable);
  assert.equal((await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("A"))).body.contentVersion, a.contentVersion);
  assert.notEqual((await invoke(f.routes, "GET /p/:shareToken/quiz", quizQuery("B"))).body.contentVersion, b.contentVersion);
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/quiz", request(answerTask(b)))).statusCode, 409);
  f.db.data.setPieceRolesTable = [];
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/quiz", request(answerTask(a)))).statusCode, 400);
});

test("trainer readiness requires each published mandatory role/variant, ignores legacy passed, and reopens only changed B", async () => {
  const data = publishedQuizData();
  data.playerReadinessTable = [{ id: "old", playerId: "player", setPieceId: "piece", roleId: "own-role", status: "passed" }];
  const piece = data.setPiecesTable[0], role = data.setPieceRolesTable[0];
  const content = variantContent.playerContent(piece, [role]);
  const a = variantContent.variantTask(content.piece, role, "A"), b = variantContent.variantTask(content.piece, role, "B");
  const attempt = task => ({ playerId: "player", setPieceId: "piece", roleId: role.id, passed: true, completedAt: new Date(), answers: [variantContent.taskScopeAnswer(task, "passed")] });
  data.quizAttemptsTable = [attempt(a)];
  const f = readinessFixture(data);
  let res = await invoke(f.routes, "GET /teams/:teamId/readiness", request());
  assert.equal(res.body.summary.passed, 0);
  assert.deepEqual(Array.from(res.body.players[0].readiness, r => r.status), ["passed", "not_opened"]);
  f.db.data.quizAttemptsTable.push(attempt(b));
  assert.equal((await invoke(f.routes, "GET /teams/:teamId/readiness", request())).body.summary.passed, 1);
  const stored = f.db.data.setPiecesTable[0];
  stored.boardData.variants[1].teamSignal = "Changed";
  stored.boardData.publishedContent = variantContent.publishContent(stored, f.db.data.setPieceRolesTable);
  res = await invoke(f.routes, "GET /teams/:teamId/readiness", request());
  assert.deepEqual(Array.from(res.body.players[0].readiness, r => r.status), ["passed", "not_opened"]);
  assert.ok(f.db.calls.every(call => call.action === "select"));
});

function sharingFixture(initial, features = allFeatures) {
  const db = database(initial), h = harness();
  load("artifacts/api-server/src/routes/sharing.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, crypto, "zod/v4": require("zod/v4"),
    "../lib/variantContent": variantContent, "../lib/videoClip": videoClip, "../lib/entitlements": {}, "../lib/planFeatures": planStub(features),
    "../lib/authorization": { async requireShareToken() { return { teamId: "team", playerScope: ["player"] }; }, async isSetPieceInShareScope() { return true; } },
  });
  return { db, ...h };
}
test("player projection offers separate frozen tasks and confirmation checks role, variant and version", async () => {
  const f = sharingFixture(publishedQuizData());
  f.db.data.setPiecesTable[0].boardData.variants[1].teamSignal = "Unpublished";
  const res = await invoke(f.routes, "GET /p/:shareToken/player/:playerId", request({}, { params: { playerId: "player" } }));
  const piece = res.body.setPieces[0];
  assert.equal(piece.tasks.length, 2);
  assert.equal(piece.boardData.activeVariantId, "A");
  assert.equal(piece.tasks[1].boardData.teamSignal, "One arm");
  const a = piece.tasks[0];
  const body = { playerId: "player", setPieceId: "piece", roleId: a.roleId, variantId: a.variantId, contentVersion: a.contentVersion };
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/ready", request({ ...body, variantId: "outside" }))).statusCode, 400);
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/ready", request({ ...body, contentVersion: "forged" }))).statusCode, 409);
  assert.equal((await invoke(f.routes, "POST /p/:shareToken/ready", request({ ...body, roleId: "other-role" }))).statusCode, 400);
  const opened = await invoke(f.routes, "POST /p/:shareToken/ready", request(body));
  assert.equal(opened.body.status, "opened");
  assert.equal(f.db.data.playerReadinessTable.length, 0);
  const after = await invoke(f.routes, "GET /p/:shareToken/player/:playerId", request({}, { params: { playerId: "player" } }));
  assert.deepEqual(Array.from(after.body.setPieces[0].tasks, t => t.status), ["opened", "not_opened"]);
  assert.equal(after.body.setPieces[0].readiness.status, "not_opened");
});

function publishingFixture(initial) {
  const db = database(initial), h = harness();
  load("artifacts/api-server/src/routes/setPieces.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"),
    "../lib/variantContent": variantContent, "../lib/videoClip": videoClip, "../lib/platformAdmin": platformAdmin, "../lib/entitlements": { createWithinPlan: (_teamId, _type, _res, create) => db.transaction(create) }, "../lib/roleSuitability": {},
    "../lib/authorization": { async requireCoachAccess() { return "team"; }, async requireHeadCoachAccess() { return "team"; }, parseParam: value => value },
  });
  return { db, ...h };
}
const pieceRequest = body => request(body, { params: { setPieceId: "piece" }, user: { id: "coach" } });
test("publication and autosave serialize under row lock and forged or stale client snapshots never replace publication", async () => {
  const f = publishingFixture(publishedQuizData());
  const oldBoard = structuredClone(f.db.data.setPiecesTable[0].boardData);
  f.db.data.setPiecesTable[0].boardData.variants[1].teamSignal = "New published signal";
  const [published, saved] = await Promise.all([
    invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId/status", pieceRequest({ status: "ready", requiredVariantIds: ["B"] })),
    invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId", pieceRequest({ boardData: { ...oldBoard, publishedContent: { version: "forged" } } })),
  ]);
  assert.equal(published.statusCode, 200); assert.equal(saved.statusCode, 200);
  const final = f.db.data.setPiecesTable[0].boardData;
  assert.equal(final.variants[1].teamSignal, "One arm", "autosave remains a draft edit");
  assert.equal(final.publishedContent.boardData.variants[1].teamSignal, "New published signal");
  assert.deepEqual(Array.from(final.publishedContent.requiredVariantIds), ["B"]);
  assert.equal(f.db.calls.filter(c => c.action === "lock" && c.table === "setPiecesTable").length, 2);
  const invalid = await invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId/status", pieceRequest({ status: "ready", requiredVariantIds: ["outside"] }));
  assert.equal(invalid.statusCode, 400);
});

test("a board save based on an outdated version is refused, so two devices cannot overwrite each other", async () => {
  const f = publishingFixture(publishedQuizData());
  const stored = () => f.db.data.setPiecesTable[0];
  stored().versionNumber = 3;
  const save = (note, extra) => invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId", pieceRequest({ boardData: { ...structuredClone(stored().boardData), note }, ...extra }));
  const [laptop, tablet] = await Promise.all([save("laptop", { expectedVersion: 3 }), save("tablet", { expectedVersion: 3 })]);
  assert.deepEqual([laptop.statusCode, tablet.statusCode], [200, 409]);
  assert.equal(laptop.body.versionNumber, 4);
  assert.equal(tablet.body.code, "board_changed");
  assert.equal(stored().boardData.note, "laptop"); assert.equal(stored().versionNumber, 4);
  assert.equal((await save("tablet, after asking", { expectedVersion: 4 })).statusCode, 200);
  assert.equal((await save("tab from before the release")).statusCode, 200);
  assert.equal((await save("invalid", { expectedVersion: "6" })).statusCode, 400);
  assert.equal(stored().boardData.note, "tab from before the release");
});


test("video clips are normalized on save, invalid links rejected, and served to the player link", async () => {
  const f = publishingFixture(publishedQuizData());
  const clip = { url: "https://youtu.be/dQw4w9WgXcQ?t=42", endSec: 55, title: "Referenz", provider: "vimeo", videoId: "forged" };
  const saved = await invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId", pieceRequest({ media: [clip] }));
  assert.equal(saved.statusCode, 200);
  const stored = f.db.data.setPiecesTable[0];
  assert.deepEqual(stored.media, [{ url: clip.url, provider: "youtube", videoId: "dQw4w9WgXcQ", startSec: 42, endSec: 55, title: "Referenz" }]);
  const rejected = await invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId", pieceRequest({ media: [{ url: "https://evil.example/x" }] }));
  assert.equal(rejected.statusCode, 400);
  assert.equal(f.db.data.setPiecesTable[0].media.length, 1, "rejected save keeps existing clips");
  const s = sharingFixture(publishedQuizData());
  s.db.data.setPiecesTable[0].media = stored.media;
  const res = await invoke(s.routes, "GET /p/:shareToken/player/:playerId", request({}, { params: { playerId: "player" } }));
  assert.equal(res.body.setPieces[0].media[0].videoId, "dQw4w9WgXcQ");
});

test("creating from a template remaps its drawing to the new role ids and copies text and clips", async () => {
  const board = { schemaVersion: 2, defaultVariantId: "v", variants: [{ id: "v", name: "A", roleTasks: { r1: { description: "x" } }, steps: [{ id: "s", label: "1", sortOrder: 0 }],
    annotations: [{ id: "a", type: "run_path", linkedRoleId: "r1", stepId: "s", points: [{ x: 1, y: 1 }, { x: 2, y: 2 }] }], entities: [], stepPositions: { s: { r1: { x: 1, y: 1 }, r2: { x: 3, y: 3 } } }, entityStepPositions: {} }] };
  const clip = { url: "https://storage.googleapis.com/setpiece-mediathek/clips/a.mp4", provider: "file", videoId: "clips/a.mp4", startSec: 0, endSec: null, title: null };
  const f = publishingFixture({ setPieceTemplatesTable: [{ id: "tpl", boardData: board, media: [clip], description: "Beschreibung", coachingNote: "Hinweis",
    defaultRoles: [{ id: "r1", name: "Läufer", startPosition: { x: 1, y: 1 } }, { id: "r2", name: "Schütze", startPosition: { x: 3, y: 3 } }] }] });
  const res = await invoke(f.routes, "POST /teams/:teamId/set-pieces", request({ title: "Meine Ecke", category: "offensive_corner_left", templateId: "tpl" }, { user: { id: "coach" } }));
  assert.equal(res.statusCode, 201);
  const roles = f.db.data.setPieceRolesTable;
  assert.equal(roles.length, 2);
  const [run, shooter] = roles.map((r) => r.id);
  const stored = f.db.data.setPiecesTable[0];
  const variant = stored.boardData.variants[0];
  assert.equal(variant.annotations[0].linkedRoleId, run, "run follows the new role");
  assert.deepEqual(Object.keys(variant.roleTasks), [run]);
  assert.deepEqual(Object.keys(variant.stepPositions.s).sort(), [run, shooter].sort());
  assert.equal(stored.description, "Beschreibung");
  assert.equal(stored.coachingNotes, "Hinweis");
  assert.deepEqual(stored.media, [clip]);
  assert.equal(res.body.boardData.variants[0].annotations[0].linkedRoleId, run, "response carries the remapped board");
  assert.equal(board.variants[0].annotations[0].linkedRoleId, "r1", "template itself is not mutated");
});

test("only verified platform admins can publish a set piece as a template; library sync marker and slugs are set", async () => {
  assert.equal(platformAdmin.slugify("Täuschung kurz, Angriff lang!"), "taeuschung-kurz-angriff-lang");
  assert.equal(platformAdmin.slugify("???"), "vorlage");
  assert.deepEqual([...platformAdmin.adminEmails(" A@x.ch, ,b@X.CH ")], ["a@x.ch", "b@x.ch"]);
  assert.equal(platformAdmin.isAdminUser({ email: "A@x.ch", emailVerified: true }, new Set(["a@x.ch"])), true);
  assert.equal(platformAdmin.isAdminUser({ email: "a@x.ch", emailVerified: false }, new Set(["a@x.ch"])), false);
  assert.equal(platformAdmin.isAdminUser(undefined, new Set(["a@x.ch"])), false);

  const previous = process.env.PLATFORM_ADMIN_EMAILS;
  process.env.PLATFORM_ADMIN_EMAILS = "admin@example.test";
  try {
    const data = publishedQuizData();
    data.usersTable = [{ id: "coach", email: "coach@example.test", emailVerified: true }, { id: "admin", email: "ADMIN@example.test", emailVerified: true }, { id: "fake", email: "admin@example.test", emailVerified: false }];
    data.setPiecesTable[0].title = "Täuschung kurz";
    data.setPiecesTable[0].media = [{ url: "https://youtu.be/dQw4w9WgXcQ", provider: "youtube", videoId: "dQw4w9WgXcQ", startSec: 0, endSec: null, title: null }];
    const f = publishingFixture(data);
    const put = (id, body = {}) => invoke(f.routes, "PUT /teams/:teamId/set-pieces/:setPieceId/save-as-template", request(body, { params: { setPieceId: "piece" }, user: { id } }));

    assert.equal((await put("coach")).statusCode, 403, "coach without admin e-mail");
    assert.equal((await put("fake")).statusCode, 403, "unverified e-mail is no proof");
    assert.equal(f.db.data.setPieceTemplatesTable.length, 0);

    const created = await put("admin");
    assert.equal(created.statusCode, 201);
    const [template] = f.db.data.setPieceTemplatesTable;
    assert.equal(template.slug, "taeuschung-kurz");
    assert.ok(template.boardData.editedByAdminAt, "sync marker");
    assert.equal(template.boardData.publishedContent, undefined, "no per-team publication in a template");
    assert.deepEqual(template.defaultRoles.map((r) => r.id), f.db.data.setPieceRolesTable.map((r) => r.id));
    assert.deepEqual(template.media, data.setPiecesTable[0].media);
    assert.equal((await put("admin")).statusCode, 201);
    assert.deepEqual(f.db.data.setPieceTemplatesTable.map((t) => t.slug), ["taeuschung-kurz", "taeuschung-kurz-2"]);

    f.db.data.setPiecesTable[0].title = "Neuer Titel";
    const updated = await put("admin", { templateId: template.id });
    assert.equal(updated.statusCode, 200);
    assert.equal(f.db.data.setPieceTemplatesTable[0].title, "Neuer Titel");
    assert.equal((await put("admin", { templateId: "missing" })).statusCode, 404);
    assert.equal((await put("admin", { templateId: 5 })).statusCode, 400);
  } finally {
    if (previous === undefined) delete process.env.PLATFORM_ADMIN_EMAILS; else process.env.PLATFORM_ADMIN_EMAILS = previous;
  }
});

for (const legacyStatus of ["ready", "active_matchday"]) test(`first V2 autosave preserves ${legacyStatus} legacy board, quiz and readiness until explicit publication`, async () => {
  const data = quizData();
  data.setPiecesTable[0].status = legacyStatus;
  data.setPiecesTable[0].boardData = { annotations: [], entities: [], legacyMarker: "shared content" };
  data.playerReadinessTable = [{ id: "done", playerId: "player", setPieceId: "piece", roleId: "own-role", status: "passed" }];
  const f = publishingFixture(data);
  const upgraded = publishedQuizData().setPiecesTable[0].boardData;
  const save = await invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId", pieceRequest({ boardData: upgraded }));
  assert.equal(save.statusCode, 200);
  const stored = f.db.data.setPiecesTable[0];
  assert.equal(stored.boardData.schemaVersion, 2);
  assert.equal(stored.boardData.publishedContent.boardData.schemaVersion, undefined);
  assert.equal(stored.boardData.publishedContent.boardData.legacyMarker, "shared content");
  const playerFixture = sharingFixture(f.db.data);
  const player = await invoke(playerFixture.routes, "GET /p/:shareToken/player/:playerId", request({}, { params: { playerId: "player" } }));
  assert.equal(player.body.setPieces[0].boardData.legacyMarker, "shared content");
  assert.equal(player.body.setPieces[0].tasks, undefined);
  assert.equal(player.body.setPieces[0].readiness.status, "passed");
  const quiz = quizFixture(f.db.data);
  const response = await invoke(quiz.routes, "POST /p/:shareToken/quiz", request({ playerId: "player", setPieceId: "piece", roleId: "own-role", answers: [{ questionId: "q1_start_zone", answer: { x: 10, y: 20 } }, { questionId: "q2_role", answer: "Near post" }, { questionId: "q3_understand", answer: true }] }));
  assert.equal(response.body.passed, true);
  const ready = readinessFixture(f.db.data);
  assert.equal((await invoke(ready.routes, "GET /teams/:teamId/readiness", request())).body.summary.passed, 1);
  await invoke(f.routes, "PATCH /teams/:teamId/set-pieces/:setPieceId/status", pieceRequest({ status: "ready" }));
  assert.equal(f.db.data.setPiecesTable[0].boardData.publishedContent.boardData.schemaVersion, 2);
});

test("set-piece clone strips publication and remaps every variant's role tasks, phase positions and annotation references", async () => {
  const data = publishedQuizData();
  for (const v of data.setPiecesTable[0].boardData.variants) {
    v.roleTasks = { "own-role": { description: "Run" } };
    v.annotations = [{ id: "line", linkedRoleId: "own-role", snappedStartRef: "own-role", snappedEndRef: "ball" }];
  }
  const source = structuredClone(data.setPiecesTable[0].boardData);
  const f = publishingFixture(data);
  const result = await invoke(f.routes, "POST /teams/:teamId/set-pieces/:setPieceId/clone", pieceRequest({}));
  assert.equal(result.statusCode, 201);
  const cloned = result.body, newRole = cloned.roles.find(role => role.name === "Near post");
  assert.notEqual(newRole.id, "own-role");
  assert.equal(cloned.boardData.publishedContent, undefined);
  assert.equal(cloned.status, "draft");
  for (const variant of cloned.boardData.variants) {
    assert.equal(variant.roleTasks[newRole.id].description, "Run");
    assert.equal(variant.roleTasks["own-role"], undefined);
    assert.ok(variant.stepPositions.phase[newRole.id]);
    assert.equal(variant.stepPositions.phase["own-role"], undefined);
    assert.equal(variant.annotations[0].linkedRoleId, newRole.id);
    assert.equal(variant.annotations[0].snappedStartRef, newRole.id);
    assert.equal(variant.annotations[0].snappedEndRef, "ball");
  }
  assert.deepEqual(f.db.data.setPiecesTable[0].boardData, source);
});

function matchdayFixture(initial) {
  const db = database(initial), h = harness();
  load("artifacts/api-server/src/routes/matchdays.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"),
    "../lib/entitlements": {}, "../lib/roleSuitability": {}, "../lib/variantContent": variantContent,
    "../lib/authorization": { async requireCoachAccess() { return "team"; }, async requireHeadCoachAccess() { return "team"; }, parseParam: value => value },
  });
  return { db, ...h };
}
const matchdayRequest = () => request({ setPieceId: "piece" }, { params: { matchdayId: "match" } });

test("matchday membership preserves published content and cannot implicitly republish drafts or archives", async () => {
  for (const status of ["ready", "active_matchday", "draft", "archived"]) {
    const data = publishedQuizData();
    data.matchdaysTable = [{ id: "match", teamId: "team" }];
    data.setPiecesTable[0].status = status;
    const snapshot = structuredClone(data.setPiecesTable[0].boardData.publishedContent);
    data.setPiecesTable[0].boardData.variants[0].teamSignal = "Unpublished edit";
    const f = matchdayFixture(data);
    assert.equal((await invoke(f.routes, "POST /teams/:teamId/matchdays/:matchdayId/set-pieces", matchdayRequest())).statusCode, 201);
    assert.equal(f.db.data.setPiecesTable[0].status, status === "ready" ? "active_matchday" : status);
    assert.deepEqual(f.db.data.setPiecesTable[0].boardData.publishedContent, snapshot);
    assert.equal((await invoke(f.routes, "DELETE /teams/:teamId/matchdays/:matchdayId/set-pieces", matchdayRequest())).statusCode, 204);
    assert.equal(f.db.data.setPiecesTable[0].status, ["ready", "active_matchday"].includes(status) ? "ready" : status);
    assert.equal(f.db.calls.filter(call => call.action === "lock").length, 2);
  }
});

test("matchday removal requires same-team membership and retains activation in other matchdays", async () => {
  for (const scenario of ["foreign", "missing", "other-matchday"]) {
    const data = publishedQuizData();
    data.matchdaysTable = [{ id: "match", teamId: "team" }];
    data.setPiecesTable[0].status = "active_matchday";
    if (scenario === "foreign") data.setPiecesTable[0].teamId = "other-team";
    if (scenario === "other-matchday") data.matchdaySetPiecesTable = [
      { matchdayId: "match", setPieceId: "piece" }, { matchdayId: "another", setPieceId: "piece" },
    ];
    const f = matchdayFixture(data);
    const res = await invoke(f.routes, "DELETE /teams/:teamId/matchdays/:matchdayId/set-pieces", matchdayRequest());
    assert.equal(res.statusCode, scenario === "foreign" ? 404 : 204);
    assert.equal(f.db.data.setPiecesTable[0].status, "active_matchday");
    assert.equal(f.db.calls.some(call => call.action === "update"), false);
  }
});

test("deleting a matchday revokes its player links, so they stop opening and counting; other links stay", async () => {
  const earlier = new Date(0);
  const f = matchdayFixture({
    matchdaysTable: [{ id: "match", teamId: "team" }, { id: "foreign-match", teamId: "other-team" }],
    shareLinksTable: [
      { id: "own", teamId: "team", matchdayScope: "match" }, { id: "earlier", teamId: "team", matchdayScope: "match", revokedAt: earlier },
      { id: "whole-team", teamId: "team", matchdayScope: null }, { id: "foreign", teamId: "other-team", matchdayScope: "foreign-match" },
    ],
  });
  const remove = matchdayId => invoke(f.routes, "DELETE /teams/:teamId/matchdays/:matchdayId", request({}, { params: { matchdayId } }));
  const revoked = () => f.db.data.shareLinksTable.filter(link => link.revokedAt).map(link => link.id);

  assert.equal((await remove("foreign-match")).statusCode, 404);
  assert.deepEqual(revoked(), ["earlier"]);
  assert.equal((await remove("match")).statusCode, 204);
  assert.deepEqual(revoked(), ["own", "earlier"]);
  assert.deepEqual(f.db.data.shareLinksTable[1].revokedAt, earlier);
});

function rolesFixture(assignment) {
  const db = database({
    playersTable: ["starter", "substitute", "backup"].map(id => ({ id, teamId: "team" })).concat({ id: "foreign", teamId: "other-team" }),
    setPiecesTable: [{ id: "piece", teamId: "team" }], setPieceRolesTable: [{ id: "role", setPieceId: "piece" }],
    roleAssignmentsTable: [{ id: "assignment", roleId: "role", playerId: "starter", backupPlayerId: "backup", notes: "Kurzer Anlauf", ...assignment }],
  }), h = harness();
  load("artifacts/api-server/src/routes/roles.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"),
    "../lib/authorization": { async requireCoachAccess() { return "team"; }, parseParam: value => value },
  });
  const save = body => invoke(h.routes, "PUT /teams/:teamId/set-pieces/:setPieceId/assignments",
    request({ roleId: "role", ...body }, { params: { setPieceId: "piece" }, user: { id: "coach" } }));
  return { db, save };
}

test("a substitution keeps backup player and notes; only an explicit null removes them", async () => {
  const f = rolesFixture();
  const stored = () => { const { playerId, backupPlayerId, notes } = f.db.data.roleAssignmentsTable[0]; return { playerId, backupPlayerId, notes }; };
  assert.equal((await f.save({ playerId: "substitute" })).statusCode, 200);
  assert.deepEqual(stored(), { playerId: "substitute", backupPlayerId: "backup", notes: "Kurzer Anlauf" });
  assert.equal((await f.save({ playerId: "substitute", backupPlayerId: "foreign" })).statusCode, 400);
  assert.equal((await f.save({ playerId: "substitute", backupPlayerId: null })).statusCode, 200);
  assert.deepEqual(stored(), { playerId: "substitute", backupPlayerId: null, notes: "Kurzer Anlauf" });
  await f.save({ playerId: "substitute", backupPlayerId: "starter", notes: null });
  assert.deepEqual(stored(), { playerId: "substitute", backupPlayerId: "starter", notes: null });
});

test("a backup player who comes on is no longer their own backup", async () => {
  const f = rolesFixture();
  await f.save({ playerId: "backup" });
  assert.equal(f.db.data.roleAssignmentsTable[0].playerId, "backup");
  assert.equal(f.db.data.roleAssignmentsTable[0].backupPlayerId, null);
  assert.equal(f.db.data.roleAssignmentsTable[0].notes, "Kurzer Anlauf");
});

test("deleting a player frees every role where they were only the backup and every line-up; other teams' players stay", async () => {
  const db = database({
    playersTable: [{ id: "starter", teamId: "team" }, { id: "backup", teamId: "team" }, { id: "foreign", teamId: "other-team" }],
    roleAssignmentsTable: [{ id: "one", roleId: "role", playerId: "starter", backupPlayerId: "backup" }, { id: "two", roleId: "other-role", playerId: "foreign", backupPlayerId: "foreign" }],
    matchdaysTable: [
      { id: "match", teamId: "team", squad: { starters: ["backup", "starter"], bench: [], takers: { penalty: ["starter", "backup"], directFreeKick: [] }, marking: [{ playerId: "backup", number: 9 }, { playerId: "starter", number: 4 }] } },
      { id: "open", teamId: "team", squad: null },
    ],
  }), h = harness();
  load("artifacts/api-server/src/routes/players.ts", {
    express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"), "../lib/entitlements": {},
    "../lib/authorization": { async requireHeadCoachAccess() { return "team"; }, parseParam: value => value },
  });
  const remove = playerId => invoke(h.routes, "DELETE /teams/:teamId/players/:playerId", request({}, { params: { playerId } }));

  assert.equal((await remove("foreign")).statusCode, 404);
  assert.equal(db.data.roleAssignmentsTable[1].backupPlayerId, "foreign");
  assert.equal((await remove("backup")).statusCode, 204);
  assert.deepEqual(db.data.playersTable.map(player => player.id), ["starter", "foreign"]);
  assert.deepEqual(db.data.roleAssignmentsTable.map(role => [role.playerId, role.backupPlayerId]), [["starter", null], ["foreign", "foreign"]]);
  assert.deepEqual(structuredClone(db.data.matchdaysTable.map(matchday => matchday.squad)),
    [{ starters: ["starter"], bench: [], takers: { penalty: ["starter"], directFreeKick: [] }, marking: [{ playerId: "starter", number: 4 }] }, null]);
});

test("only valid share links use up the plan limit", async () => {
  const past = new Date(Date.now() - 60_000), future = new Date(Date.now() + 3_600_000);
  const link = (id, extra = {}) => ({ id, teamId: "team", expiresAt: null, revokedAt: null, ...extra });
  const data = {
    teamsTable: [{ id: "team", tier: "free" }], matchdaysTable: [1, 2].map(id => ({ id, teamId: "team" })), playersTable: [], setPiecesTable: [],
    shareLinksTable: [link("a"), link("b", { expiresAt: future }),
      link("revoked", { revokedAt: past }), link("expired", { expiresAt: past }), link("foreign", { teamId: "other-team" })],
  };
  const db = { transaction: run => run(db), select: shape => ({ from: table => ({ where(condition) {
    const rows = data[tableName(table)].filter(record => matches({ [tableName(table)]: record }, condition));
    return Object.assign(Promise.resolve(shape.value ? [{ value: rows.length }] : rows), { for: async () => rows });
  } }) }) };
  const { createWithinPlan } = load("artifacts/api-server/src/lib/entitlements.ts", {
    "@workspace/db": { db, ...schema }, "drizzle-orm": { ...orm, count: () => "count" },
    "./teamAccess": { teamAccess: async (_team, tier) => ({ effectiveTier: tier }) },
  });
  const create = async () => "created";
  assert.equal(await createWithinPlan("team", "share_links", response(), create), "created");
  data.shareLinksTable.push(link("c"));
  const full = response();
  assert.equal(await createWithinPlan("team", "share_links", full, create), null);
  assert.equal(full.statusCode, 403);
  assert.equal(full.body.current, 3);
  assert.equal(full.body.limit, 3);
  assert.equal(await createWithinPlan("team", "matchdays", response(), create), null);
});

test("pricing page advertises exactly the enforced limits, and every number is translated", async () => {
  const entitlements = load("artifacts/api-server/src/lib/entitlements.ts", { "@workspace/db": { db: {}, ...schema }, "drizzle-orm": orm, "./teamAccess": {} });
  const h = harness();
  load("artifacts/api-server/src/routes/pricing.ts", {
    express: h.express, "drizzle-orm": { sql: () => "" }, "@workspace/db": { db: { execute: async () => ({ rows: [] }) } }, "../lib/entitlements": entitlements,
  }, Date, { process: { env: {} } });
  const { body } = await invoke(h.routes, "GET /pricing", request());
  assert.deepEqual({ ...body.tiers[0].limits }, { maxPlayers: 15, maxSetPieces: 3, maxMatchdays: 2, maxShareLinks: 3 });
  const page = fs.readFileSync("artifacts/setpiece/src/pages/Pricing.tsx", "utf8");
  for (const tier of body.tiers) {
    const limits = entitlements.getTierLimits(tier.id);
    assert.deepEqual({ ...tier.limits }, { ...limits });
    for (const feature of tier.features) assert.ok(page.includes(`'${feature}':`), `Übersetzung fehlt: ${feature}`);
    for (const feature of [`Up to ${limits.maxPlayers} players`, `${limits.maxSetPieces} set pieces`, `${limits.maxMatchdays} matchdays`, `QR sharing (${limits.maxShareLinks} links)`]) {
      assert.ok(tier.features.includes(feature), `${tier.id}: ${feature}`);
      assert.ok(page.includes(`'${feature}':`), `Übersetzung fehlt: ${feature}`);
    }
  }
  // Ein Abo gilt für ein Team. Für Co-Trainer und Änderungsprotokoll gibt es keine Seite.
  assert.ok(body.tiers.every(tier => tier.features.includes("1 team")));
  for (const missing of ["Multiple teams", "Assistant coach access", "Audit trail"]) assert.ok(body.tiers.every(tier => !tier.features.includes(missing)), missing);
  const { maxPlayers, maxSetPieces } = entitlements.getTierLimits("free");
  for (const file of ["Landing", "DemoReadiness"]) assert.ok(fs.readFileSync(`artifacts/setpiece/src/pages/${file}.tsx`, "utf8").includes(`bis zu ${maxPlayers} Spielern und ${maxSetPieces} Standards`), file);
});

function planLib(db = {}, tier = team => team) {
  return load("artifacts/api-server/src/lib/planFeatures.ts", {
    "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "./teamAccess": { teamAccess: async (_id, billing) => ({ effectiveTier: tier(billing) }) },
  });
}

test("free teams from before the cutoff keep all features until the end of January 2027, paid teams always", () => {
  const { planFeatures } = planLib();
  const old = new Date("2026-12-31T22:59:59Z"), fresh = new Date("2026-12-31T23:00:00Z");
  const lastMoment = new Date("2027-01-31T22:59:59Z"), ended = new Date("2027-01-31T23:00:00Z");
  const at = (...args) => ({ ...planFeatures(...args) });
  assert.equal(at("free", old, lastMoment).allFeatures, true);
  assert.equal(at("free", old, lastMoment).transitionEndsAt.toISOString(), ended.toISOString());
  assert.deepEqual(at("free", old, ended), { allFeatures: false, transitionEndsAt: null });
  assert.deepEqual(at("free", fresh, lastMoment), { allFeatures: false, transitionEndsAt: null });
  for (const tier of ["solo_coach", "team"]) assert.deepEqual(at(tier, old, ended), { allFeatures: true, transitionEndsAt: null });
  assert.equal(at("unknown", old, ended).allFeatures, false);
});

test("the free quiz belongs to the oldest released set piece of the own team; complimentary access unlocks everything", async () => {
  const piece = (id, day, status, teamId = "team") => ({ id, teamId, status, createdAt: new Date(`2027-02-${day}T00:00:00Z`) });
  const db = database({
    teamsTable: [{ id: "team", tier: "free", createdAt: new Date("2027-02-01T12:00:00Z") }],
    setPiecesTable: [piece("draft", "02", "draft"), piece("archived", "02", "archived"), piece("later", "05", "ready"), piece("first", "03", "active_matchday"), piece("foreign", "02", "ready", "other")],
  });
  const lib = planLib(db), features = await lib.getPlanFeatures("team");
  assert.equal(features.freeQuizSetPieceId, "first");
  assert.deepEqual(["first", "later", "draft"].map(id => lib.quizIncluded(features, id)), [true, false, false]);
  db.data.setPiecesTable = [];
  assert.equal(lib.quizIncluded(await lib.getPlanFeatures("team"), "first"), false);
  assert.equal((await planLib(db, () => "solo_coach").getPlanFeatures("team")).allFeatures, true);
  assert.equal((await lib.getPlanFeatures("missing")).allFeatures, false);
});

test("server blocks quiz reads and submissions outside the plan without writing, and tells the player page", async () => {
  const locked = { allFeatures: false, transitionEndsAt: null, freeQuizSetPieceId: "another" };
  const f = quizFixture(quizData(), undefined, locked);
  const submit = () => invoke(f.routes, "POST /p/:shareToken/quiz", request({ playerId: "player", setPieceId: "piece", roleId: "own-role", answers: [] }));
  assert.equal((await invoke(f.routes, "GET /p/:shareToken/quiz", request({}, { query: { setPieceId: "piece", playerId: "player" } }))).statusCode, 403);
  assert.equal((await submit()).body.error, "Quiz not included in plan");
  assert.equal(f.db.data.quizAttemptsTable.length, 0);
  locked.freeQuizSetPieceId = "piece";
  assert.equal((await submit()).statusCode, 200);
  for (const [id, expected] of [["piece", true], ["another", false]]) {
    const view = await invoke(sharingFixture(publishedQuizData(), { ...locked, freeQuizSetPieceId: id }).routes, "GET /p/:shareToken/player/:playerId", request({}, { params: { playerId: "player" } }));
    assert.equal(view.body.setPieces[0].quizAvailable, expected);
  }
});

test("server blocks the substitution preview outside the plan before reading team data", async () => {
  for (const [features, status] of [[{ ...allFeatures, allFeatures: false }, 403], [allFeatures, 404]]) {
    const db = database(), h = harness();
    load("artifacts/api-server/src/routes/ghost.ts", {
      express: h.express, "@workspace/db": { db, ...schema }, "drizzle-orm": orm, "zod/v4": require("zod/v4"),
      "../lib/authorization": { async requireCoachAccess() { return "team"; }, parseParam: value => value },
      "../lib/roleSuitability": {}, "../lib/planFeatures": planStub(features),
    });
    const res = await invoke(h.routes, "POST /teams/:teamId/set-pieces/:setPieceId/ghost", request({ playerOutId: "a", playerInId: "b" }, { params: { setPieceId: "piece" } }));
    assert.equal(res.statusCode, status);
    if (status === 403) assert.deepEqual(db.calls, []);
  }
});

const syntheticJoinProfile = {
  firstName: "Fiktiv", lastName: "Spieler", dominantFoot: "left", height: 181,
  headingStrength: 6, speed: 8, tags: ["runner"],
};

function joinFixture(players = []) {
  const db = database({ playersTable: players,
    teamInvitesTable: [
      { id: "join-a", teamId: "team", token: "synthetic", maxUses: 1, useCount: 0 },
      { id: "join-b", teamId: "team", token: "another-link", maxUses: null, useCount: 0 },
      { id: "join-c", teamId: "other", token: "different-team", maxUses: null, useCount: 0 },
    ],
    teamsTable: [{ id: "team", name: "FC Beispiel", tier: "team" }, { id: "other", name: "FC Zweites Beispiel", tier: "team" }],
  });
  const h = harness();
  load("artifacts/api-server/src/routes/invites.ts", {
    express: h.express, "@workspace/db": { db, ...schema },
    "drizzle-orm": { ...orm, or: (...items) => ({ op: "or", items }) }, crypto, "zod/v4": require("zod/v4"),
    "../lib/authorization": { async requireCoachAccess() { return "team"; }, parseParam: value => value },
    "../lib/entitlements": { getTierLimits: () => ({ maxPlayers: 25 }) },
    "../lib/teamAccess": { teamAccess: async (_teamId, tier) => ({ effectiveTier: tier }) },
    "../lib/roleSuitability": load("artifacts/api-server/src/lib/roleSuitability.ts", {}),
  }, Date, { process: { env: { NODE_ENV: "production" } } });
  return {
    db,
    call: (method, { token = "synthetic", cookie, body = syntheticJoinProfile } = {}) =>
      invoke(h.routes, `${method} /join/:token`, request(body, {
        params: { token }, cookies: { setpiece_join: cookie },
      })),
  };
}

test("join via QR/link requires the complete standard profile and only catalog roles before touching the database", async () => {
  const fixture = joinFixture();
  for (const body of [
    { firstName: "Fiktiv", lastName: "Spieler", dominantFoot: "right" },
    { ...syntheticJoinProfile, firstName: "   " },
    { ...syntheticJoinProfile, tags: [] },
    { ...syntheticJoinProfile, tags: ["captain"] },
    { ...syntheticJoinProfile, tags: ["self_reported"] },
    { ...syntheticJoinProfile, height: 260 },
  ]) {
    const res = await fixture.call("POST", { body });
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  assert.deepEqual(fixture.db.calls, []);
});

test("returning invite browser and concurrent retry reuse one player across links without consuming another use", async () => {
  const { db, call } = joinFixture();
  const info = await call("GET");
  assert.equal(info.body.alreadyJoined, false);
  const [name, cookie, options] = info.cookies[0];
  assert.equal(name, "setpiece_join");
  assert.match(cookie, /^[a-f0-9]{64}$/);
  assert.ok(options.httpOnly && options.secure && options.maxAge > 0);
  assert.equal(options.path, "/api/join");

  const responses = await Promise.all([call("POST", { cookie }), call("POST", { cookie })]);
  assert.deepEqual(responses.map(res => res.statusCode).sort(), [200, 201]);
  assert.deepEqual(db.data.teamInvitesTable.map(invite => invite.useCount), [1, 0, 0]);
  assert.equal(db.data.playersTable.length, 1);
  assert.equal(db.data.playerJoinKeysTable.length, 1);
  assert.notEqual(db.data.playerJoinKeysTable[0].keyHash, cookie);
  assert.equal(db.data.playerJoinKeysTable[0].playerId, db.data.playersTable[0].id);

  for (const token of ["synthetic", "another-link"]) {
    const reopened = await call("GET", { token, cookie });
    assert.equal(reopened.body.alreadyJoined, true);
    assert.deepEqual(Object.keys(reopened.body).sort(), ["alreadyJoined", "clubName", "logoUrl", "teamName"]);
    assert.deepEqual(reopened.cookies, []);
  }
  assert.equal((await call("GET", { token: "different-team", cookie })).body.alreadyJoined, false);
  assert.equal((await call("GET")).statusCode, 410);

  db.data.teamInvitesTable[0].revokedAt = new Date();
  assert.equal((await call("GET", { cookie })).statusCode, 410);
  assert.equal((await call("POST", { cookie })).statusCode, 410);
});

test("same-name legacy profile or another browser cannot be claimed or written from an invite", async () => {
  const { db, call } = joinFixture([{
    id: "legacy", teamId: "team", firstName: "  José   Fiktiv ", lastName: "SPIELER", notes: "private test fixture",
  }]);
  assert.equal((await call("POST")).statusCode, 400);
  const info = await call("GET");
  assert.equal(info.body.alreadyJoined, false);
  const [, cookie] = info.cookies[0];
  const blocked = await call("POST", { cookie, body: { ...syntheticJoinProfile, firstName: "Jose\u0301 FIKTIV" } });
  assert.equal(blocked.statusCode, 409);
  assert.deepEqual(Object.keys(blocked.body), ["error"]);
  assert.equal(db.data.playersTable.length, 1);
  assert.equal(db.data.playersTable[0].notes, "private test fixture");
  assert.equal(db.data.teamInvitesTable[0].useCount, 0);
  assert.equal((await call("POST", { cookie, token: "different-team", body: { ...syntheticJoinProfile, firstName: "José Fiktiv" } })).statusCode, 201);
});

test("concurrent registrations from different browsers with the same name cannot both create a player", async () => {
  const { db, call } = joinFixture();
  const first = await call("GET");
  const second = await call("GET", { token: "another-link" });
  const responses = await Promise.all([
    call("POST", { cookie: first.cookies[0][1] }),
    call("POST", { cookie: second.cookies[0][1], token: "another-link" }),
  ]);
  assert.deepEqual(responses.map(res => res.statusCode).sort(), [201, 409]);
  assert.equal(db.data.playersTable.length, 1);
  assert.equal(db.data.teamInvitesTable.reduce((sum, invite) => sum + invite.useCount, 0), 1);
});
