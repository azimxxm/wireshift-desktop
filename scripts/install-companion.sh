#!/bin/bash
# Builds the WireShift iPhone app with the free Apple ID team in Xcode and installs it
# on the USB iPhone. Free signing lasts 7 days: run this again when it runs out.
#   scripts/install-companion.sh [UDID]
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT_DIR="$ROOT/ios/WireShiftCompanion"
BUNDLE_ID="uz.azimjondev.wireshift.companion"

UDID="${1:-$(xcrun devicectl list devices 2>/dev/null | grep physical | grep available | grep -oE '[0-9A-F]{8}-[0-9A-F]{16}' | head -1)}"
if [ -z "$UDID" ]; then
  echo "No USB iPhone found. Connect it, unlock it and tap Trust." >&2
  exit 1
fi
echo "iPhone: $UDID"

cd "$PROJECT_DIR"
xcodegen generate --quiet
# -allowProvisioningUpdates lets Xcode register the phone and renew the 7-day profile
xcodebuild -project WireShiftCompanion.xcodeproj -scheme WireShiftCompanion \
  -destination "id=$UDID" -derivedDataPath build -allowProvisioningUpdates -quiet build
xcrun devicectl device install app --device "$UDID" build/Build/Products/Debug-iphoneos/WireShift.app
if ! xcrun devicectl device process launch --device "$UDID" "$BUNDLE_ID" >/dev/null 2>&1; then
  echo "Installed. First time only: iPhone Settings > General > VPN & Device Management > trust the developer, then open WireShift."
  exit 0
fi
echo "Installed and opened WireShift on the iPhone."
