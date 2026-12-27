# 시뮬레이터에서 스스로 찍게 하고 화면을 남긴다
B=com.gudocam.app; APP=$(ls -d /tmp/dd/Build/Products/Debug-iphonesimulator/*.app | head -1); xcrun simctl install booted "$APP"; xcrun simctl privacy booted grant photos-add $B; xcrun simctl privacy booted grant photos $B 2>/dev/null
shoot() { local tag=$1 n=$2 gap=$3; shift 3; xcrun simctl terminate booted $B 2>/dev/null; xcrun simctl launch --stdout="$OUT/$tag.log" --stderr="$OUT/$tag.err" --terminate-running-process booted $B "$@" >/dev/null; for i in $(seq 1 $n); do sleep $gap; xcrun simctl io booted screenshot --type=jpeg "$OUT/$tag-$i.jpg" >/dev/null 2>&1; done; }
shoot a 14 2 -photo coffee -x 0.42 -y 0.5 -w 0.8 -trust -pose -script
