#!/bin/bash
# 빌드 기계 한 대를 켜 두고, ios 가지가 바뀔 때마다 다시 짓고 결과를 ci-out 가지로 돌려보낸다
set -u; ROOT=$PWD; export HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
which xcodegen >/dev/null || brew install -q xcodegen
rm -rf /tmp/back && git init -q /tmp/back && (cd /tmp/back && git remote add origin "$URL")
last=""; end=$((SECONDS + 18600)); n=0
while [ $SECONDS -lt $end ]; do
  git fetch -q "$URL" ios && h=$(git rev-parse FETCH_HEAD)
  if [ "$h" != "$last" ]; then
    last=$h; git checkout -qf "$h"; n=$((n + 1)); rm -rf /tmp/out && mkdir -p /tmp/out; t=$SECONDS
    [ -f ci/stop ] && break
    OUT=/tmp/out bash ci/build.sh > /tmp/out/all.txt 2>&1; echo "code $?  $((SECONDS - t))s  commit ${h:0:7}" > /tmp/out/done.txt
    (cd /tmp/back && git checkout -q --orphan "r$n" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R /tmp/out out && find out -size +60M -delete; git add -Af . && git commit -qm "result ${h:0:7}" && git push -qf origin "HEAD:refs/heads/ci-out")
  fi
  sleep 3
done
