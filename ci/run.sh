#!/bin/bash
set -u; xcrun simctl list runtimes | grep iOS; sw_vers -productVersion; sysctl -n machdep.cpu.brand_string
pkill -f ci/serve.py; python3 ci/serve.py 8123 & S=$!; sleep 1; xcrun simctl status_bar booted override --time 9:41 2>/dev/null
n=$(grep -c . ci/cases.jsonl)
for k in $(seq 1 "$n"); do
  name=$(curl -s "http://127.0.0.1:8123/case?n=$k"); rm -f /tmp/finish; echo "== $name"; xcrun simctl terminate booted com.apple.mobilesafari 2>/dev/null; sleep 1; xcrun simctl openurl booted "http://localhost:8123/sim$k$RANDOM/"
  for i in $(seq 1 300); do sleep .5; [ -f /tmp/finish ] && break; done; [ -f /tmp/finish ] || echo "끝나지 않음 $name"
done
kill $S; exit 0
