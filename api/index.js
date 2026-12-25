import { createApp } from "../server/app.js";
import { initStore } from "../server/store.js";
import { warnMissingConfig } from "../server/config.js";

// Entry point for Vercel. vercel.json sends /api, /oauth and /webhooks here, and the CDN
// serves everything else from dist/. MONGODB_URI is required: instances share no memory.
warnMissingConfig();
await initStore(); // once per cold start

export default createApp();
