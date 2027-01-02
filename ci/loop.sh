#!/bin/bash
# 맥에서 아이폰 시뮬레이터를 켜고 사파리로 앱을 돌려 본 뒤, 화면 사진과 기록을 ci-result 가지로 보낸다.
# main이나 dev가 바뀌면 다시 돌린다. 25분 동안 바뀐 것이 없거나 dev에 ci/stop 파일이 생기면 끝난다.
set -u; export OUT=/tmp/out
DEV=$(xcrun simctl list devices available | grep -E "^ +iPhone (17 Pro|16 Pro|17|16) \(" | tail -1 | sed -E "s/.*\(([0-9A-F-]{36})\).*/\1/"); echo "고른 기기 $DEV"
say() { echo "$(date +%H:%M:%S) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
xcrun simctl boot "$DEV"; limit 900 xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1; say "시뮬레이터 켜짐"
rm -rf /tmp/back && git init -q /tmp/back && git -C /tmp/back remote add origin "$URL"
give() { (cd /tmp/back && git checkout -q --orphan "r$SECONDS$RANDOM" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R "$OUT" out && git add -Af . && git commit -qm "결과 $1" && git push -qf origin HEAD:refs/heads/ci-result); say "보냄 $1"; }
last=""; end=$((SECONDS + 9000)); idle=$SECONDS
while [ $SECONDS -lt $end ] && [ $((SECONDS - idle)) -lt 1500 ]; do
  now=$(git ls-remote "$URL" refs/heads/$(cat ci/ref 2>/dev/null || echo main) refs/heads/dev | cut -c1-40 | tr '\n' ' ')
  if [ -n "$now" ] && [ "$now" != "$last" ]; then
    last=$now; git fetch -q --depth 1 "$URL" dev && git checkout -qf FETCH_HEAD; [ -f ci/stop ] && break
    git fetch -q --depth 1 "$URL" "$(cat ci/ref 2>/dev/null || echo main)" && rm -rf web && mkdir web && git archive FETCH_HEAD | tar x -C web
    rm -rf $OUT && mkdir -p $OUT; t=$SECONDS; v=$(grep -o "gudo-app-[0-9]*" web/sw.js | head -1); say "시작 $v"
    limit 1500 bash ci/run.sh > $OUT/all.txt 2>&1; echo "$v  끝난 코드 $?  $((SECONDS - t))초" > $OUT/done.txt; give "$v"; idle=$SECONDS
  fi
  sleep 5
done
