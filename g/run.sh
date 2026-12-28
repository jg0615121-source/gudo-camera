set -u; P=com.google.android.apps.photos; TOP=$GITHUB_WORKSPACE; mkdir -p /tmp/src /tmp/res; T0=$SECONDS; LIMIT=$(cat $TOP/g/limit.txt); N=$(cat $TOP/g/many.txt)
pack() { cd /tmp && tar cf res.tar res && openssl rand -hex 32 > k && openssl enc -aes-256-cbc -pbkdf2 -in res.tar -out $OUT/res.enc -pass file:k && openssl pkeyutl -encrypt -pubin -inkey $TOP/ci/pub.pem -in k -out $OUT/k.enc && rm -f k; cd - >/dev/null; }
python3 -c 'import PIL' 2>/dev/null || python3 -m pip install -q --break-system-packages pillow 2>&1 | tail -1
fit() { python3 -c "import sys; from PIL import Image, ImageOps; i = ImageOps.exif_transpose(Image.open(sys.argv[1])).convert('RGB'); n = int(sys.argv[3]); i.thumbnail((n, n), Image.LANCZOS); i.save(sys.argv[2], quality=95)" "$@"; }
ids=$(head -$N $TOP/g/order.txt | awk -v p=${PART:-0} -v o=${OF:-1} 'NR % o == p'); cd /tmp/src
for id in $ids; do [ -s $id.jpg ] && continue; url=$(awk -v i=$id '$1 == i { print $2 }' $TOP/ci/list.tsv); curl -sL --retry 2 -m 60 -o raw "$url" && fit raw $id.jpg 1600 && adb push $id.jpg /sdcard/Pictures/ >/dev/null || echo "못 받음 $id"; done
adb shell content call --uri content://media --method scan_volume --arg external_primary >/dev/null; sleep 4; adb shell content query --uri content://media/external/images/media --projection _id:_display_name | tr -d '\r' > /tmp/ids.txt; echo "앨범 $(wc -l < /tmp/ids.txt) $((SECONDS - T0))초"
find() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb exec-out cat /sdcard/u.xml > /tmp/u.xml; python3 - "$1" <<'PY'
import sys, re
s = open('/tmp/u.xml', encoding='utf-8', errors='ignore').read()
for m in re.finditer(r'<node [^>]*>', s):
    n = m[0]
    if f'content-desc="{sys.argv[1]}"' in n or f'text="{sys.argv[1]}"' in n:
        a = list(map(int, re.findall(r'\d+', re.search(r'bounds="([^"]*)"', n)[1]))); print((a[0] + a[2]) // 2, (a[1] + a[3]) // 2, 'on' if 'enabled="true"' in n else 'off'); break
PY
}
for id in $ids; do
  [ -s /tmp/res/$id.jpg ] && continue; [ $((SECONDS - T0)) -gt $LIMIT ] && { echo "시간 다 됨"; break; }
  m=$(grep "_display_name=$id.jpg" /tmp/ids.txt | sed -E 's/.*_id=([0-9]+).*/\1/' | head -1); [ -z "$m" ] && { echo "$id 앨범에 없음"; continue; }; t=$SECONDS
  adb shell am start -W -a android.intent.action.EDIT -t image/jpeg -d content://media/external/images/media/$m --grant-read-uri-permission -p $P >/dev/null 2>&1
  p=""; for i in $(seq 1 14); do p=$(find "Suggestion Enhance"); [ -n "$p" ] && break; sleep 1; done; [ -z "$p" ] && { echo "$id 단추 없음 $(python3 -c "import re; s = open('/tmp/u.xml', errors='ignore').read(); print(re.findall(r'package=.([a-z.]+)', s)[:1], [t for t in re.findall(r'text=.([^\x22]+)', s) if len(t) > 2][:4])")"; adb exec-out screencap -p > /tmp/res/bad_$id.png; adb shell input keyevent BACK; adb shell input keyevent HOME; adb shell am force-stop $P; sleep 2; continue; }
  adb shell input tap ${p% *}; sleep 3; s=$(find "Save copy"); [ "${s##* }" = on ] || { sleep 1; s=$(find "Save copy"); }; adb shell input tap ${s% *}
  f=""; for i in $(seq 1 40); do [ $i = 16 ] && { s=$(find "Save copy"); [ -n "$s" ] && adb shell input tap ${s% *}; }; f=$(adb shell "ls /sdcard/Pictures /sdcard/DCIM/* 2>/dev/null" | tr -d '\r' | grep -E "^$id[^0-9].*\.jpg$" | grep -v "^$id.jpg" | head -1); [ -n "$f" ] && break; sleep .5; done; [ -z "$f" ] && { echo "$id 저장 안 됨 $s"; adb shell am force-stop $P; continue; }
  sleep 1; w=$(adb shell "find /sdcard/Pictures /sdcard/DCIM -name '$f'" | tr -d '\r' | head -1); adb pull "$w" /tmp/got.jpg >/dev/null 2>&1; fit /tmp/got.jpg /tmp/res/$id.jpg 900; adb shell "rm '$w'"; echo "$id $((SECONDS - t))초 $f"
done
echo "결과 $(ls /tmp/res | wc -l) $((SECONDS - T0))초"; pack
