# 구도 카메라 (아이폰 앱)

혼자 쓰려고 만든 아이폰 카메라 앱입니다. 화면 속 물건과 사람을 알아보고, 어디에 두고 얼마나 당겨 찍으면 좋은지 알려 줍니다. 모든 계산은 폰 안에서 합니다.

- `App/Sources` 앱 코드 (SwiftUI, AVFoundation, Core Image, Core ML)
- `App/Models` 물체·얼굴·구도 모델 (Core ML). 출처와 이용 조건은 `THIRD_PARTY.md`
- `ci` 맥에서 짓고 가상 아이폰으로 시험하는 스크립트
- `tools` 모델을 Core ML로 옮긴 스크립트

설치 파일은 [릴리스](https://github.com/jg0615121-source/gudo-camera/releases/tag/iphone)에 있습니다. 애플 계정으로 서명해야 깔립니다.
