# Salesive app starter

A small, complete [Salesive](https://salesive.com) app to copy. It manages a store's notes, the same notes the merchant sees in the dashboard. Around that sits everything an app needs:

- **Install** with OAuth 2.1 and PKCE, from your own link or the Salesive marketplace. Both end with the app open.
- **Session tokens** that prove the store and the user on every request. No cookies, so it works in browsers that block them inside a frame.
- **Webhooks** with checked signatures, including uninstall and the request to erase a store's data.
- **Token refresh** that survives requests arriving together.
- **Screens for every state:** loading, not installed, new permission needed, error, empty.

React and Tailwind in front, Express behind, one port. It runs as one Node process or on Vercel.

## Quick start

You need Node.js 20 or newer.

```bash
npm install
cp .env.example .env    # then fill it in
npm run dev             # http://localhost:3000
npm test                # no network, no database
```

The front end reloads as you type. Restart after a change in `server/`.

**In the developer dashboard:**

1. Create an app. Copy its client ID, client secret and webhook secret into `.env`.
2. Start a tunnel to port 3000 and put its https address in `APP_BASE_URL`.
3. Set the app URL to that address, the webhook URL to `<address>/webhooks`, and add `<address>/oauth/callback` as a redirect URI.
4. Install the app on a development store and open it from Apps.

The app runs inside the dashboard. Opened on its own it only shows a link back.

## How a request works

```
Dashboard ── session token (60 seconds) ──▶ your page ── Bearer ──▶ your server ── app token ──▶ Salesive API
```

1. `client/src/lib/api.js` asks the dashboard for a session token and sends it with every call.
2. `requireSession` checks the signature and sets `req.shop` and `req.salesiveUser`. **Only trust these.** The `shop` in the page address is a hint that anyone can change.
3. `callSalesiveApi(req.shop, path)` calls Salesive with that store's app token and refreshes it when needed. The app token never reaches the browser.

When the app opens, `POST /api/session` returns the store and any permission that is missing. If there is no working app token, it trades the session token for one, so nobody has to install again.

A dead token does not mean the app was removed. Only the `app/uninstalled` webhook does.

## Make it yours

| To change | Edit |
| --- | --- |
| Name, icon and first words | `APP` in `client/src/App.jsx`, `client/src/assets/icon.png` |
| Permissions | `SALESIVE_SCOPES` |
| What the server offers | copy `server/routes/notes.js`, mount it in `server/routes/index.js` |
| What happens after an install | `oauthRouter({ onInstalled })` in `server/routes/index.js` |
| What happens on a store event | `webhookRouter({ onEvent, onErase })` in `server/routes/index.js` |
| Screens | `client/src/screens`, with the parts in `client/src/components/ui.jsx` |

`client/src/lib/bridge.js` lists what the dashboard can do for you, such as opening one of its pages or its file picker.

## Layout

```
api/index.js              Vercel entry
server/index.js           Node entry
server/app.js             the Express app, shared by both
server/salesive.js        PKCE, tokens, refresh, API calls
server/sessionToken.js    checks session tokens
server/store.js           installs, in memory or MongoDB
server/routes/            oauth, session, webhooks, notes
client/                   the front end
test/                     node --test
```

The front end stays in `client/` on purpose. With `index.html` at the top, a host can take this for a static site and never start the server.

## Deploy

**Node host** (Render, Fly, a server): `npm run build`, then `npm start`.

**Vercel:** import the repository with the preset "Other". `vercel.json` does the rest. `MONGODB_URI` is required there, because instances share no memory. Set `APP_BASE_URL` to your production address, not a preview one.

Then register the new address on your app as in the quick start.

## Before real stores use it

- Set `MONGODB_URI`, so installs survive a restart.
- Encrypt the app tokens in `server/store.js`. They are stored as they are to keep the sample readable.
- Erase what you keep about a store in `onErase`.
- Handle an event twice without harm. Salesive sends it again when you don't answer in time.

Guides: [docs.salesive.com/apps](https://docs.salesive.com/apps/overview)
