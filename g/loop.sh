#!/bin/bash
# 안드로이드 에뮬레이터에 들어 있는 구글 포토로 같은 사진을 보정해 본다
set -u; export OUT=/tmp/out; say() { echo "$(date +%H:%M:%S) $*"; }
git config --global user.name ci; git config --global user.email ci@users.noreply.github.com
URL="https://x-access-token:$(git config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2)@github.com/$GITHUB_REPOSITORY"
echo 'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"' | sudo tee /etc/udev/rules.d/99-kvm4all.rules >/dev/null; sudo udevadm control --reload-rules; sudo udevadm trigger --name-match=kvm; ls -la /dev/kvm
export ANDROID_HOME=${ANDROID_HOME:-/usr/local/lib/android/sdk}; B=$(ls -d $ANDROID_HOME/cmdline-tools/*/bin | tail -1); export PATH="$B:$ANDROID_HOME/platform-tools:$ANDROID_HOME/emulator:$PATH"; IMG="system-images;android-35;google_apis_playstore;x86_64"
yes | sdkmanager --licenses >/dev/null 2>&1; sdkmanager "$IMG" "emulator" "platform-tools" 2>&1 | tail -2; echo no | avdmanager create avd -f -n t -k "$IMG" -d pixel_6 2>&1 | tail -1
printf 'hw.ramSize=4096\nhw.gpu.enabled=yes\nhw.gpu.mode=swiftshader_indirect\ndisk.dataPartition.size=6G\n' >> ~/.android/avd/t.avd/config.ini
emulator -avd t -no-window -gpu swiftshader_indirect -no-snapshot -noaudio -no-boot-anim -accel on > /tmp/emu.txt 2>&1 &
adb wait-for-device; for i in $(seq 1 150); do [ "$(adb shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && break; sleep 2; done; say "켜짐 $i"; sleep 5
rm -rf /tmp/back && git init -q /tmp/back && git -C /tmp/back remote add origin "$URL"
last=""; end=$((SECONDS + 9000)); idle=$SECONDS
while [ $SECONDS -lt $end ] && [ $((SECONDS - idle)) -lt 1800 ]; do
  now=$(git ls-remote "$URL" refs/heads/bench | cut -c1-40)
  if [ -n "$now" ] && [ "$now" != "$last" ]; then
    last=$now; git fetch -q --depth 1 "$URL" bench && git checkout -qf FETCH_HEAD; [ -f g/stop ] && break
    rm -rf $OUT && mkdir -p $OUT; t=$SECONDS; timeout 5400 bash g/run.sh > $OUT/all.txt 2>&1; echo "${now:0:7} 코드 $? $((SECONDS - t))초" > $OUT/done.txt; tail -3 /tmp/emu.txt >> $OUT/done.txt
    (cd /tmp/back && git checkout -q --orphan "r$SECONDS$RANDOM" 2>/dev/null; git rm -rqf . 2>/dev/null; rm -rf out && cp -R "$OUT" out && git add -Af . && git commit -qm "${now:0:7}" && git push -qf origin HEAD:refs/heads/bench-out-g); say "보냄"; idle=$SECONDS
  fi
  sleep 3
done
adb emu kill
