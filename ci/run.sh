#!/bin/bash
set -u; sw_vers -productVersion; memory_pressure 2>/dev/null | tail -1; N=$(cat ci/many); TOP=$PWD
mkdir -p /tmp/src && cd /tmp/src && while IFS=$'\t' read -r id url; do [ -s $id.jpg ] || { curl -sL --retry 2 -m 60 -o raw "$url" && sips -s format jpeg -s formatOptions 95 -Z 1600 raw --out $id.jpg >/dev/null 2>&1 || echo "못 받음 $id"; }; done < $TOP/ci/list.tsv; ls *.jpg | wc -l
touch /tmp/added.txt; for f in $(ls *.jpg | head -$N); do grep -qx $f /tmp/added.txt || { xcrun simctl addmedia "$DEV" $f 2>/dev/null && echo $f >> /tmp/added.txt || echo "못 넣음 $f"; }; done; cd $TOP
D=~/Library/Developer/CoreSimulator/Devices/$DEV/data/Media; ls $D/DCIM/100APPLE | wc -l
cd ui && xcodegen generate -q || exit 3
limit 900 xcodebuild build-for-testing -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO > $OUT/build.txt 2>&1 || { grep -E "error|BUILD" $OUT/build.txt | head -20; exit 4; }; rm -f $OUT/build.txt
TEST_RUNNER_MANY=$((N + 8)) limit 5400 xcodebuild test-without-building -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd -only-testing:Tests/Auto/testAll > $OUT/test.txt 2>&1; echo "test $?"; grep -E "error|Test Case|failed|passed" $OUT/test.txt | head -20
cd /tmp && rm -rf res && mkdir res; find $D/PhotoData/Mutations -name "FullSizeRender*" | wc -l; find $D/PhotoData/Mutations -name "FullSizeRender*" | head -3
for a in $(find $D/PhotoData/Mutations -name "FullSizeRender*"); do n=$(echo $a | sed -E 's#.*/(IMG_[0-9]+)/.*#\1#'); o=$(ls $D/DCIM/100APPLE/$n.* | head -1); h=$(md5 -q $o); id=$(for f in /tmp/src/*.jpg; do [ "$(md5 -q $f)" = "$h" ] && basename $f .jpg && break; done); [ -n "$id" ] && sips -s format jpeg -s formatOptions 93 -Z 900 "$a" --out res/$id.jpg >/dev/null 2>&1; done; ls res | wc -l
tar cf res.tar res && openssl rand -hex 32 > k && openssl enc -aes-256-cbc -pbkdf2 -in res.tar -out $OUT/res.enc -pass file:k && openssl pkeyutl -encrypt -pubin -inkey $TOP/ci/pub.pem -in k -out $OUT/k.enc && rm -f k; ls -la $OUT | tail -4
