#!/bin/bash
# 아이폰에 깔 파일(.ipa). 서명은 깔 때 본인 애플 계정으로 한다
set -u; cd App; rm -rf /tmp/ipa && mkdir -p /tmp/ipa/Payload
perl -e 'alarm shift; exec @ARGV' 600 xcodebuild -project GudoCam.xcodeproj -scheme GudoCam -configuration Release -sdk iphoneos -destination 'generic/platform=iOS' -derivedDataPath /tmp/dd2 build CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" > "$OUT/device.txt" 2>&1; code=$?
grep -E "error:|BUILD" "$OUT/device.txt" | sort -u | head -40 > "$OUT/device-errors.txt"; [ $code -eq 0 ] || exit 1
cp -R /tmp/dd2/Build/Products/Release-iphoneos/GudoCam.app /tmp/ipa/Payload/ && cd /tmp/ipa && { find Payload/GudoCam.app -maxdepth 2 | head -60; plutil -p Payload/GudoCam.app/Info.plist; lipo -info Payload/GudoCam.app/GudoCam; du -sh Payload; } > "$OUT/app.txt" 2>&1 && zip -qry "$OUT/GudoCam.ipa" Payload && ls -l "$OUT/GudoCam.ipa" >> "$OUT/app.txt"
