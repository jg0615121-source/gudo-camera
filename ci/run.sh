# 시뮬레이터에서 스스로 찍게 하고 화면을 남긴다
B=com.gudocam.app; APP=$(ls -d /tmp/dd/Build/Products/Debug-iphonesimulator/*.app | head -1); xcrun simctl install booted "$APP"; xcrun simctl privacy booted grant photos-add $B; xcrun simctl privacy booted grant photos $B 2>/dev/null; xcrun simctl status_bar booted override --time 9:41 2>/dev/null
shoot() { local tag=$1 n=$2 gap=$3; shift 3; xcrun simctl terminate booted $B 2>/dev/null; (xcrun simctl launch --console-pty --terminate-running-process booted $B "$@" > "$OUT/$tag.log" 2>&1 &) ; for i in $(seq 1 $n); do sleep $gap; xcrun simctl io booted screenshot --type=jpeg "$OUT/$tag-$i.jpg" >/dev/null 2>&1; done; }
if [ -f ci/test/on ]; then [ -f /tmp/hdr.heic ] || curl -sL -m 60 -o /tmp/hdr.heic https://media.githubusercontent.com/media/johncf/apple-hdr-heic/master/tests/data/hdr-sample.heic; (cd /tmp && swiftc -O -o /tmp/ht "$GITHUB_WORKSPACE/ci/test/hdr/main.swift" "$GITHUB_WORKSPACE/App/Sources/Hdr.swift" && perl -e "alarm shift; exec @ARGV" 60 /tmp/ht /tmp/hdr.heic) > "$OUT/hdr.txt" 2>&1
  (cd /tmp && swiftc -O -o /tmp/sp "$GITHUB_WORKSPACE/ci/test/speed/main.swift" "$GITHUB_WORKSPACE/App/Sources/Looks.swift" "$GITHUB_WORKSPACE/App/Sources/Basics.swift" && perl -e "alarm shift; exec @ARGV" 100 /tmp/sp "$GITHUB_WORKSPACE/App/Resources/coffee.jpg") > "$OUT/speed.txt" 2>&1; fi
while read -r l; do [ -n "$l" ] && shoot $l; done < ci/demos.txt
xcrun simctl terminate booted $B 2>/dev/null
cp ~/Library/Logs/DiagnosticReports/GudoCam*.ips "$OUT/" 2>/dev/null; rm -f ~/Library/Logs/DiagnosticReports/GudoCam*.ips
git log -1 --format=%s | grep -q '\[ipa\]' && bash ci/device.sh && bash ci/release.sh; exit 0
