"""
inRiver PIM fetcher.

The browser runs here on the server, but you can see it: x11vnc exports the
virtual display and this app bridges it to your page over a WebSocket. So the
SSO/Google login is done by a human in the streamed view, and the script takes
over once you're through. No password ever reaches this service.
"""
import asyncio
import os
import uuid
import time
from dataclasses import dataclass, field

from fastapi import FastAPI, HTTPException, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
from playwright.async_api import async_playwright, TimeoutError as PWTimeout

# ---------------------------------------------------------------------------
# SITE-SPECIFIC BITS — fill in from your inRiver tenant (F12 -> Elements).
# Only the two below matter now; login is manual, so no field selectors.
# ---------------------------------------------------------------------------
# No default: a guessed URL just fails as an unreadable DNS error later.
INRIVER_URL = os.environ.get("INRIVER_URL", "").strip()
SEL_LOGGED_IN = "text=Products"        # something visible only after login
SEL_SEARCH = "input[placeholder*='Search']"
SEL_EXPORT = "text=Export to Excel"    # the button that produces the .xlsx
# ---------------------------------------------------------------------------

LOGIN_WAIT = 300_000   # 5 min for a human to get through SSO + MFA
STEP_TIMEOUT = 60_000
SESSION_TTL = 360      # seconds before an abandoned session is reaped
VNC_HOST, VNC_PORT = "127.0.0.1", 5900


LIVE = ("starting", "waiting-for-login", "exporting")


@dataclass
class Session:
    series: str
    status: str = "starting"   # -> waiting-for-login -> exporting -> ready | error
    detail: str = ""
    xlsx: bytes | None = None
    started: float = field(default_factory=time.monotonic)
    task: asyncio.Task | None = field(default=None, repr=False)

    @property
    def stale(self) -> bool:
        # An abandoned tab must not hold the browser hostage forever.
        return self.status in LIVE and time.monotonic() - self.started > SESSION_TTL


def friendly(msg: str) -> str:
    """Playwright errors carry a multi-line call log that means nothing to
    whoever is trying to sign in. Keep the first line, and translate the
    failures we actually expect."""
    head = (msg or "").split("Call log:")[0].strip().splitlines()
    head = head[0] if head else ""
    if "has been closed" in head or "Target closed" in head:
        return "The remote browser shut down before sign-in finished — it may have run out of memory. Try again."
    if "ERR_NAME_NOT_RESOLVED" in head:
        return f"Can't reach {INRIVER_URL} — check INRIVER_URL, and that the server can see inRiver."
    if "ERR_CONNECTION" in head or "ERR_TIMED_OUT" in head:
        return "Couldn't connect to inRiver. It may be unreachable from this server."
    return head or "Something went wrong opening inRiver."


def reap() -> None:
    """Drops sessions nobody came back for, freeing the single browser slot."""
    for sid, sess in list(SESSIONS.items()):
        if sess.stale:
            if sess.task:
                sess.task.cancel()
            SESSIONS.pop(sid, None)


# ponytail: one session at a time — a single Xvfb display and one Chromium is
# all Render's free box fits. Give each session its own display when it's paid.
SESSIONS: dict[str, Session] = {}

app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    # A trailing slash never matches an Origin header, and it's the easiest
    # thing in the world to paste one in.
    allow_origins=[
        o.strip().rstrip("/") for o in os.environ.get("ALLOWED_ORIGINS", "*").split(",") if o.strip()
    ],
    allow_methods=["*"],
    allow_headers=["*"],
)

# noVNC's own web client, shipped by the distro package — nothing to write.
# It only exists inside the Docker image, so say so plainly when running on a
# dev machine rather than serving a bare 404.
NOVNC_DIR = next(
    (d for d in ("/usr/share/novnc", "/usr/share/webapps/novnc", "/usr/share/novnc/utils")
     if os.path.isfile(os.path.join(d, "vnc.html"))),
    "",
)
HAS_NOVNC = bool(NOVNC_DIR)
if HAS_NOVNC:
    app.mount("/vnc", StaticFiles(directory=NOVNC_DIR, html=True), name="vnc")
else:
    @app.get("/vnc/{_path:path}")
    def no_novnc(_path: str):
        raise HTTPException(
            501,
            "The streamed view only exists in the Docker image. Running locally, "
            "Chromium opens as a real window on your desktop — sign in there.",
        )


