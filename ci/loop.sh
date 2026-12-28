#!/bin/bash
# 비교용. 맥에서 아이폰 시뮬레이터의 사진 앱으로 자동 보정을 돌려 본다. 결과는 bench-out 가지로 보낸다 (사진은 잠가서)
set -u; export OUT=/tmp/out HOMEBREW_NO_AUTO_UPDATE=1
say() { echo "$(date +%H:%M:%S) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }; export -f limit
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
xcrun simctl list devices available | grep -E "iPhone" | tail -12; export DEV=$(xcrun simctl list devices available | grep -E "^ +iPhone (17 Pro|17|16 Pro|16) \(" | tail -1 | sed -E "s/.*\(([0-9A-F-]{36})\).*/\1/"); say "기기 $DEV"
xcrun simctl boot "$DEV"; limit 900 xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1; say "켜짐"
curl -sL --retry 3 -o /tmp/xg.zip https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip && unzip -q /tmp/xg.zip -d /tmp/xg; export PATH="/tmp/xg/xcodegen/bin:$PATH"
rm -rf /tmp/back && git init -q /tmp/back && git -C /tmp/back remote add origin "$URL"
give() { (cd /tmp/back && git checkout -q --orphan "r$SECONDS$RANDOM" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R "$OUT" out && git add -Af . && git commit -qm "$1" && git push -qf origin HEAD:refs/heads/bench-out); say "보냄 $1"; }; export -f give say; export URL
last=""; end=$((SECONDS + 13000)); idle=$SECONDS
while [ $SECONDS -lt $end ] && [ $((SECONDS - idle)) -lt 2400 ]; do
  now=$(git ls-remote "$URL" refs/heads/bench | cut -c1-40)
  if [ -n "$now" ] && [ "$now" != "$last" ]; then
    last=$now; git fetch -q --depth 1 "$URL" bench && git checkout -qf FETCH_HEAD; [ -f ci/stop ] && break
    rm -rf $OUT && mkdir -p $OUT; t=$SECONDS; say "시작 ${now:0:7}"; limit 6000 bash ci/run.sh > $OUT/all.txt 2>&1; echo "${now:0:7} 코드 $? $((SECONDS - t))초" > $OUT/done.txt; give "${now:0:7}"; idle=$SECONDS
  fi
  sleep 3
done
