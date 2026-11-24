#!/bin/sh
# Runs Maestro flows (all of .maestro, or the ones named), then copies the screenshots they took for help articles
# into help/images. Set MAESTRO_DEVICE to pick a simulator or emulator when more than one is running.
cd "$(dirname "$0")/.." || exit 1
output=$(mktemp -d)

maestro ${MAESTRO_DEVICE:+--device "$MAESTRO_DEVICE"} test --test-output-dir "$output" "${@:-.maestro}"
status=$?

find "$output" -path '*/takeScreenshot/help/images/*.png' -exec cp {} ../../help/images/ \;
# A failed run keeps Maestro's screenshots and view hierarchy, to see what was on screen
if [ $status -eq 0 ]; then rm -rf "$output"; else echo "Debug output: $output"; fi
exit $status
