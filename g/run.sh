set -u; P=com.google.android.apps.photos; S=/tmp/shots; rm -rf $S; mkdir -p $S
shot() { adb exec-out screencap -p > $S/$1.png; }
dump() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml /tmp/u.xml >/dev/null 2>&1; echo "--- $1"; python3 - /tmp/u.xml <<'PY'
import sys, re
try: s = open(sys.argv[1], encoding='utf-8').read()
except Exception as e: print('no dump'); raise SystemExit
for m in re.finditer(r'<node [^>]*>', s):
    n = m[0]; g = lambda k: (re.search(k + r'="([^"]*)"', n) or [0, ''])[1]
    if g('text') or g('content-desc'): print(g('class').split('.')[-1], repr(g('text')), repr(g('content-desc')), g('resource-id').split('/')[-1], g('bounds'), 'click' if g('clickable') == 'true' else '')
PY
}
ID=$(adb shell content query --uri content://media/external/images/media --projection _id:_display_name | grep 000.jpg | sed -E 's/.*_id=([0-9]+).*/\1/' | head -1); echo "ID $ID"
adb logcat -c; sleep 1; shot 0; dump now; adb shell input keyevent BACK; sleep 2
adb shell am force-stop $P; adb shell am start -W -n $P/.home.HomeActivity 2>&1 | tail -1; sleep 8; shot 1; adb shell input keyevent BACK; sleep 3; shot 2; dump back
adb shell am start -W -a android.intent.action.VIEW -t image/jpeg -d content://media/external/images/media/$ID --grant-read-uri-permission -p $P 2>&1 | tail -4; sleep 8; shot 3; dump view
adb shell am start -W -a android.intent.action.EDIT -t image/jpeg -d content://media/external/images/media/$ID --grant-read-uri-permission -p $P 2>&1 | tail -4; for i in 1 2 3 4; do sleep 9; shot 4$i; done; dump edit
adb logcat -d | grep -iE "photoeditor|FATAL|AndroidRuntime|EGL|renderer" | tail -25 | cut -c1-220
cd /tmp && tar cf res.tar shots && openssl rand -hex 32 > k && openssl enc -aes-256-cbc -pbkdf2 -in res.tar -out $OUT/res.enc -pass file:k && openssl pkeyutl -encrypt -pubin -inkey $GITHUB_WORKSPACE/ci/pub.pem -in k -out $OUT/k.enc && rm -f k
