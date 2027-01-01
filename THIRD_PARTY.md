# 가져다 쓴 것

학습된 모델은 모두 공개된 것이다. 학습에 쓰인 사진 모음(COCO, MIT-Adobe FiveK, PPR10K 등)에는 따로 이용 조건이 있으니, 개인용이 아니라 판매용으로 쓰려면 그 조건을 먼저 확인해야 한다.

## YOLOX-Tiny — `models/detect.onnx`
https://github.com/Megvii-BaseDetection/YOLOX · Copyright (c) 2021-2022 Megvii Inc. · Apache License 2.0
(https://www.apache.org/licenses/LICENSE-2.0)
바꾼 점: 가중치를 16비트로 저장해 크기를 줄였다.

## U²-Net (small, U²-Netp) — `models/salient.onnx`
https://github.com/xuebinqin/U-2-Net · Xuebin Qin 외 · Apache License 2.0
바꾼 점: 가중치를 16비트로 저장해 크기를 줄였다.

## YuNet (libfacedetection.train) — `models/face.onnx`
https://github.com/ShiqiYu/libfacedetection.train · Copyright (c) 2022-2026, Shiqi Yu · BSD 3-Clause License
바꾼 점: 가중치를 16비트로 저장해 크기를 줄였다.

```
BSD 3-Clause License

Copyright (c) 2022-2026, Shiqi Yu <shiqi.yu@gmail.com>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice,
   this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice,
   this list of conditions and the following disclaimer in the documentation
   and/or other materials provided with the distribution.

3. Neither the name of the copyright holder nor the names of its contributors
   may be used to endorse or promote products derived from this software
   without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Grid Anchor based Image Cropping (GAIC, MobileNetV2) — `models/view.onnx`, `models/rank.onnx`
https://github.com/HuiZeng/Grid-Anchor-based-Image-Cropping-Pytorch
https://github.com/lld533/Grid-Anchor-based-Image-Cropping-Pytorch · MIT License
바꾼 점: PyTorch 가중치를 ONNX 두 개로 옮기고 16비트로 저장했다.

```
MIT License

Copyright (c) 2017 Max deGroot, Ellis Brown

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## MoveNet SinglePose Lightning (v4) — `models/pose.onnx`
Google(TensorFlow Hub) · Apache License 2.0
ONNX로 옮겨 둔 것을 https://github.com/Kazuhito00/MoveNet-Python-Example (Apache License 2.0)에서 받았다.
바꾼 점: 가중치를 16비트로 저장해 크기를 줄였다.

## 사진 보정 모델 셋을 하나로 묶은 것 — `models/retouch.onnx`
셋 다 MIT-Adobe FiveK의 C 보정가가 고친 사진으로 학습된 것이다.

- Image-Adaptive 3D LUT · https://github.com/HuiZeng/Image-Adaptive-3DLUT · Hui Zeng 외 · Apache License 2.0
- AdaInt (안에 든 AiLUT-Transform) · https://github.com/ImCharlesY/AdaInt · Canqian Yang 외, Copyright (c) MMEditing Authors · Apache License 2.0
- NeurOp · https://github.com/amberwangyili/neurop · Copyright (c) 2022 YILI WANG · MIT License (위 GAIC과 같은 문구)

바꾼 점: PyTorch 가중치를 ONNX로 옮기고, 결과를 33칸 색 표로 바꿔 셋을 평균 냈다. 사진 487장에서 잰 가운데 값을 빼고, 들어오는 사진의 대비를 누르는 계산을 붙였다. 16비트로 저장했다.

## 인물 보정 모델 셋을 하나로 묶은 것 — `models/portrait.onnx`
NeurOp · https://github.com/amberwangyili/neurop · Copyright (c) 2022 YILI WANG · MIT License (위 GAIC과 같은 문구)
인물 사진 모음 PPR10K(https://github.com/csjliang/PPR10K)에서 보정가 a, b, c가 고친 사진으로 학습된 가중치 셋이다. 사진 모음 자체의 이용 조건은 따로 있다.
바꾼 점: PyTorch 가중치를 ONNX로 옮기고, 결과를 33칸 색 표로 바꿔 셋을 평균 냈다. 들어온 색과의 차이만 내보내게 했고 16비트로 저장했다.

## MobileNetV3-Large 0.75 — `models/place5.onnx`
https://github.com/d-li14/mobilenetv3.pytorch · Copyright (c) 2019 Duo LI · MIT License (위 GAIC과 같은 문구)
어떤 풍경인지(바다, 호수, 폭포, 산, 숲, 들판, 길, 거리, 건물, 도시, 밤, 하늘, 노을, 눈, 꽃과 풀, 벽, 방), 어느 쪽이 위인지, 하늘과 눈에 띄는 곳이 어디인지, 곳곳이 무엇인지(하늘, 물, 산, 나무, 풀, 흙, 눈, 바위, 길, 건물), 폰을 어느 쪽으로 조금 돌리면 구도가 나아질지 아는 데 쓴다.
바꾼 점: ImageNet으로 학습된 가중치의 마지막 층을 떼고, 다섯 갈래를 새로 학습해 붙였다. 16비트로 저장했다. 학습할 때 쓴 답은 공개 모델이 적어 준 것이다.
- 어떤 풍경인지: CLIP(https://github.com/openai/CLIP · MIT License)
- 하늘: xiongzhu666의 U²-Netp 하늘 모델(https://github.com/xiongzhu666/Sky-Segmentation-and-Post-processing · Copyright (c) 2021 xiongzhu666 · MIT License, 위 GAIC과 같은 문구)
- 눈에 띄는 곳: 위의 U²-Netp
- 폰을 어느 쪽으로 돌릴지: 사진에서 일부만 잘라 '지금 화면'으로 삼고, 조금씩 옮긴 틀마다 위의 GAIC 모델이 매긴 점수, 그리고 사진가가 잡은 틀(사진 전체)은 옮겨도 나아지지 않는다는 것
- 곳곳이 무엇인지, 하늘: COCO-Stuff 164k로 학습된 DeepLabV2(https://github.com/kazuto1011/deeplab-pytorch · Copyright (c) 2017 Kazuto Nakashima · MIT License, 위 GAIC과 같은 문구). COCO-Stuff의 표시는 Holger Caesar, Jasper Uijlings, Vittorio Ferrari의 것으로 CC BY 4.0이다. 이 모델 자체는 여기 들어 있지 않다

사진은 COCO와 LNSIM의 것을 학습에만 썼다. 사진은 여기 들어 있지 않다. `models/scene2.bin`도 같은 사진으로 학습한 작은 표다.

## TinyCLIP (auto, ViT-22M/32, LAION-400M) — `models/see1.onnx`
https://github.com/wkcn/TinyCLIP · https://github.com/wkcn/TinyCLIP-model-zoo · Copyright (c) Microsoft Corporation · MIT License (위 GAIC과 같은 문구)
무엇을 비추는지 알아보고, 잘 잡힌 화면인지 점수를 매기는 데 쓴다.
바꾼 점: 그림을 읽는 쪽만 떼어 ONNX로 옮기고 8비트와 16비트로 줄였다. 칸마다의 특징도 밖으로 나오게 했다.

## 위의 눈에 얹은 작은 표 둘 — `models/see1.bin`, `models/turn1.onnx`
새로 학습한 것이다. 학습에 쓴 사진은 여기 들어 있지 않다.

- 구도 점수: EVA(Explainable Visual Aesthetics) · https://github.com/kang-gnak/eva-dataset · Chen Kang, Giuseppe Valenzise, Frédéric Dufaux · CC0 1.0. 사진 4,070장마다 서른 명이 넘는 사람이 구도 점수를 주었다.
- 무엇을 비추는지: COCO와 LNSIM의 사진에 CLIP(https://github.com/openai/CLIP · MIT License) 계열의 더 큰 모델이 적어 준 답.
- 어느 쪽으로 돌리거나 물러날지: 같은 사진들에서 창을 옮겨 가며 위의 구도 점수로 매긴 것.

## ONNX Runtime Web 1.31.1 — `lib/`
https://github.com/microsoft/onnxruntime · Copyright (c) Microsoft Corporation · MIT License
