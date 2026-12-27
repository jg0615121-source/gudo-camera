# 시뮬레이터에서 스스로 찍게 하고 화면을 남긴다
B=com.gudocam.app; APP=$(ls -d /tmp/dd/Build/Products/Debug-iphonesimulator/*.app | head -1); xcrun simctl install booted "$APP"; xcrun simctl privacy booted grant photos-add $B; xcrun simctl privacy booted grant photos $B 2>/dev/null; xcrun simctl status_bar booted override --time 9:41 2>/dev/null
shoot() { local tag=$1 n=$2 gap=$3; shift 3; xcrun simctl terminate booted $B 2>/dev/null; xcrun simctl launch --stdout="$OUT/$tag.log" --stderr="$OUT/$tag.err" --terminate-running-process booted $B "$@" >/dev/null; for i in $(seq 1 $n); do sleep $gap; xcrun simctl io booted screenshot --type=jpeg "$OUT/$tag-$i.jpg" >/dev/null 2>&1; done; }
(cd /tmp && swiftc -O -o /tmp/nt "$GITHUB_WORKSPACE/ci/test/main.swift" "$GITHUB_WORKSPACE/App/Sources/Night.swift" && perl -e "alarm shift; exec @ARGV" 120 /tmp/nt "$GITHUB_WORKSPACE/App/Resources/coffee.jpg") > "$OUT/night.txt" 2>&1
while read -r l; do [ -n "$l" ] && shoot $l; done < ci/demos.txt
xcrun simctl terminate booted $B 2>/dev/null
cp ~/Library/Logs/DiagnosticReports/GudoCam*.ips "$OUT/" 2>/dev/null; rm -f ~/Library/Logs/DiagnosticReports/GudoCam*.ips
git log -1 --format=%s | grep -q '\[ipa\]' && bash ci/device.sh; exit 0
