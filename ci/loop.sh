#!/bin/bash
# 가상 아이폰에서 카메라 허용 창이 언제 뜨는지, 설정을 바꾸면 안 뜨는지 본다. 결과는 ask-out 가지로 보낸다
set -u; export OUT=/tmp/out HOMEBREW_NO_AUTO_UPDATE=1
say() { echo "$(date +%H:%M:%S) $*"; }
limit() { perl -e 'alarm shift; exec @ARGV' "$@"; }; export -f limit
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
export DEV=$(xcrun simctl list devices available | grep -E "^ +iPhone (17 Pro|17|16 Pro|16) \(" | tail -1 | sed -E "s/.*\(([0-9A-F-]{36})\).*/\1/"); say "기기 $DEV"
P=~/Library/Developer/CoreSimulator/Devices/$DEV/data/Library/Preferences; mkdir -p $P; defaults write $P/.GlobalPreferences.plist AppleLanguages -array ko-KR en-US; defaults write $P/.GlobalPreferences.plist AppleLocale -string ko_KR
xcrun simctl boot "$DEV"; limit 900 xcrun simctl bootstatus "$DEV" -b >/dev/null 2>&1; say "켜짐"
curl -sL --retry 3 -o /tmp/xg.zip https://github.com/yonaskolb/XcodeGen/releases/latest/download/xcodegen.zip && unzip -q /tmp/xg.zip -d /tmp/xg; export PATH="/tmp/xg/xcodegen/bin:$PATH"
rm -rf /tmp/back && git init -q /tmp/back && git -C /tmp/back remote add origin "$URL"
give() { (cd /tmp/back && git checkout -q --orphan "r$SECONDS$RANDOM" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R "$OUT" out && git add -Af . && git commit -qm "$1" && git push -qf origin HEAD:refs/heads/ask-out); say "보냄 $1"; }
last=""; end=$((SECONDS + 6000)); idle=$SECONDS
while [ $SECONDS -lt $end ] && [ $((SECONDS - idle)) -lt 1500 ]; do
  now=$(git ls-remote "$URL" refs/heads/ask | cut -c1-40)
  if [ -n "$now" ] && [ "$now" != "$last" ]; then
    last=$now; git fetch -q --depth 1 "$URL" ask && git checkout -qf FETCH_HEAD; [ -f ci/stop ] && break
    rm -rf $OUT && mkdir -p $OUT; t=$SECONDS; say "시작 ${now:0:7}"; limit 1500 bash ci/run.sh > $OUT/all.txt 2>&1; echo "${now:0:7} 코드 $? $((SECONDS - t))초" > $OUT/done.txt; give "${now:0:7}"; idle=$SECONDS
  fi
  sleep 3
done
