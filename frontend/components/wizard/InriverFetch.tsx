"use client";

import { useEffect, useRef, useState } from "react";
import {
  endInriverSession,
  getSessionFile,
  getSessionStatus,
  startInriverSession,
  vncUrl,
  SessionStatus,
} from "../../lib/inriverApi";
import WizardLoading from "./WizardLoading";

const POLL_MS = 2000;

const STATUS_TEXT: Record<SessionStatus, string> = {
  starting: "Opening inRiver on the server…",
  "waiting-for-login": "Sign in to inRiver in the window below — including any code on your phone.",
  exporting: "Signed in. Pulling the sheet…",
  ready: "Got it.",
  error: "",
};

/**
 * Drives a remote browser session: the user signs into inRiver inside the
 * streamed view, then the export comes back as a File and joins the normal
 * upload path.
 */
export default function InriverFetch({ onFile }: { onFile: (file: File) => void }) {
  const [open, setOpen] = useState(false);
  const [series, setSeries] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [status, setStatus] = useState<SessionStatus | null>(null);
  const [error, setError] = useState("");
  const onFileRef = useRef(onFile);
  onFileRef.current = onFile;
  const screenRef = useRef<HTMLIFrameElement>(null);

  // noVNC only receives keystrokes while the iframe holds focus, and mounting
  // it inside the page doesn't give it any.
  const focusScreen = () => screenRef.current?.focus();

  useEffect(() => {
    if (!sessionId || status === "ready" || status === "error") return;

    let cancelled = false;
    const timer = setInterval(async () => {
      try {
        const { status: next, detail } = await getSessionStatus(sessionId);
        if (cancelled) return;
        setStatus(next);
        if (next === "error") setError(detail || "The browser gave up.");
        if (next === "ready") {
          onFileRef.current(await getSessionFile(sessionId, series));
        }
      } catch (err) {
        if (cancelled) return;
        setStatus("error");
        setError(err instanceof Error ? err.message : "Lost the browser session.");
      }
    }, POLL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [sessionId, status, series]);

  const [starting, setStarting] = useState(false);

  const start = async () => {
    if (starting) return;
    setStarting(true);
    setError("");
    setStatus("starting");
    try {
      setSessionId(await startInriverSession(series));
    } catch (err) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Couldn't reach the server.");
    } finally {
      setStarting(false);
    }
  };

  const reset = () => {
    if (sessionId) endInriverSession(sessionId);
    setSessionId("");
    setStatus(null);
    setError("");
  };

  if (!open) {
    return (
      <div className="inriver-fetch">
        <button className="inriver-toggle" onClick={() => setOpen(true)}>
          Or pull it straight from inRiver
        </button>
      </div>
    );
  }

  return (
    <div className="inriver-fetch">
      {!sessionId ? (
        <>
          <input
            className="inriver-input"
            placeholder="Series No"
            value={series}
            onChange={(e) => setSeries(e.target.value)}
          />
          <button
            className="btn-ashley-primary"
            disabled={!series.trim() || starting}
            onClick={start}
          >
            {starting ? "Opening…" : "Open inRiver"}
          </button>
          <p className="inriver-note">
            You sign in yourself in the next step — we never see your password.
          </p>
        </>
      ) : status === "error" ? (
        <>
          <p className="inriver-error">{error}</p>
          <button className="inriver-toggle" onClick={reset}>
            Try again
          </button>
        </>
      ) : status === "starting" ? (
        <WizardLoading tagline={STATUS_TEXT.starting} />
      ) : status === "exporting" ? (
        <WizardLoading tagline={STATUS_TEXT.exporting} />
      ) : (
        <div className="inriver-overlay" onMouseDown={focusScreen}>
          <div className="inriver-overlay-bar">
            <span>{STATUS_TEXT["waiting-for-login"]}</span>
            <button className="inriver-close" onClick={reset} aria-label="Close">
              ✕
            </button>
          </div>
          {/* The browser itself, running on the server. */}
          <iframe
            ref={screenRef}
            className="inriver-screen"
            src={vncUrl()}
            title="inRiver sign-in"
            allow="clipboard-read; clipboard-write"
            onLoad={focusScreen}
          />
        </div>
      )}
    </div>
  );
}
