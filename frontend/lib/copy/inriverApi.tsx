// The browser that logs into inRiver runs on Render, not here — Vercel
// functions cap out at ~10s and an SSO login takes as long as a human takes.
const SCRAPER_BASE = process.env.NEXT_PUBLIC_SCRAPER_URL ?? "";

export const scraperConfigured = !!SCRAPER_BASE;

// noVNC's own client, served by the scraper, pointed at the WebSocket bridge.
export const vncUrl = () =>
  `${SCRAPER_BASE}/vnc/vnc.html?autoconnect=1&resize=scale&reconnect=1&path=websockify`;

export type SessionStatus = "starting" | "waiting-for-login" | "exporting" | "ready" | "error";

async function detailOf(res: Response, fallback: string): Promise<string> {
  const body = await res.json().catch(() => null);
  return body?.detail || `${fallback}: ${res.status}`;
}

/** Boots a remote browser on inRiver's login page. */
export async function startInriverSession(series: string): Promise<string> {
  const res = await fetch(`${SCRAPER_BASE}/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ series }),
  });
  if (!res.ok) throw new Error(await detailOf(res, "Couldn't start the browser"));
  return (await res.json()).session_id;
}

/** Frees the single browser slot when the user backs out. */
export async function endInriverSession(id: string): Promise<void> {
  await fetch(`${SCRAPER_BASE}/session/${id}`, { method: "DELETE" }).catch(() => {});
}

export async function getSessionStatus(
  id: string
): Promise<{ status: SessionStatus; detail: string }> {
  const res = await fetch(`${SCRAPER_BASE}/session/${id}`);
  if (!res.ok) throw new Error(await detailOf(res, "Lost the session"));
  return res.json();
}

/**
 * Pulls the finished export down as a File, shaped so it drops into the same
 * handler as a dragged-in upload — the wizard can't tell the difference.
 */
export async function getSessionFile(id: string, series: string): Promise<File> {
  const res = await fetch(`${SCRAPER_BASE}/session/${id}/file`);
  if (!res.ok) throw new Error(await detailOf(res, "Couldn't download the export"));
  const blob = await res.blob();
  return new File([blob], `${series.trim().toUpperCase()}-PIM.xlsx`, { type: blob.type });
}
