#!/bin/bash
set -u; sw_vers -productVersion
if [ ! -f /tmp/ko ]; then # 한국어로 바꾸고 가짜 카메라를 켠다
  for k in "AppleLanguages -array ko-KR en-US" "AppleLocale -string ko_KR" "WebKitDebugMockCaptureDevicesEnabled -bool YES" "WebKitDebugMockCaptureDevicesPromptEnabled -bool YES"; do xcrun simctl spawn "$DEV" defaults write -g $k; done
  xcrun simctl spawn "$DEV" defaults write com.apple.mobilesafari WebKitDebugMockCaptureDevicesEnabled -bool YES; xcrun simctl spawn "$DEV" defaults read -g | grep -iE "AppleLang|ko-KR|Mock"
  xcrun simctl shutdown "$DEV"; sleep 3; xcrun simctl boot "$DEV"; limit 600 xcrun simctl bootstatus "$DEV" -b > /dev/null 2>&1; touch /tmp/ko; fi
cd ui && xcodegen generate -q || exit 3
limit 900 xcodebuild build-for-testing -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO > $OUT/build.txt 2>&1 || { grep -E "error|BUILD" $OUT/build.txt | head -20; exit 4; }; rm -f $OUT/build.txt
limit 1200 xcodebuild test-without-building -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd -only-testing:Tests/Ask/testAll > $OUT/test.txt 2>&1; echo "test $?"; grep -E "error|Test Case|failed|passed" $OUT/test.txt | head -20; tail -c 20000 $OUT/test.txt > /tmp/t && mv /tmp/t $OUT/test.txt
for f in $OUT/*.png; do sips -s format jpeg -s formatOptions 85 -Z 1400 "$f" --out "${f%.png}.jpg" >/dev/null 2>&1 && rm "$f"; done; ls $OUT
