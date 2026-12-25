import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { NotebookPen, Plus, Search } from "lucide-react";
import { Button, cx, ErrorNotice, Notice } from "../components/ui.jsx";
import { onAppOpened } from "../lib/bridge.js";
import { timeAgo } from "../lib/format.js";
import { listNotes, toText } from "../lib/notes.js";
import NoteEditor from "./NoteEditor.jsx";

// The list, and the open note beside it. On a narrow screen only one shows at a time.
export default function Notes() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [notes, setNotes] = useState(null);
    const [error, setError] = useState(null);
    const [query, setQuery] = useState("");
    // A new note gets its real id on the first save. Its editor keeps the same key, or
    // it would start over while the merchant is typing.
    const [keys, setKeys] = useState({});
    const [draft, setDraft] = useState(0);
    const dirty = useRef(false);
    const known = useRef(null);
    known.current = notes;

    const load = useCallback(async () => {
        try {
            const next = await listNotes();
            // Someone else changed a note that isn't being edited here: reopen it fresh.
            for (const n of next) {
                const old = known.current?.find((o) => o._id === n._id);
                if (old && !dirty.current && (old.title !== n.title || old.body !== n.body)) {
                    setKeys((k) => ({ ...k, [n._id]: `${n._id}:${n.updatedAt}` }));
                }
            }
            if (!dirty.current) setNotes(next);
            setError(null);
        } catch (e) {
            setError(e);
        }
    }, []);

    useEffect(() => {
        load();
        const off = onAppOpened(load);
        window.addEventListener("focus", load);
        return () => {
            off?.();
            window.removeEventListener("focus", load);
        };
    }, [load]);

    const rows = useMemo(() => (notes || []).map((n) => ({ ...n, text: toText(n.body) })), [notes]);
    const q = query.trim().toLowerCase();
    const shown = q ? rows.filter((n) => `${n.title} ${n.text}`.toLowerCase().includes(q)) : rows;

    const startNew = () => {
        setDraft((d) => d + 1);
        navigate("/notes/new");
    };
    const onSaved = (note, isNew) => {
        setNotes((list) => {
            const old = list?.find((n) => n._id === note._id);
            // A save answers without the author's name, so keep what we had.
            const merged = { ...old, ...note, user: old?.user ?? note.user };
            return [merged, ...(list || []).filter((n) => n._id !== note._id)];
        });
        if (isNew) {
            setKeys((k) => ({ ...k, [note._id]: `new-${draft}` }));
            // Still on it? Give it its address. The merchant may have moved on already.
            if (window.location.pathname === "/notes/new") navigate(`/notes/${note._id}`, { replace: true });
        }
    };
    const onDeleted = (gone) => {
        setNotes((list) => (list || []).filter((n) => n._id !== gone));
        navigate("/", { replace: true });
    };

    if (!notes && error) return <Centre><ErrorNotice error={error} onRetry={load} /></Centre>;

    const open = id === "new" ? {} : notes?.find((n) => n._id === id);
    if (notes && !notes.length && !id) {
        return (
            <Centre>
                <Notice
                    icon={<NotebookPen className="h-7 w-7 text-ink-3" strokeWidth={1.6} aria-hidden="true" />}
                    title="No notes yet"
                    action={<Button variant="primary" onClick={startNew}>Write a note</Button>}
                >
                    Suppliers, prices, things to do. Everyone on your team can read and edit them.
                </Notice>
            </Centre>
        );
    }

    return (
        <div className="flex h-[100dvh]">
            <aside className={cx("w-full flex-col border-line md:flex md:w-80 md:shrink-0 md:border-r", id ? "hidden" : "flex")}>
                <div className="flex shrink-0 items-center gap-2 p-3">
                    <label className="relative min-w-0 flex-1">
                        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-3" aria-hidden="true" />
                        <input className="input pl-9" type="search" placeholder="Search notes" aria-label="Search notes" value={query} onChange={(e) => setQuery(e.target.value)} />
                    </label>
                    <Button variant="primary" onClick={startNew}>
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        New
                    </Button>
                </div>
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-4">
                    {!notes && <ListSkeleton />}
                    {notes && !shown.length && <p className="px-3 py-8 text-center text-[13px] text-ink-2">{q ? `Nothing matches "${query.trim()}".` : "No notes yet."}</p>}
                    <ul className="space-y-0.5">
                        {shown.map((n) => (
                            <li key={n._id}>
                                <button
                                    type="button"
                                    onClick={() => navigate(`/notes/${n._id}`)}
                                    aria-current={n._id === id ? "true" : undefined}
                                    className={cx("block w-full rounded-lg px-3 py-2.5 text-left transition-colors", n._id === id ? "bg-soft-2" : "hover:bg-soft")}
                                >
                                    <span className="block truncate font-medium">{n.title}</span>
                                    <span className="mt-0.5 flex gap-1.5 text-[13px] text-ink-3">
                                        <span className="shrink-0">{timeAgo(n.updatedAt)}</span>
                                        <span className="truncate">{n.text}</span>
                                    </span>
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            </aside>

            <main className={cx("min-w-0 flex-1", !id && "hidden md:block")}>
                {open ? (
                    <NoteEditor
                        key={id === "new" ? `new-${draft}` : keys[id] || id}
                        note={open}
                        dirtyRef={dirty}
                        onSaved={onSaved}
                        onDeleted={onDeleted}
                        onBack={() => navigate("/")}
                    />
                ) : (
                    <div className="flex h-full items-center justify-center">
                        {id && notes ? (
                            <Notice title="This note is gone" action={<Button onClick={() => navigate("/")}>See all notes</Button>}>
                                Someone may have deleted it.
                            </Notice>
                        ) : (
                            notes && <p className="text-[13px] text-ink-3">Pick a note to read or edit it.</p>
                        )}
                    </div>
                )}
            </main>
        </div>
    );
}

const Centre = ({ children }) => <main className="flex min-h-[100dvh] items-center justify-center">{children}</main>;

const ListSkeleton = () => (
    <div className="space-y-5 px-3 py-3" role="status" aria-label="Loading notes">
        {[60, 45, 70, 50].map((w) => (
            <div key={w} className="space-y-2">
                <div className="skeleton h-3.5" style={{ width: `${w}%` }} />
                <div className="skeleton h-3 w-11/12" />
            </div>
        ))}
    </div>
);
