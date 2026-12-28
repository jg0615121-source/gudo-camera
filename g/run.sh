set -u; P=com.google.android.apps.photos; adb shell getprop ro.build.version.release; adb shell pm list packages | grep -iE "photos|snapseed|gallery|camera"; adb shell dumpsys package $P | grep -m2 -E "versionName|versionCode"
mkdir -p /tmp/src && cd /tmp/src; head -3 $GITHUB_WORKSPACE/ci/list.tsv | while IFS=$'\t' read -r id url; do [ -s $id.jpg ] || curl -sL -m 60 -o $id.jpg "$url"; adb push $id.jpg /sdcard/Pictures/ >/dev/null; done; adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null; sleep 3
adb shell content query --uri content://media/external/images/media --projection _id:_display_name | head; ID=$(adb shell content query --uri content://media/external/images/media --projection _id:_display_name | grep 000.jpg | sed -E 's/.*_id=([0-9]+).*/\1/' | head -1); echo "ID $ID"
for perm in READ_MEDIA_IMAGES READ_MEDIA_VIDEO POST_NOTIFICATIONS READ_EXTERNAL_STORAGE; do adb shell pm grant $P android.permission.$perm 2>&1 | head -1; done
dump() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml $OUT/$1.xml >/dev/null 2>&1; echo "--- $1"; python3 - "$OUT/$1.xml" <<'PY'
import sys, re
try: s = open(sys.argv[1], encoding='utf-8').read()
except Exception as e: print('no dump'); raise SystemExit
for m in re.finditer(r'<node [^>]*>', s):
    n = m[0]; g = lambda k: (re.search(k + r'="([^"]*)"', n) or [0, ''])[1]
    if g('text') or g('content-desc'): print(g('class').split('.')[-1], repr(g('text')), repr(g('content-desc')), g('resource-id').split('/')[-1], g('bounds'), 'click' if g('clickable') == 'true' else '')
PY
}
adb shell am start -W -n $P/.home.HomeActivity 2>&1 | tail -3; sleep 12; dump home
adb shell am start -W -a android.intent.action.EDIT -t image/jpeg -d content://media/external/images/media/$ID --grant-read-uri-permission -p $P 2>&1 | tail -4; sleep 12; dump edit; adb shell dumpsys activity activities | grep -m3 -E "mResumedActivity|topResumedActivity"
