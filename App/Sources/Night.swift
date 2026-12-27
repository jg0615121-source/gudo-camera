import CoreImage
import Vision
import ImageIO

/// 어두운 곳에서 여러 장을 맞춰 겹쳐 잡티를 줄인다. 그사이 움직인 것은 첫 장만 쓴다
enum Night {
    static func merge(_ shots: [Data], _ ctx: CIContext, within limit: Double = 9, p3: CGColorSpace = CGColorSpace(name: CGColorSpace.displayP3)!) -> (image: CIImage, used: Int)? {
        let all = shots.compactMap { CIImage(data: $0, options: [.applyOrientationProperty: true]) }; guard let first = all.first else { return nil }
        let e = first.extent, k = min(1, 1600 / max(e.width, e.height)), box = CGRect(x: 0, y: 0, width: floor(e.width * k), height: floor(e.height * k)), wide = CGColorSpace(name: CGColorSpace.extendedLinearDisplayP3)!
        func small(_ i: CIImage) -> CGImage? { ctx.createCGImage(i.transformed(by: CGAffineTransform(scaleX: k, y: k)), from: box, format: .RGBA8, colorSpace: p3) }
        guard let ref = small(first) else { return nil }; var acc = first, used = 1; let calm = Double(max(e.width, e.height)) / 420
        func seen(_ i: CIImage) -> CIImage { i.clampedToExtent().applyingFilter("CIGaussianBlur", parameters: [kCIInputRadiusKey: calm]).cropped(to: e).applyingFilter("CILinearToSRGBToneCurve") } // 잡티를 눌러 놓고 눈에 보이는 밝기로 비교
        let base = seen(first)
        let end = Date().addingTimeInterval(limit); for i in all.dropFirst() where i.extent == e {
            if Date() > end { break } // 오래 걸리면 거기까지만 겹친다
            guard let c = small(i) else { continue }; let r = VNHomographicImageRegistrationRequest(targetedCGImage: c, options: [:]); try? VNImageRequestHandler(cgImage: ref, options: [:]).perform([r])
            guard let H = r.results?.first?.warpTransform, let w = warp(i, H, k, e) else { continue }
            let d = base.applyingFilter("CIColorAbsoluteDifference", parameters: ["inputImage2": seen(w)]).applyingFilter("CIMaximumComponent"), n = CGFloat(used + 1), top = 1 / n, gain = top / 0.05 // 차이 0.03까지는 그대로 믿고 0.08이면 버린다
            let m = d.applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: -gain, y: 0, z: 0, w: 0), "inputGVector": CIVector(x: -gain, y: 0, z: 0, w: 0), "inputBVector": CIVector(x: -gain, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0.08 * gain, y: 0.08 * gain, z: 0.08 * gain, w: 0)]).applyingFilter("CIColorClamp", parameters: ["inputMinComponents": CIVector(x: 0, y: 0, z: 0, w: 1), "inputMaxComponents": CIVector(x: top, y: top, z: top, w: 1)])
            let mix = w.applyingFilter("CIBlendWithMask", parameters: [kCIInputBackgroundImageKey: acc, kCIInputMaskImageKey: m]).cropped(to: e); guard let g = ctx.createCGImage(mix, from: e, format: .RGBAh, colorSpace: wide) else { continue }; acc = CIImage(cgImage: g).transformed(by: CGAffineTransform(translationX: e.minX, y: e.minY)); used += 1
        }
        return (acc.settingProperties(first.properties), used)
    }
    /// 잡티가 줄어든 만큼 어두운 곳을 살짝 밝힌다. 이미 밝으면 그대로
    static func lift(_ i: CIImage, _ ctx: CIContext) -> CIImage {
        let k = 160 / max(i.extent.width, i.extent.height), p = i.transformed(by: CGAffineTransform(scaleX: k, y: k)), w = Int(p.extent.width), h = Int(p.extent.height); var d = [UInt8](repeating: 0, count: w * h * 4)
        ctx.render(p, toBitmap: &d, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!); var l: [Int] = []; for j in stride(from: 0, to: d.count, by: 4) { l.append((Int(d[j]) * 3 + Int(d[j + 1]) * 6 + Int(d[j + 2])) / 10) }; l.sort()
        let mid = Double(l[l.count / 2]) / 255, up = min(0.75, max(0, (0.36 - mid) * 2.6)); if up < 0.05 { return i }
        return i.applyingFilter("CIHighlightShadowAdjust", parameters: ["inputShadowAmount": up * 0.7, "inputHighlightAmount": 1.0, kCIInputRadiusKey: max(i.extent.width, i.extent.height) / 80]).cropped(to: i.extent).applyingFilter("CIExposureAdjust", parameters: [kCIInputEVKey: up * 0.6]).settingProperties(i.properties)
    }
    static func warp(_ i: CIImage, _ H: matrix_float3x3, _ k: CGFloat, _ e: CGRect) -> CIImage? { // 줄인 그림에서 찾은 변형을 원래 크기에 적용
        func at(_ x: CGFloat, _ y: CGFloat) -> CIVector? { let v = H * SIMD3<Float>(Float(x * k), Float(y * k), 1); if abs(v.z) < 1e-6 { return nil }; return CIVector(x: CGFloat(v.x / v.z) / k, y: CGFloat(v.y / v.z) / k) }
        guard let a = at(0, 0), let b = at(e.width, 0), let c = at(0, e.height), let d = at(e.width, e.height) else { return nil }; let far = max(hypot(a.x, a.y), hypot(b.x - e.width, b.y), hypot(c.x, c.y - e.height), hypot(d.x - e.width, d.y - e.height)); if far > e.width * 0.12 { return nil } // 엉뚱하게 맞춘 것은 버린다
        return i.clampedToExtent().cropped(to: e).applyingFilter("CIPerspectiveTransform", parameters: ["inputBottomLeft": a, "inputBottomRight": b, "inputTopLeft": c, "inputTopRight": d]).clampedToExtent().cropped(to: e)
    }
}
