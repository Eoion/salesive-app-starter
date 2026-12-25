import oauthRouter from "./oauth.js";
import sessionRouter from "./session.js";
import notesRouter from "./notes.js";
import webhookRouter from "./webhooks.js";
import { notFound } from "../middleware/notFound.js";

// Every backend route, mounted before the front end.
//
//   /oauth/*            install (start, callback, complete)
//   POST /webhooks      signed store events
//   POST /api/session   first call of the front end: who and which store
//   /api/notes          this app's own feature. Replace it with yours.
export function registerRoutes(app) {
    app.use("/webhooks", webhookRouter());
    app.use("/oauth", oauthRouter());
    app.use("/api/session", sessionRouter);
    app.use("/api/notes", notesRouter);

    // Unknown backend paths answer in JSON instead of falling through to the page.
    app.use(["/api", "/oauth", "/webhooks"], notFound);
}
