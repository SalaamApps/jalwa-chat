#!/bin/sh
# Builds the CSP's connect-src from the addresses the app talks to: the backend and PowerSync, over HTTP and their
# WebSockets, and file storage
set -eu

: "${API_URL:?Set API_URL to the backend address the app was built with}"
: "${POWERSYNC_URL:?Set POWERSYNC_URL to the PowerSync address}"
: "${STORAGE_URL:?Set STORAGE_URL to the file storage address uploads go to}"

websocketOf() { echo "$1" | sed 's#^http#ws#'; }

export CONNECT_SRC="$API_URL $(websocketOf "$API_URL") $POWERSYNC_URL $(websocketOf "$POWERSYNC_URL") $STORAGE_URL"
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
