#!/bin/bash
# 사진을 넷으로 나눠 맥 네 대에서 한꺼번에
set -u; PART=$1; export OUT=/tmp/out HOMEBREW_NO_AUTO_UPDATE=1; mkdir -p $OUT; TOP=$PWD
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }; say() { echo "$(date +%H:%M:%S) $*" | tee -a $OUT/all.txt; }
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
DEV=$(xcrun simctl list devices available | grep -E "^ +iPhone (17 Pro|17|16 Pro|16) \(" | tail -1 | sed -E "s/.*\(([0-9A-F-]{36})\).*/\1/"); xcrun simctl boot "$DEV"
(curl -sL --retry 3 -o /tmp/xg.zip https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip && unzip -q /tmp/xg.zip -d /tmp/xg)
mkdir -p /tmp/src && cd /tmp/src && awk -v p=$PART 'NR % 4 == p' $TOP/ci/list.tsv | while IFS=$'\t' read -r id url; do curl -sL --retry 2 -m 60 -o raw "$url" && sips -s format jpeg -s formatOptions 95 -Z 1600 raw --out $id.jpg >/dev/null 2>&1 || say "못 받음 $id"; done; N=$(ls *.jpg | wc -l | tr -d ' '); say "사진 $N"
limit 900 xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1; say "켜짐"
for f in *.jpg; do xcrun simctl addmedia "$DEV" $f 2>/dev/null || say "못 넣음 $f"; done; D=~/Library/Developer/CoreSimulator/Devices/$DEV/data/Media; say "앨범 $(ls $D/DCIM/100APPLE | wc -l)"
cd $TOP/ui && /tmp/xg/xcodegen/bin/xcodegen generate -q; limit 900 xcodebuild build-for-testing -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO > /tmp/build.txt 2>&1 || { grep -E "error|BUILD" /tmp/build.txt | head; }; say "지음"
TEST_RUNNER_MANY=$((N + 14)) limit 3000 xcodebuild test-without-building -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd -only-testing:Tests/Auto/testAll > /tmp/test.txt 2>&1; say "test $?"; grep -E "error:|passed|failed" /tmp/test.txt | head -5 >> $OUT/all.txt
cd /tmp && mkdir -p res; for a in $(find $D/PhotoData/Mutations -name "FullSizeRender*"); do n=$(echo $a | sed -E 's#.*/(IMG_[0-9]+)/.*#\1#'); h=$(md5 -q $(ls $D/DCIM/100APPLE/$n.* | head -1)); for f in /tmp/src/*.jpg; do [ "$(md5 -q $f)" = "$h" ] && sips -s format jpeg -s formatOptions 93 -Z 900 "$a" --out res/$(basename $f) >/dev/null 2>&1 && break; done; done; say "결과 $(ls res | wc -l)"
tar cf res.tar res && openssl rand -hex 32 > k && openssl enc -aes-256-cbc -pbkdf2 -in res.tar -out $OUT/res.enc -pass file:k && openssl pkeyutl -encrypt -pubin -inkey $TOP/ci/pub.pem -in k -out $OUT/k.enc && rm -f k
rm -rf /tmp/back && git init -q /tmp/back && cd /tmp/back && git remote add origin "$URL" && cp -R $OUT out && git add -Af . && git commit -qm "결과 $PART" && git push -qf origin HEAD:refs/heads/bench-out-$PART; exit 0
