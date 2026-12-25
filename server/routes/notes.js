import { Router } from "express";
import { requireSession } from "../middleware/requireSession.js";
import { proxy, seg } from "./proxy.js";

// Notes, straight from the Salesive Apps API with this store's token.
//
//   GET    /api/notes       every note of the store, newest first (no paging upstream)
//   POST   /api/notes       { title, body }
//   GET    /api/notes/:id
//   PUT    /api/notes/:id   { title?, body? }
//   DELETE /api/notes/:id
const router = Router();
router.use(requireSession);

const NOTES = "/api/v1/notes";
const fields = ({ title, body } = {}) => ({ title, body });

router.get("/", (req, res, next) => proxy(req, res, next, { path: NOTES }));
router.post("/", (req, res, next) => proxy(req, res, next, { path: NOTES, method: "POST", body: fields(req.body) }));
router.get("/:id", (req, res, next) => proxy(req, res, next, { path: `${NOTES}/${seg(req.params.id)}` }));
router.put("/:id", (req, res, next) =>
    proxy(req, res, next, { path: `${NOTES}/${seg(req.params.id)}`, method: "PUT", body: fields(req.body) }),
);
router.delete("/:id", (req, res, next) =>
    proxy(req, res, next, { path: `${NOTES}/${seg(req.params.id)}`, method: "DELETE" }),
);

export default router;
