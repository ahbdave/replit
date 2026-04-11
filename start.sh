#!/bin/bash

echo "========================================="
echo "Starting Firefox Browser on Replit"
echo "========================================="

# Update and install dependencies
apt update
apt install -y firefox-esr xvfb x11vnc novnc websockify

# Create persistent Firefox profile directory
mkdir -p "$HOME/ff_profile"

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

# Start noVNC on port 6800
websockify --web "$NOVNC_WEB" 6800 localhost:5900 &

# Wait for services
sleep 5

# Start Firefox (software rendering to avoid GPU issues in container)
export LIBGL_ALWAYS_SOFTWARE=1
export MOZ_DISABLE_RDP_SANDBOX=1
firefox-esr --no-remote --profile "$HOME/ff_profile" --new-window https://www.nseindia.com/option-chain &

# Start the Node.js bridge server on port 8080
node /home/runner/workspace/server.js &

echo "========================================="
echo "Firefox is running!"
echo "VNC access: port 6800 /vnc.html"
echo "Bridge API: port 8080"
echo "========================================="

# Keep alive
while true; do
    sleep 60
done
