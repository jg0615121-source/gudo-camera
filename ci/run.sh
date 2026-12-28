#!/bin/bash
set -u; sw_vers -productVersion; xcodebuild -version | head -1; xcrun simctl list runtimes | grep iOS
if [ ! -f /tmp/added ]; then mkdir -p /tmp/cc && cd /tmp/cc && for n in coffee chelsea rocket; do e=png; [ $n = rocket ] && e=jpg; curl -sL -o $n.$e https://raw.githubusercontent.com/scikit-image/scikit-image/main/src/skimage/data/$n.$e || true; [ -s $n.$e ] || curl -sL -o $n.$e https://raw.githubusercontent.com/scikit-image/scikit-image/v0.25.2/skimage/data/$n.$e; [ $e = png ] && sips -s format jpeg $n.png --out $n.jpg >/dev/null; done; ls -la; xcrun simctl addmedia "$DEV" coffee.jpg chelsea.jpg rocket.jpg && touch /tmp/added; cd - >/dev/null; fi
cd ui && xcodegen generate -q || exit 3
limit 900 xcodebuild build-for-testing -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO > $OUT/build.txt 2>&1 || { grep -E "error|BUILD" $OUT/build.txt | head -20; exit 4; }
limit 1500 xcodebuild test-without-building -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd -only-testing:Tests/Auto/testLook > $OUT/test.txt 2>&1; echo "test $?"; grep -E "error|Test Case|failed|passed" $OUT/test.txt | head -20; rm -f $OUT/build.txt
D=~/Library/Developer/CoreSimulator/Devices/$DEV/data/Media; ls -la $D/DCIM/100APPLE | head -20; find $D/PhotoData/Mutations -type f | head -20
