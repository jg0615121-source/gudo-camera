#!/bin/bash
# 가상 아이폰의 사파리에서 웹 버전을 돌려 보고 결과를 ci-out 가지로 돌려보낸다. 25분 동안 할 일이 없으면 끝난다
set -u; export OUT=/tmp/out; DEV=$(xcrun simctl list devices available | grep -E "^ +iPhone (17 Pro|16 Pro|17|16) \(" | tail -1 | sed -E "s/.*\(([0-9A-F-]{36})\).*/\1/"); export DEV; xcrun simctl list devices available | grep -E "iOS|iPhone"; echo "고른 기기 $DEV"
say() { echo "$(date +%H:%M:%S) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
xcrun simctl boot "$DEV"; limit 900 xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1; say "시뮬레이터 켜짐"
rm -rf /tmp/back && git init -q /tmp/back && (cd /tmp/back && git remote add origin "$URL")
give() { (cd /tmp/back && git checkout -q --orphan "r$SECONDS$RANDOM" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R "$OUT" out && git add -Af . && git commit -qm "result $1" && git push -qf origin "HEAD:refs/heads/$TO"); say "보냄 $1"; }
last=""; end=$((SECONDS + 9000)); idle=$SECONDS
while [ $SECONDS -lt $end ] && [ $((SECONDS - idle)) -lt 1500 ]; do
  h=$last; git fetch -q "$URL" web-check && h=$(git rev-parse FETCH_HEAD)
  if [ "$h" != "$last" ]; then
    last=$h; git checkout -qf "$h"; [ -f ci/stop ] && break; rm -rf $OUT && mkdir -p $OUT; t=$SECONDS; say "시작 ${h:0:7}"
    limit 1100 bash ci/run.sh > $OUT/all.txt 2>&1; echo "code $?  $((SECONDS - t))s  commit ${h:0:7}" > $OUT/done.txt; give "${h:0:7}"; idle=$SECONDS
  fi
  sleep 3
done
