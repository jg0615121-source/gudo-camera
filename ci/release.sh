#!/bin/bash
# 폰에서 받을 수 있게 저장소의 릴리스에 올린다
set -u; T=$(git -C "$GITHUB_WORKSPACE" config --get http.https://github.com/.extraheader | sed 's/.*basic //' | base64 -d | cut -d: -f2); export GH_TOKEN=$T; R=$GITHUB_REPOSITORY; [ -f "$OUT/GudoCam.ipa" ] || exit 1
gh release view iphone -R $R >/dev/null 2>&1 || gh release create iphone -R $R --target ios --title "구도 카메라 아이폰 앱" --notes "개인용 아이폰 앱 설치 파일입니다. 애플 계정으로 서명해서 설치합니다."
gh release upload iphone "$OUT/GudoCam.ipa" -R $R --clobber && gh release view iphone -R $R --json assets --jq '.assets[] | "\(.name) \(.size) \(.url)"' > "$OUT/release.txt"
