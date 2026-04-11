#!/bin/bash

echo "========================================="
echo "Starting Firefox Browser on Replit"
echo "========================================="

# Update and install dependencies
apt update
apt install -y firefox-esr xvfb x11vnc novnc websockify

# Start virtual display
Xvfb :99 -screen 0 1280x720x16 &
export DISPLAY=:99

# Wait for Xvfb to be ready
sleep 3

# Start VNC server
x11vnc -display :99 -forever -nopw -rfbport 5900 -shared &

# Find noVNC web directory (Nix path)
NOVNC_WEB=$(dirname $(which novnc 2>/dev/null) 2>/dev/null)/../share/webapps/novnc
if [ ! -d "$NOVNC_WEB" ]; then
    NOVNC_WEB=/usr/share/novnc
fi

# Start noVNC on port 8080
websockify --web "$NOVNC_WEB" 8080 localhost:5900 &

# Wait for services
sleep 5

# Start Firefox (software rendering to avoid GPU issues in container)
export LIBGL_ALWAYS_SOFTWARE=1
export MOZ_DISABLE_RDP_SANDBOX=1
firefox-esr --no-remote --new-window https://www.google.com &

echo "========================================="
echo "Firefox is running!"
echo "Click on the Webview tab to access it"
echo "========================================="

# Keep alive
while true; do
    sleep 60
done