async def run_session(sess: Session) -> None:
    """Opens inRiver on the shared display, waits for the human to finish the
    SSO login, then does the search and export."""
    async with async_playwright() as pw:
        # Headed on purpose: headless has nothing for x11vnc to show, and
        # Google refuses headless sign-ins anyway.
        browser = await pw.chromium.launch(
            headless=False,
            args=["--disable-dev-shm-usage", "--disable-gpu", "--no-sandbox",
                  "--start-maximized", "--window-size=1280,800"],
        )
        try:
            page = await (await browser.new_context(
                accept_downloads=True, no_viewport=True
            )).new_page()

            await page.goto(INRIVER_URL, timeout=STEP_TIMEOUT)
            sess.status = "waiting-for-login"
            await page.wait_for_selector(SEL_LOGGED_IN, timeout=LOGIN_WAIT)

            sess.status = "exporting"
            page.set_default_timeout(STEP_TIMEOUT)
            await page.fill(SEL_SEARCH, sess.series)
            await page.keyboard.press("Enter")

            async with page.expect_download() as dl:
                await page.click(SEL_EXPORT)
            sess.xlsx = await (await (await dl.value).path()).read_bytes()
            sess.status = "ready"

        except PWTimeout:
            # Which step timed out has to be read before status is overwritten.
            sess.detail = (
                "Timed out waiting for the sign-in."
                if sess.status == "waiting-for-login"
                else "Couldn't open the inRiver login page."
                if sess.status == "starting"
                else "inRiver didn't respond — check the export selectors."
            )
            sess.status = "error"
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            sess.status, sess.detail = "error", friendly(str(exc))
        finally:
            await browser.close()


class StartRequest(BaseModel):
    series: str


@app.get("/")
@app.get("/health")
def health():
    return {
        "ok": True,
        "streamed_view": HAS_NOVNC,
        # Where the client was found, and what's actually on disk — the only
        # way to see inside a free instance, which has no shell access.
        "novnc_dir": NOVNC_DIR or None,
        "novnc_listing": sorted(os.listdir("/usr/share/novnc"))[:20]
        if os.path.isdir("/usr/share/novnc")
        else None,
        "inriver_url": INRIVER_URL or None,
        "active_sessions": sum(s.status in LIVE for s in SESSIONS.values()),
        "allowed_origins": os.environ.get("ALLOWED_ORIGINS", "*"),
    }


@app.post("/session")
async def start_session(req: StartRequest):
    if not INRIVER_URL:
        raise HTTPException(500, "INRIVER_URL isn't set — point it at your inRiver login page.")
    if not req.series.strip():
        raise HTTPException(400, "Series number is required.")
    reap()
    if any(s.status in LIVE for s in SESSIONS.values()):
        raise HTTPException(409, "Someone else is using the browser — try again in a minute.")

    sid = uuid.uuid4().hex
    sess = SESSIONS[sid] = Session(series=req.series.strip())
    sess.task = asyncio.create_task(run_session(sess))
    return {"session_id": sid}


@app.delete("/session/{sid}")
def end_session(sid: str):
    """Called when the user closes the panel, so the next person isn't blocked."""
    sess = SESSIONS.pop(sid, None)
    if sess and sess.task:
        sess.task.cancel()
    return {"ok": True}


@app.get("/session/{sid}")
def session_status(sid: str):
    sess = SESSIONS.get(sid) or _missing()
    return {"status": sess.status, "detail": sess.detail}


@app.get("/session/{sid}/file")
def session_file(sid: str):
    sess = SESSIONS.get(sid) or _missing()
    if not sess.xlsx:
        raise HTTPException(409, f"Not ready ({sess.status}).")
    data, series = sess.xlsx, sess.series
    SESSIONS.pop(sid, None)          # one-shot; frees the slot immediately
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{series}-PIM.xlsx"'},
    )


def _missing():
    raise HTTPException(404, "Session expired — start again.")


@app.websocket("/websockify")
async def vnc_bridge(ws: WebSocket):
    """Bridges noVNC's WebSocket to x11vnc's TCP socket, so the whole thing
    lives behind the one port Render gives us."""
    # Older noVNC asks for the "binary" subprotocol, newer builds ask for
    # none. Echoing back one the client never offered kills the connection.
    offered = ws.scope.get("subprotocols") or []
    await ws.accept(subprotocol="binary" if "binary" in offered else None)
    try:
        reader, writer = await asyncio.open_connection(VNC_HOST, VNC_PORT)
    except OSError:
        await ws.close(code=1011)
        return

    async def to_vnc():
        while True:
            writer.write(await ws.receive_bytes())
            await writer.drain()

    async def to_client():
        while data := await reader.read(65536):
            await ws.send_bytes(data)

    try:
        await asyncio.gather(to_vnc(), to_client())
    except Exception:
        pass
    finally:
        writer.close()
