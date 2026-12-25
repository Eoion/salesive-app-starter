import { marked } from "marked";
import { api } from "./api.js";

export const listNotes = () => api("/notes").then((d) => (Array.isArray(d) ? d : []));
export const createNote = (note) => api("/notes", { method: "POST", body: note });
export const updateNote = (id, note) => api(`/notes/${id}`, { method: "PUT", body: note });
export const deleteNote = (id) => api(`/notes/${id}`, { method: "DELETE" });

// A note is saved as HTML by this editor and the dashboard, or as Markdown by other
// tools. marked turns Markdown into HTML and leaves HTML alone.
export function toHtml(body) {
    try {
        return marked.parse(String(body || ""), { breaks: true });
    } catch {
        return String(body || "");
    }
}

// The words of a note, for its line in the list and for search. DOMParser never runs
// scripts or loads pictures.
export function toText(body) {
    const doc = new DOMParser().parseFromString(toHtml(body), "text/html");
    for (const el of doc.body.querySelectorAll("p,li,h1,h2,h3,h4,blockquote,pre,br")) el.append(" ");
    return doc.body.textContent.replace(/\s+/g, " ").trim();
}

export const isBlank = ({ title, body }) => !title.trim() && !toText(body);

// The API needs both fields, so an unnamed note gets a name.
export const toSave = ({ title, body }) => ({ title: title.trim() || "Untitled note", body: body || "<p></p>" });
