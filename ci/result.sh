#!/bin/bash
# 마지막 결과를 out/iphone/에 받는다. done.txt가 버전과 걸린 시간, all.txt가 기록, *.jpg가 화면 사진이다
cd "$(dirname "$0")/.." && git fetch -q --depth 1 origin +ci-result:refs/remotes/origin/ci-result && rm -rf out/iphone && mkdir -p out/iphone && git archive origin/ci-result out | tar x -C out/iphone --strip-components=1 && cat out/iphone/done.txt && ls out/iphone
