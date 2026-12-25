import { useEffect, useRef, useState } from "react";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Placeholder from "@tiptap/extension-placeholder";
import LinkMark from "@tiptap/extension-link";
import { ArrowLeft, Bold, Heading2, Italic, Link2, List, ListOrdered, Quote, Strikethrough, Trash2 } from "lucide-react";
import { Button, Confirm, cx, IconButton, useToast } from "../components/ui.jsx";
import { timeAgo } from "../lib/format.js";
import { createNote, deleteNote, isBlank, toHtml, toSave, updateNote } from "../lib/notes.js";

const SAVE_AFTER_MS = 700;

// One open note. It saves by itself a moment after the typing stops, and when it closes.
export default function NoteEditor({ note, dirtyRef, onSaved, onDeleted, onBack }) {
    const toast = useToast();
    const [title, setTitle] = useState(note.title || "");
    const [status, setStatus] = useState("idle"); // idle | saving | saved | failed
    const [asking, setAsking] = useState(false);
    const [deleting, setDeleting] = useState(false);

    // Kept in a ref: saving must see the newest text, also after the editor is closed.
    const doc = useRef({ id: note._id || null, title: note.title || "", body: note.body || "", dirty: false, busy: null, timer: null, gone: false });
    const saved = useRef(onSaved);
    saved.current = onSaved;

    // One save at a time. Typing during a save starts another one when it ends.
    async function save() {
        const d = doc.current;
        clearTimeout(d.timer);
        if (d.busy) await d.busy;
        if (!d.dirty || d.gone || (!d.id && isBlank(d))) return;
        d.dirty = false;
        setStatus("saving");
        d.busy = (async () => {
            const isNew = !d.id;
            try {
                const result = isNew ? await createNote(toSave(d)) : await updateNote(d.id, toSave(d));
                d.id = result._id;
                if (!d.dirty) dirtyRef.current = false;
                saved.current(result, isNew);
                setStatus("saved");
            } catch (e) {
                d.dirty = true;
                setStatus("failed");
                toast(e.message, "error");
            } finally {
                d.busy = null;
            }
        })();
        await d.busy;
    }

    function change(fields) {
        const d = doc.current;
        Object.assign(d, fields, { dirty: true });
        dirtyRef.current = true;
        clearTimeout(d.timer);
        d.timer = setTimeout(save, SAVE_AFTER_MS);
    }

    useEffect(() => {
        const d = doc.current;
        const flush = () => document.visibilityState === "hidden" && save();
        document.addEventListener("visibilitychange", flush);
        return () => {
            document.removeEventListener("visibilitychange", flush);
            clearTimeout(d.timer);
            save().finally(() => {
                dirtyRef.current = false;
            });
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const editor = useEditor({
        extensions: [StarterKit, Placeholder.configure({ placeholder: "Start writing" }), LinkMark.configure({ openOnClick: false, autolink: true })],
        content: toHtml(note.body),
        editorProps: { attributes: { class: "note min-h-[50vh] pb-24 outline-none", "aria-label": "Note" } },
        onUpdate: ({ editor: e }) => change({ body: e.getHTML() }),
    });

    async function remove() {
        const d = doc.current;
        setDeleting(true);
        clearTimeout(d.timer);
        if (d.busy) await d.busy;
        try {
            if (d.id) await deleteNote(d.id);
            d.gone = true;
            dirtyRef.current = false;
            onDeleted(d.id);
            toast("Note deleted");
        } catch (e) {
            setDeleting(false);
            setAsking(false);
            toast(e.message, "error");
        }
    }

    const label = { saving: "Saving", saved: "Saved", failed: "Not saved" }[status];
    const author = note.user?.name;
    return (
        <div className="flex h-full animate-fade-in flex-col">
            <header className="flex h-[60px] shrink-0 items-center gap-1 border-b border-line px-3">
                <IconButton label="All notes" className="md:hidden" onClick={onBack}>
                    <ArrowLeft className="h-[18px] w-[18px]" />
                </IconButton>
                <Toolbar editor={editor} />
                <span className={cx("ml-auto shrink-0 px-1 text-xs", status === "failed" ? "font-medium text-red-700" : "text-ink-3")} role="status">
                    {label}
                </span>
                {status === "failed" && <Button onClick={save}>Retry</Button>}
                <IconButton label="Delete note" onClick={() => (doc.current.id ? setAsking(true) : onBack())}>
                    <Trash2 className="h-4 w-4" />
                </IconButton>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                <div className="mx-auto max-w-2xl px-5 pt-6 md:px-8">
                    <input
                        className="w-full bg-transparent text-xl font-semibold tracking-tight outline-none placeholder:text-ink-3 focus-visible:ring-0"
                        placeholder="Title"
                        aria-label="Title"
                        autoFocus={!note._id}
                        maxLength={200}
                        value={title}
                        onChange={(e) => {
                            setTitle(e.target.value);
                            change({ title: e.target.value });
                        }}
                        onKeyDown={(e) => {
                            if (e.key !== "Enter") return;
                            e.preventDefault();
                            editor?.commands.focus("start");
                        }}
                    />
                    {note._id && (
                        <p className="mb-4 mt-1 text-[13px] text-ink-3">
                            {author ? `${author}, ` : ""}edited {timeAgo(note.updatedAt).toLowerCase()}
                        </p>
                    )}
                    {!note._id && <div className="h-3" />}
                    <EditorContent editor={editor} />
                </div>
            </div>
            <Confirm open={asking} title="Delete this note?" confirmLabel="Delete" busy={deleting} onConfirm={remove} onClose={() => setAsking(false)}>
                It disappears for everyone on your team.
            </Confirm>
        </div>
    );
}

const TOOLS = [
    ["Bold", Bold, "bold", (c) => c.toggleBold()],
    ["Italic", Italic, "italic", (c) => c.toggleItalic()],
    ["Strikethrough", Strikethrough, "strike", (c) => c.toggleStrike(), true],
    ["Heading", Heading2, "heading", (c) => c.toggleHeading({ level: 2 })],
    ["Bullet list", List, "bulletList", (c) => c.toggleBulletList()],
    ["Numbered list", ListOrdered, "orderedList", (c) => c.toggleOrderedList(), true],
    ["Quote", Quote, "blockquote", (c) => c.toggleBlockquote(), true],
];

function Toolbar({ editor }) {
    const [url, setUrl] = useState(null); // null: closed
    if (!editor) return null;

    if (url !== null) {
        const apply = (e) => {
            e.preventDefault();
            const c = editor.chain().focus().extendMarkRange("link");
            const href = url.trim();
            if (!href) c.unsetLink().run();
            else {
                const full = /^(https?:|mailto:|tel:)/i.test(href) ? href : `https://${href}`;
                if (editor.state.selection.empty && !editor.isActive("link")) c.insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href: full } }] }).run();
                else c.setLink({ href: full }).run();
            }
            setUrl(null);
        };
        return (
            <form className="flex min-w-0 flex-1 items-center gap-2" onSubmit={apply}>
                <input
                    className="input"
                    placeholder="Paste a link"
                    aria-label="Link"
                    autoFocus
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    onKeyDown={(e) => e.key === "Escape" && setUrl(null)}
                />
                <button type="submit" className="btn-secondary">{editor.isActive("link") && !url.trim() ? "Remove" : "Add"}</button>
            </form>
        );
    }

    const tool = (label, Icon, active, run, wide) => (
        <button
            key={label}
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={active}
            onMouseDown={(e) => e.preventDefault()} // keep the cursor in the note
            onClick={run}
            className={cx("h-8 w-8 items-center justify-center rounded-md transition-colors", wide ? "hidden sm:inline-flex" : "inline-flex", active ? "bg-brand-soft text-brand" : "text-ink-2 hover:bg-soft-2 hover:text-ink")}
        >
            <Icon className="h-4 w-4" aria-hidden="true" />
        </button>
    );
    return (
        <div className="flex items-center gap-0.5" role="toolbar" aria-label="Formatting">
            {TOOLS.map(([label, Icon, mark, run, wide]) => tool(label, Icon, editor.isActive(mark), () => run(editor.chain().focus()).run(), wide))}
            {tool("Link", Link2, editor.isActive("link"), () => setUrl(editor.getAttributes("link").href || ""))}
        </div>
    );
}
