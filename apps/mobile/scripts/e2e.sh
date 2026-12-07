#!/bin/sh
# Runs Maestro flows (all of .maestro, or the ones named) one at a time, reseeding the backend before each, so every
# flow starts from the same people and messages whatever ran before it. Then copies the screenshots they took for help
# articles into help/images. Set MAESTRO_DEVICE to pick a simulator or emulator when more than one is running.
cd "$(dirname "$0")/.." || exit 1
# The app's id differs by platform, and the flows name it as APP_ID: the iPhone's on a booted Simulator, the one named
# or any, and otherwise Android's
if xcrun simctl list devices booted 2>/dev/null | grep -q "${MAESTRO_DEVICE:-Booted}"; then
  on_simulator=1
  app_id=com.jalwachat.ios
else
  app_id=com.jalwachat.android
fi
output=$(mktemp -d)
flows=${*:-$(ls .maestro/*.yaml)}
failed=''

for flow in $flows; do
  npm run seed --silent -w @jalwa/backend > /dev/null || { echo "Seeding failed"; exit 1; }
  if maestro ${MAESTRO_DEVICE:+--device "$MAESTRO_DEVICE"} test -e APP_ID="$app_id" --test-output-dir "$output/$(basename "$flow" .yaml)" "$flow"; then
    echo "[Passed] $flow"
  else
    echo "[Failed] $flow"
    failed="$failed $flow"
  fi
done

# The help articles show the iPhone, so only a run on a booted Simulator, the one named or any, replaces their pictures
if [ -n "$on_simulator" ]; then
  find "$output" -path '*/takeScreenshot/help/images/*.png' -exec cp {} ../../help/images/ \;
fi
# A failed run keeps Maestro's screenshots and view hierarchy, to see what was on screen
if [ -z "$failed" ]; then
  rm -rf "$output"
  echo 'Every flow passed'
else
  echo "Failed:$failed"
  echo "Debug output: $output"
  exit 1
fi
