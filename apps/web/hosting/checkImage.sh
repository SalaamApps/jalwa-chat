#!/bin/sh
# Runs a built web image and checks that it starts and serves the app with its headers, as a mistake in the CSP would
# stop every browser syncing. Usage: apps/web/hosting/checkImage.sh <image>, for an image built with
# VITE_API_URL=https://api.example.com
set -eu

container=$(docker run -d -p 127.0.0.1:8090:8080 \
  -e POWERSYNC_URL=https://sync.example.com -e STORAGE_URL=https://files.example.com "$1")
trap 'docker rm -f "$container" >/dev/null' EXIT

for _ in $(seq 1 20); do
  curl -fs http://127.0.0.1:8090/health >/dev/null && break
  sleep 0.5
done

headers=$(curl -fsI http://127.0.0.1:8090/w/any/rooms/any)
for expected in \
  'connect-src '"'"'self'"'"' https://api.example.com wss://api.example.com https://sync.example.com wss://sync.example.com https://files.example.com;' \
  'img-src '"'"'self'"'"' blob: data: https://files.example.com;' \
  'Cache-Control: no-cache' \
  'X-Content-Type-Options: nosniff'; do
  if ! echo "$headers" | grep -qF "$expected"; then
    echo "The page lacks: $expected"
    echo "$headers"
    exit 1
  fi
done

status=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:8090/assets/gone.js)
if [ "$status" != 404 ]; then
  echo "A missing built file answered $status, not 404"
  exit 1
fi

echo 'The web image serves the app with its headers'
