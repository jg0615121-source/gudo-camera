#!/bin/bash
set -u; cd App
xcodegen generate -q || exit 3
xcodebuild -project GudoCam.xcodeproj -scheme GudoCam -configuration Debug -destination "platform=iOS Simulator,name=$DEV,OS=26.5" -derivedDataPath /tmp/dd build CODE_SIGNING_ALLOWED=NO > "$OUT/xcode.txt" 2>&1; code=$?
grep -E "error:|BUILD" "$OUT/xcode.txt" | sort -u | head -80 > "$OUT/errors.txt"; tail -40 "$OUT/xcode.txt" > "$OUT/tail.txt"; [ $code -eq 0 ] || exit 1
