# Base image already carries Chromium + its system libs.
FROM mcr.microsoft.com/playwright/python:v1.49.1-noble

# Xvfb gives Chromium a screen to draw on, x11vnc exports that screen, and
# novnc is the browser-side client the app serves from /vnc.
RUN apt-get update && apt-get install -y --no-install-recommends \
        xvfb x11vnc novnc \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY requirements.txt .
# --ignore-installed: some of these deps are already present as Debian
# packages with no RECORD file, which pip refuses to uninstall. Installing
# over them instead of replacing them is what works here.
RUN pip install --no-cache-dir --ignore-installed -r requirements.txt
COPY main.py start.sh ./
RUN chmod +x start.sh

CMD ["./start.sh"]
