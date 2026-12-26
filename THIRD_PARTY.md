# 가져다 쓴 것

## YOLOX-Tiny — `models/detect.onnx`
https://github.com/Megvii-BaseDetection/YOLOX · Copyright (c) 2021-2022 Megvii Inc. · Apache License 2.0
(https://www.apache.org/licenses/LICENSE-2.0)
바꾼 점: 가중치를 16비트로 저장해 크기를 줄였다.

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

## ONNX Runtime Web 1.31.1 — `lib/`
https://github.com/microsoft/onnxruntime · Copyright (c) Microsoft Corporation · MIT License
