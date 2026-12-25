import { Navigate, Route, Routes } from "react-router-dom";
import { SessionProvider } from "./lib/session.jsx";
import { ToastProvider } from "./components/ui.jsx";
import Gate from "./components/Gate.jsx";
import Notes from "./screens/Notes.jsx";
import icon from "./assets/icon.png";

// Your app's name and words for the screens that come before it runs.
const APP = {
    name: "Notes",
    icon,
    pitch: "Keep notes about your store in one place, shared with your team.",
    approval: "Notes needs permission to read and write your store's notes.",
};

// Client routes. Keep them clear of the backend's /api, /oauth and /webhooks.
export default function App() {
    return (
        <SessionProvider>
            <ToastProvider>
                <Gate app={APP}>
                    <Routes>
                        <Route path="/" element={<Notes />} />
                        <Route path="/notes/:id" element={<Notes />} />
                        <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                </Gate>
            </ToastProvider>
        </SessionProvider>
    );
}
