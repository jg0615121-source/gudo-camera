# 구도 카메라 시험 도구

앱은 `main` 가지에 있다. 먼저 그쪽 `NOTES.md`를 읽는다. 여기에는 시험 도구만 둔다.

## 준비

```
git clone -b dev https://github.com/jg0615121-source/gudo-camera gudo-dev && cd gudo-dev
git clone -b main https://github.com/jg0615121-source/gudo-camera app
pip install playwright && playwright install chromium
```

앱을 다른 곳에 두었으면 `GUDO_APP=앱폴더`를 붙인다. 화면 사진은 `out/`에 남는다.

## 이 컴퓨터에서

| 명령 (`test/` 안에서) | 보는 것 |
| --- | --- |
| `node say.mjs` | 물건 수, 종류, 구도의 모든 조합 268,128가지에서 말과 선이 제대로 나오는지. 3초면 끝난다. `coach.js`를 고치면 꼭 돌린다 |
| `python3 flow.py [table coffee road cat]` | 켜면 알아서 구도를 잡고, 안내대로 움직이고, 찍어서 리뷰를 볼 때까지 |
| `python3 hard.py [이름]` | 흐림, 흔들림, 어두움, 센서 없음, 느린 폰에서도 안내가 나오고, 흐린데 찍으라고 하지는 않는지 |
| `GUDO_PHOTOS=폴더 python3 photos.py 0 28` | 사진 여러 장의 추천을 한 장에 모아 눈으로 본다 |

`sim.js`가 가짜 폰이다. 카메라, 배율, 12MP 사진, 기울기, 손떨림을 흉내 내고 안내가 시키는 대로 폰과 물건을 옮긴다.

## 아이폰 사파리에서

`dev`에 올리면 GitHub의 맥이 아이폰 시뮬레이터를 켜고 `main`의 앱을 사파리로 돌린다(`.github/workflows/iphone.yml`). 카메라 영상만 가짜다. 켜지는 데 5~15분, 한 번 도는 데 5분쯤 걸린다. `test/robot.js`가 화면 안에서 스스로 누른다: 구도 맞추기, 찍기, 리뷰, 필터, 카드 저장, 도감, 톡 눌러 밝기 조절. 켜져 있는 동안 `main`이나 `dev`를 고쳐 올리면 바로 다시 돌린다. 이때 `dev` 커밋 글에 `[skip ci]`를 넣어야 새로 켜지 않고 이어서 돈다.

`bash ci/result.sh`로 결과를 받는다. `all.txt`에서 `err`, `rej`, `warn`이 있는지, `ready`가 모두 `true`인지 본다.

## 장면

`test/scene/`의 컵과 고양이 사진은 scikit-image에 들어 있는 공개 사진(CC0)이고, 오렌지, 탁자, 길, 사람(`doll.jpg`)은 직접 그렸다. 다른 사람의 사진은 올리지 않는다.
