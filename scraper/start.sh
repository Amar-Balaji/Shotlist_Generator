#!/bin/bash
set -e

# A restarted container leaves this behind, and Xvfb refuses to reuse :99.
rm -f /tmp/.X99-lock

Xvfb :99 -screen 0 1280x800x24 -nolisten tcp &
export DISPLAY=:99

# x11vnc exits immediately if the display isn't up yet, so wait for its socket
# rather than racing it.
for _ in $(seq 1 50); do
  [ -e /tmp/.X11-unix/X99 ] && break
  sleep 0.2
done

# Loopback only — the app proxies it, so this port is never reachable outside.
x11vnc -display :99 -forever -shared -nopw -localhost -rfbport 5900 -quiet &

exec uvicorn main:app --host 0.0.0.0 --port "${PORT:-8000}" --workers 1
