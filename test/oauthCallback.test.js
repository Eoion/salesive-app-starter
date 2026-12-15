import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";

process.env.SALESIVE_CLIENT_ID = "app_test";
process.env.SALESIVE_CLIENT_SECRET = "test-secret";
delete process.env.MONGODB_URI;

const { default: oauthRouter } = await import("../server/routes/oauth.js");

const realFetch = globalThis.fetch;
const json = (body) => ({ ok: true, status: 200, json: async () => body });
globalThis.fetch = async (url, options) => {
    const href = String(url);
    if (href.includes("/.well-known/")) {
        return json({
            authorization_endpoint: "https://app.salesive.test/apps/authorize",
            token_endpoint: "https://api.salesive.test/token",
        });
    }
    if (href === "https://api.salesive.test/token") {
        // Like the real endpoint: tokens only, no store.
        return json({ access_token: "a", refresh_token: "r", expires_in: 3600 });
    }
    if (href.endsWith("/api/v1/app/context")) {
        return json({ data: { store: { id: "store1" }, user: { id: "user1" } } });
    }
    return realFetch(url, options);
};

test("a signup with no ?shop= finishes on the token's own store", async (t) => {
    const app = express();
    app.use("/oauth", oauthRouter);
    const server = app.listen(0);
    t.after(() => server.close());
    const base = `http://127.0.0.1:${server.address().port}`;

    const start = await realFetch(`${base}/oauth/start?prompt=create`, {
        redirect: "manual",
    });
    const authorize = new URL(start.headers.get("location"));
    assert.equal(authorize.searchParams.get("prompt"), "create");

    const state = authorize.searchParams.get("state");
    const done = await realFetch(`${base}/oauth/callback?code=c&state=${state}`, {
        redirect: "manual",
    });
    assert.equal(done.status, 302);
    assert.equal(done.headers.get("location"), "/?shop=store1&installed=1");
});
