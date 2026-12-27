#!/bin/bash
# 빌드 기계 한 대를 켜 두고, ios 가지가 바뀔 때마다 다시 짓고 결과를 ci-out 가지로 돌려보낸다. 40분 동안 할 일이 없으면 끝난다
set -u; export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 OUT=/tmp/out DEV="iPhone 17 Pro"
say() { echo "$(date +%H:%M:%S) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; } # 제한 시간
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
(xcrun simctl boot "$DEV"; limit 900 xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1; say "시뮬레이터 켜짐"; touch /tmp/booted) & 
which xcodegen >/dev/null || brew install -q xcodegen
rm -rf /tmp/back && git init -q /tmp/back && (cd /tmp/back && git remote add origin "$URL"); n=0
give() { (cd /tmp/back && n=$((RANDOM)); git checkout -q --orphan "r$SECONDS$n" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R "$OUT" out && find out -size +60M -delete; git add -Af . && git commit -qm "result $1" && git push -qf origin "HEAD:refs/heads/ci-out"); say "보냄 $1"; }
last=""; end=$((SECONDS + 18600)); idle=$SECONDS
while [ $SECONDS -lt $end ] && [ $((SECONDS - idle)) -lt 2400 ]; do
  git fetch -q "$URL" ios && h=$(git rev-parse FETCH_HEAD)
  if [ "$h" != "$last" ]; then
    last=$h; git checkout -qf "$h"; rm -rf $OUT && mkdir -p $OUT; t=$SECONDS; [ -f ci/stop ] && break; say "짓기 ${h:0:7}"
    bash ci/build.sh > $OUT/all.txt 2>&1; code=$?; echo "code $code  $((SECONDS - t))s  commit ${h:0:7}" > $OUT/done.txt; say "$(cat $OUT/done.txt)"; give "${h:0:7} build"
    if [ $code -eq 0 ] && [ -f ci/run.sh ]; then
      while [ ! -f /tmp/booted ]; do sleep 1; done; t=$SECONDS; limit 420 bash ci/run.sh >> $OUT/all.txt 2>&1; echo "run $?  $((SECONDS - t))s" >> $OUT/done.txt; give "${h:0:7} run"
    fi; idle=$SECONDS
  fi
  sleep 2
done
