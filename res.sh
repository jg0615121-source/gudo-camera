#!/bin/bash
# 마지막 결과를 out/에 받는다
cd "$(dirname "$0")" && git fetch -q --depth 1 origin +ask-out:refs/remotes/origin/ask-out 2>/dev/null && rm -rf out && mkdir -p out && git archive origin/ask-out out | tar x -C out --strip-components=1 && cat out/done.txt
