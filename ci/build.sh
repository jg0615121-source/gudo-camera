#!/bin/bash
set -u; cd App; DEV="iPhone 17 Pro"
xcodegen generate -q || exit 3
xcodebuild -project GudoCam.xcodeproj -scheme GudoCam -configuration Debug -destination "platform=iOS Simulator,name=$DEV,OS=26.5" -derivedDataPath /tmp/dd build CODE_SIGNING_ALLOWED=NO > "$OUT/xcode.txt" 2>&1; code=$?
grep -E "error:|warning: (unused|var)|BUILD" "$OUT/xcode.txt" | sort -u | head -60 > "$OUT/errors.txt"; tail -40 "$OUT/xcode.txt" > "$OUT/tail.txt"; [ $code -ne 0 ] && exit 1
xcrun simctl boot "$DEV" 2>/dev/null; xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1
APP=$(ls -d /tmp/dd/Build/Products/Debug-iphonesimulator/*.app | head -1); xcrun simctl install booted "$APP"
[ -f ../ci/run.sh ] && bash ../ci/run.sh
exit 0
