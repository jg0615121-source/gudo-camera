#!/bin/bash
set -u; xcrun simctl list runtimes | grep iOS; sw_vers -productVersion; sysctl -n machdep.cpu.brand_string
pkill -f ci/serve.py; python3 ci/serve.py 8123 & S=$!; sleep 1; xcrun simctl status_bar booted override --time 9:41 2>/dev/null
while read -r name query; do
  [ -z "$name" ] && continue; rm -f /tmp/finish; echo "== $name"; xcrun simctl terminate booted com.apple.mobilesafari 2>/dev/null; sleep 1; xcrun simctl openurl booted "http://localhost:8123/sim/?tag=$name&$query"
  for i in $(seq 1 150); do sleep .5; [ -f /tmp/finish ] && break; done; xcrun simctl io booted screenshot --type=jpeg "$OUT/$name-end.jpg" >/dev/null 2>&1
done < ci/cases.txt
kill $S; exit 0
