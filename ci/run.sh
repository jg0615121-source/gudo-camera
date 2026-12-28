#!/bin/bash
set -u; sw_vers -productVersion; for a in com.apple.webapp com.apple.mobilesafari com.apple.Preferences; do xcrun simctl terminate "$DEV" $a 2>/dev/null; done; pkill -f ci/serve.py; pkill -f 'sleep .2'; uptime
if [ ! -f /tmp/ko ]; then # 한국어로 바꾸고 가짜 카메라를 켠다
  for k in "AppleLanguages -array ko-KR en-US" "AppleLocale -string ko_KR" "WebKitDebugMockCaptureDevicesEnabled -bool YES" "WebKitDebugMockCaptureDevicesPromptEnabled -bool YES"; do xcrun simctl spawn "$DEV" defaults write -g $k; done
  xcrun simctl spawn "$DEV" defaults write com.apple.mobilesafari WebKitDebugMockCaptureDevicesEnabled -bool YES; xcrun simctl spawn "$DEV" defaults read -g | grep -iE "AppleLang|ko-KR|Mock"
  xcrun simctl shutdown "$DEV"; sleep 3; xcrun simctl boot "$DEV"; limit 600 xcrun simctl bootstatus "$DEV" -b > /dev/null 2>&1; touch /tmp/ko; fi
if [ ! -d /tmp/cert ]; then mkdir /tmp/cert; ( cd /tmp/cert
  openssl req -x509 -newkey rsa:2048 -nodes -days 30 -keyout ca.key -out ca.pem -subj "/CN=gudo test CA" -addext "basicConstraints=critical,CA:TRUE" -addext "keyUsage=critical,keyCertSign,cRLSign" 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -keyout site.key -out site.csr -subj "/CN=a.gudo.test" 2>/dev/null; printf 'subjectAltName=DNS:a.gudo.test,DNS:b.gudo.test,DNS:c.gudo.test\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' > ext
  openssl x509 -req -in site.csr -CA ca.pem -CAkey ca.key -CAcreateserial -days 30 -extfile ext -out site.pem 2>/dev/null ); xcrun simctl keychain "$DEV" add-root-cert /tmp/cert/ca.pem; echo "127.0.0.1 a.gudo.test b.gudo.test c.gudo.test" | sudo tee -a /etc/hosts; fi
if [ ! -d /tmp/a ]; then git fetch -q --depth 1 origin main && git worktree add -q /tmp/a FETCH_HEAD; fi; rm -rf /tmp/b; cp -R /tmp/a /tmp/b; rm -rf /tmp/b/.git; cp -R b/. /tmp/b/; rm -rf /tmp/c; cp -R /tmp/b /tmp/c; cp -R c/. /tmp/c/; for d in b c; do sed -i '' "s/gudo-app-[0-9]*/gudo-app-$(date +%s)/" /tmp/$d/sw.js; done; : > /tmp/cam.txt; python3 ci/serve.py & S=$!; sleep 1; curl -s --cacert /tmp/cert/ca.pem -o /dev/null -w 'https %{http_code}\n' https://b.gudo.test:8132/
( while sleep .2; do for f in $OUT/*.want; do [ -e "$f" ] || continue; xcrun simctl io "$DEV" screenshot --type=jpeg "${f%.want}.jpg" > /dev/null 2>&1; rm -f "$f"; done; done ) & W=$!
cd ui && xcodegen generate -q || exit 3
limit 900 xcodebuild build-for-testing -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd CODE_SIGNING_ALLOWED=NO > $OUT/build.txt 2>&1 || { grep -E "error|BUILD" $OUT/build.txt | head -20; exit 4; }; rm -f $OUT/build.txt
limit 2000 xcodebuild test-without-building -project Bench.xcodeproj -scheme Bench -destination "id=$DEV" -derivedDataPath /tmp/dd -only-testing:Tests/Ask/testPair > $OUT/test.txt 2>&1; echo "test $?"; grep -E "error|Test Case|failed|passed" $OUT/test.txt | head -20; tail -c 20000 $OUT/test.txt > /tmp/t && mv /tmp/t $OUT/test.txt
for f in $OUT/*.png; do sips -s format jpeg -s formatOptions 85 -Z 1400 "$f" --out "${f%.png}.jpg" >/dev/null 2>&1 && rm "$f"; done; ls $OUT

for a in com.apple.webapp com.apple.mobilesafari; do xcrun simctl terminate "$DEV" $a 2>/dev/null; done; kill $S $W; for f in $OUT/*.jpg; do sips -Z 1400 "$f" > /dev/null 2>&1; done; cp /tmp/cam.txt $OUT/cam.txt

python3 - <<'PY'
import glob, json, os
o = open(os.environ['OUT'] + '/crash.txt', 'w')
for f in sorted(glob.glob(os.path.expanduser('~/Library/Logs/DiagnosticReports/**/*.ips'), recursive=True)):
    try: h, b = open(f, encoding='utf-8', errors='replace').read().split('\n', 1); d = json.loads(b)
    except Exception as e: print(f, e, file=o); continue
    print('==', os.path.basename(f), d.get('captureTime'), d.get('exception'), d.get('asi'), file=o)
    if 'Safari' not in f and 'WebKit' not in f: continue
    im = d.get('usedImages', []); t = d['threads'][d.get('faultingThread', 0)]; print('  ', t.get('name'), t.get('queue'), file=o)
    for q in t.get('frames', [])[:40]: print('   ', im[q['imageIndex']].get('name'), q.get('symbol'), q.get('symbolLocation'), q.get('imageOffset'), file=o)
PY
