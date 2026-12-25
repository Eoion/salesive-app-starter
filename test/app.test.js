// The whole server against a made-up Salesive. No network, no database.
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

Object.assign(process.env, {
    SALESIVE_CLIENT_ID: "app_mine",
    SALESIVE_CLIENT_SECRET: "sk_mine",
    SALESIVE_WEBHOOK_SECRET: "whsec_mine",
    SALESIVE_API_BASE: "https://api.salesive.test",
    SALESIVE_DASHBOARD_URL: "https://app.salesive.test",
    SALESIVE_SCOPES: "READ_NOTES WRITE_NOTES",
});
delete process.env.MONGODB_URI;
delete process.env.VERCEL;

const { createApp } = await import("../server/app.js");
const { store } = await import("../server/store.js");
const { callSalesiveApi, createPkce } = await import("../server/salesive.js");
const { __setJwksFetcher } = await import("../server/sessionToken.js");

// ── A made-up Salesive ────────────────────────────────────────────────────────
const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", { namedCurve: "prime256v1" });
__setJwksFetcher(async () => ({ keys: [{ ...publicKey.export({ format: "jwk" }), kid: "k", alg: "ES256", use: "sig" }] }));

const S = {};
const reset = () => Object.assign(S, { live: new Set(), refresh: new Set(), used: new Set(), codes: new Map(), installed: true, scope: "READ_NOTES WRITE_NOTES", n: 0, calls: [], delay: 0 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
function sessionToken(over = {}) {
    const now = Math.floor(Date.now() / 1000);
    const claims = { iss: "https://api.salesive.test", dest: "store1", aud: "app_mine", sub: "user1", role: "owner", purpose: "session", iat: now, nbf: now, exp: now + 60, jti: crypto.randomUUID(), installation: "i", ...over };
    const input = `${b64({ alg: "ES256", typ: "JWT", kid: "k" })}.${b64(claims)}`;
    return `${input}.${crypto.sign("sha256", Buffer.from(input), { key: privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
}
const reply = (status, body) => new Response(JSON.stringify(body), { status });
const refuse = (reason) => reply(400, { message: "invalid_grant", data: { reason } });
function pair() {
    S.n += 1;
    S.live.add(`a${S.n}`);
    S.refresh.add(`r${S.n}`);
    return reply(200, { access_token: `a${S.n}`, refresh_token: `r${S.n}`, expires_in: 3600, scope: S.scope });
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, options = {}) => {
    const u = new URL(url);
    if (u.hostname === "127.0.0.1") return realFetch(url, options);
    const body = options.body ? JSON.parse(options.body) : {};
    S.calls.push(`${options.method || "GET"} ${u.pathname} ${body.grant_type || ""}`.trim());
    if (u.pathname.includes(".well-known")) return reply(200, { authorization_endpoint: "https://app.salesive.test/apps/authorize", token_endpoint: "https://api.salesive.test/token" });
    if (u.pathname === "/token") {
        await new Promise((r) => setTimeout(r, S.delay));
        if (body.grant_type === "refresh_token") return S.refresh.delete(body.refresh_token) ? pair() : refuse();
        if (body.grant_type === "authorization_code") {
            const challenge = crypto.createHash("sha256").update(body.code_verifier).digest("base64url");
            return S.codes.get(body.code) === challenge ? pair() : refuse();
        }
        if (!S.installed) return refuse("not_installed");
        if (S.used.has(body.subject_token)) return refuse("token_used");
        S.used.add(body.subject_token);
        return pair();
    }
    if (!S.live.has(options.headers.Authorization.slice(7))) return reply(401, {});
    if (u.pathname === "/api/v1/app/context") return reply(200, { data: { store: { id: "store1", name: "Ada's", currency: { code: "GHS", symbol: "₵" } }, app: { slug: "note-app" } } });
    if (u.pathname.startsWith("/api/v1/notes")) return reply(200, { success: true, data: [{ _id: "n1" }] });
    return reply(404, {});
};

const server = createApp().listen(0);
test.after(() => {
    server.close();
    store.close();
});
const base = `http://127.0.0.1:${server.address().port}`;
const call = (path, { token = sessionToken(), ...o } = {}) =>
    realFetch(`${base}${path}`, { redirect: "manual", ...o, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json", ...o.headers } });
const openApp = async (token) => {
    const res = await call("/api/session", { method: "POST", token });
    return { status: res.status, body: await res.json() };
};
test.beforeEach(async () => {
    reset();
    await store.removeInstallation("store1");
});

// ── Install ───────────────────────────────────────────────────────────────────
test("our own link: install ends with the app open in the dashboard", async () => {
    const start = await call("/oauth/start?prompt=create", { token: null });
    const authorize = new URL(start.headers.get("location"));
    assert.equal(authorize.searchParams.get("prompt"), "create");
    S.codes.set("c1", authorize.searchParams.get("code_challenge"));
    const back = `/oauth/callback?code=c1&state=${authorize.searchParams.get("state")}`;
    const done = await call(back, { token: null });
    assert.equal(done.headers.get("location"), "https://app.salesive.test/apps/launch/note-app");
    assert.equal((await store.getInstallation("store1")).accessToken, "a1");
    // The state works once.
    assert.equal((await call(back, { token: null })).status, 200);
});

test("marketplace: the page reads the fragment and finishes the install", async () => {
    const { codeVerifier, codeChallenge } = createPkce();
    S.codes.set("c2", codeChallenge);
    const page = await (await call("/oauth/callback?code=c2&state=salesive", { token: null })).text();
    assert.match(page, /code_verifier/);
    const done = await call("/oauth/complete", { token: null, method: "POST", body: JSON.stringify({ code: "c2", verifier: codeVerifier }) });
    assert.equal((await done.json()).redirect, "https://app.salesive.test/apps/launch/note-app");
});

test("a wrong verifier or a missing code installs nothing", async () => {
    S.codes.set("c3", createPkce().codeChallenge);
    for (const body of [{ code: "c3", verifier: "wrong" }, { code: "c3" }, { code: { $ne: 1 }, verifier: "x" }]) {
        assert.equal((await call("/oauth/complete", { token: null, method: "POST", body: JSON.stringify(body) })).status, 400);
    }
    assert.equal((await call("/oauth/callback", { token: null })).status, 400);
    assert.equal(await store.getInstallation("store1"), null);
});

// ── Session ───────────────────────────────────────────────────────────────────
test("the first open trades the session token, and the next one reuses the app token", async () => {
    const first = await openApp();
    assert.equal(first.status, 200);
    assert.equal(first.body.data.store.currency.code, "GHS");
    assert.deepEqual(first.body.data.missingScopes, []);
    S.calls = [];
    assert.equal((await openApp()).status, 200);
    assert.equal(S.calls.some((c) => c.includes("/token")), false);
});

test("a store without the app hears not_installed, also when our saved token looks fresh", async () => {
    S.installed = false;
    assert.equal((await openApp()).body.code, "not_installed");
    S.installed = true;
    await openApp();
    S.installed = false;
    S.live.clear();
    assert.equal((await openApp()).body.code, "not_installed");
});

test("a used session token asks for a new one and doesn't say uninstalled", async () => {
    const token = sessionToken();
    S.used.add(token);
    const res = await openApp(token);
    assert.equal(res.status, 409);
    assert.equal(res.body.code, "session_stale");
});

test("a permission the store hasn't approved is reported, and gone after approval", async () => {
    S.scope = "READ_NOTES";
    assert.deepEqual((await openApp()).body.data.missingScopes, ["WRITE_NOTES"]);
    S.scope = "READ_NOTES WRITE_NOTES";
    assert.deepEqual((await openApp()).body.data.missingScopes, []);
});

test("no token, or another app's, reads nothing", async () => {
    await openApp();
    for (const token of [null, sessionToken({ aud: "app_other" }), sessionToken({ purpose: "mcp" })]) {
        assert.equal((await call("/api/notes", { token })).status, 401);
        assert.equal((await call("/api/session", { token, method: "POST" })).status, 401);
    }
});

test("the store comes from the token, never from the request", async () => {
    await openApp();
    const res = await call("/api/notes?shop=store1", { token: sessionToken({ dest: "store2" }) });
    assert.equal(res.status, 401);
    assert.equal((await res.json()).code, "token_dead");
});

// ── Tokens ────────────────────────────────────────────────────────────────────
test("calls at the same moment refresh once", async () => {
    await openApp();
    await store.updateInstallation("store1", { expiresAt: 1 });
    S.calls = [];
    const all = await Promise.all([1, 2, 3].map(() => callSalesiveApi("store1", "/api/v1/notes")));
    assert.ok(all.every((r) => r.ok));
    assert.equal(S.calls.filter((c) => c.includes("refresh_token")).length, 1);
});

test("losing a refresh race to another server uses its token", async () => {
    await openApp();
    await store.updateInstallation("store1", { expiresAt: 1 });
    S.refresh.clear();
    S.live.add("a99");
    S.delay = 50;
    const mine = callSalesiveApi("store1", "/api/v1/notes");
    setTimeout(() => store.updateInstallation("store1", { accessToken: "a99", refreshToken: "r99", expiresAt: Date.now() + 1e6 }), 100);
    assert.equal((await mine).ok, true);
    assert.equal((await store.getInstallation("store1")).tokenInvalidAt, null);
});

test("a dead token keeps the install, and opening the app repairs it", async () => {
    await openApp();
    S.live.clear();
    const res = await call("/api/notes");
    assert.equal((await res.json()).code, "token_dead");
    assert.ok(await store.getInstallation("store1"));
    assert.equal((await openApp()).status, 200);
    assert.equal((await call("/api/notes")).status, 200);
});

// ── Webhooks ──────────────────────────────────────────────────────────────────
const webhook = (event, secret = "whsec_mine") => {
    const body = JSON.stringify(event);
    return call("/webhooks", { token: null, method: "POST", body, headers: { "x-salesive-hmac-sha256": crypto.createHmac("sha256", secret).update(body).digest("base64") } });
};

test("an uninstall removes the store, and only with a good signature", async () => {
    await openApp();
    const event = { id: "e1", shopId: "store1", topic: "app/uninstalled" };
    assert.equal((await webhook(event, "wrong")).status, 401);
    assert.ok(await store.getInstallation("store1"));
    assert.equal((await webhook({ ...event, topic: "orders/placed" })).status, 200);
    assert.ok(await store.getInstallation("store1"));
    assert.equal((await webhook(event)).status, 200);
    assert.equal(await store.getInstallation("store1"), null);
});
