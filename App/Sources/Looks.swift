import CoreImage
import CoreImage.CIFilterBuiltins

/// 색감. 계산은 사람 눈에 고르게 느껴지는 색 공간(OKLab)에서 하고, 색 표(3D LUT) 하나로 굽는다
struct Tone: Codable, Equatable { var expo = 0.0, black = 0.0, white = 1.0, contrast = 0.0, warm = 0.0, tint = 0.0, sat = 0.0, dark = 0.0, light = 0.0 }

enum Style: String, CaseIterable, Codable, Identifiable { case base, film, clear, deep, old, mono, none
    var id: String { rawValue }
    var name: String { switch self { case .base: return "자동"; case .film: return "필름"; case .clear: return "맑게"; case .deep: return "깊게"; case .old: return "빈티지"; case .mono: return "흑백"; case .none: return "원본" } }
    var grain: Double { switch self { case .film: return 0.022; case .old: return 0.032; case .mono: return 0.028; default: return 0 } }
    var glow: Double { switch self { case .film: return 0.6; case .old: return 0.8; case .mono: return 0.3; default: return 0 } }
    var curve: [(Double, Double)] { switch self {
        case .base: return [(0, 0), (0.3, 0.288), (0.57, 0.575), (0.82, 0.828), (1, 1)]
        case .film: return [(0, 0.075), (0.25, 0.262), (0.57, 0.6), (0.82, 0.846), (1, 0.97)]
        case .clear: return [(0, 0.04), (0.3, 0.362), (0.57, 0.655), (0.82, 0.878), (1, 1)]
        case .deep: return [(0, 0), (0.3, 0.24), (0.57, 0.532), (0.82, 0.818), (1, 1)]
        case .old: return [(0, 0.13), (0.25, 0.3), (0.57, 0.585), (0.82, 0.795), (1, 0.935)]
        case .mono: return [(0, 0.012), (0.3, 0.262), (0.57, 0.565), (0.82, 0.85), (1, 1)]
        case .none: return [(0, 0), (1, 1)] } }
    // 빨강 주황(피부) 노랑 초록 청록 파랑 보라 자홍: [색상 이동, 진하기 배, 밝기 더하기]
    var hue: [[Double]]? { switch self {
        case .base: return [[0, 1, 0], [0, 0.97, 0], [0, 0.96, 0], [-3, 0.92, 0], [0, 0.97, 0], [0, 0.97, 0], [0, 1, 0], [0, 1, 0]]
        case .film: return [[4, 0.88, 0], [2, 0.92, 0.012], [-6, 0.8, 0], [-12, 0.64, -0.012], [-8, 0.68, 0], [-9, 0.7, 0.008], [0, 0.75, 0], [6, 0.82, 0]]
        case .clear: return [[0, 0.88, 0.01], [-2, 0.82, 0.018], [0, 0.78, 0.012], [4, 0.76, 0.022], [0, 0.85, 0.015], [-8, 0.92, 0.012], [0, 0.88, 0.01], [-2, 0.88, 0.01]]
        case .deep: return [[0, 1.02, 0], [0, 0.98, 0], [0, 1, 0], [-4, 0.95, -0.01], [0, 1, -0.01], [3, 1.02, -0.02], [0, 1, 0], [0, 1, 0]]
        case .old: return [[4, 0.74, 0], [0, 0.78, 0.005], [-6, 0.7, 0], [-10, 0.5, 0], [-8, 0.55, 0], [-10, 0.55, 0], [0, 0.6, 0], [0, 0.7, 0]]
        default: return nil } }
    var low: (Double, Double) { switch self { case .film: return (-0.01, -0.012); case .clear: return (-0.001, -0.008); case .deep: return (-0.002, -0.008); case .old: return (-0.008, 0.002); default: return (0, 0) } }
    var high: (Double, Double) { switch self { case .film: return (0.004, 0.02); case .clear: return (-0.002, -0.007); case .deep: return (0.002, 0.008); case .old: return (0.006, 0.03); default: return (0, 0) } }
    var dense: Double { switch self { case .base: return 0.03; case .film: return 0.1; case .deep: return 0.18; case .old: return 0.08; default: return 0 } }
}

enum Looks {
    static let p3 = CGColorSpace(name: CGColorSpace.displayP3)!, srgb = CGColorSpace(name: CGColorSpace.sRGB)!
    private static func dec(_ v: Double) -> Double { v <= 0.04045 ? v / 12.92 : pow((v + 0.055) / 1.055, 2.4) }
    private static func enc(_ v: Double) -> Double { v <= 0 ? 0 : v <= 0.0031308 ? v * 12.92 : 1.055 * pow(v, 1 / 2.4) - 0.055 }
    private static func spline(_ P: [(Double, Double)]) -> [Double] { // 점들을 지나는, 뒤집히지 않는 부드러운 곡선
        let n = P.count; var d: [Double] = [], m: [Double] = [], T = [Double](repeating: 0, count: 1025); for i in 0..<n - 1 { d.append((P[i + 1].1 - P[i].1) / (P[i + 1].0 - P[i].0)) }
        m.append(d[0]); if n > 2 { for i in 1..<n - 1 { m.append(d[i - 1] * d[i] <= 0 ? 0 : 2 / (1 / d[i - 1] + 1 / d[i])) } }; m.append(d[n - 2]); var i = 0
        for k in 0...1024 { let x = Double(k) / 1024; while i < n - 2, x > P[i + 1].0 { i += 1 }; let h = P[i + 1].0 - P[i].0, t = (x - P[i].0) / h, a = t * t * t, b = t * t
            let p0 = (2 * a - 3 * b + 1) * P[i].1, p1 = (a - 2 * b + t) * h * m[i], p2 = (3 * b - 2 * a) * P[i + 1].1, p3 = (a - b) * h * m[i + 1]; T[k] = p0 + p1 + p2 + p3 }
        return T }
    @inline(__always) private static func read(_ T: [Double], _ x: Double) -> Double { let p = clamp(x, 0, 1) * 1024, i = min(1023, Int(p)); return T[i] + (T[i + 1] - T[i]) * (p - Double(i)) }
    private static let hues: [Double] = [29, 58, 105, 142, 195, 257, 300, 350]
    private static func byHue(_ T: [[Double]], _ h0: Double) -> (Double, Double, Double) { let h = (h0.truncatingRemainder(dividingBy: 360) + 360).truncatingRemainder(dividingBy: 360); var i = 7; if h >= hues[0] { for k in 0..<8 where h >= hues[k] { i = k } }
        let j = (i + 1) % 8, w = (hues[j] - hues[i] + 360).truncatingRemainder(dividingBy: 360), t = (h - hues[i] + 360).truncatingRemainder(dividingBy: 360) / w, s = t * t * (3 - 2 * t); return (T[i][0] + (T[j][0] - T[i][0]) * s, T[i][1] + (T[j][1] - T[i][1]) * s, T[i][2] + (T[j][2] - T[i][2]) * s) }
    @inline(__always) private static func toRgb(_ L: Double, _ a: Double, _ b: Double) -> (Double, Double, Double) { // → 넓은 색(P3) 값
        let l0 = L + 0.3963377774 * a + 0.2158037573 * b, m0 = L - 0.1055613458 * a - 0.0638541728 * b, s0 = L - 0.0894841775 * a - 1.291485548 * b, l = l0 * l0 * l0, m = m0 * m0 * m0, s = s0 * s0 * s0
        let R = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, G = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, B = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s
        return (0.8224621 * R + 0.177538 * G, 0.0331941 * R + 0.9668058 * G, 0.0170827 * R + 0.0723974 * G + 0.9105199 * B)
    }
    /// 색 표 굽기. 값은 P3 기준
    static func bake(_ k: Style, _ t: Tone, _ N: Int = 33) -> [Float] {
        var out = [Float](repeating: 1, count: N * N * N * 4); let D = Double(N - 1), lin = (0..<N).map { dec(Double($0) / D) }
        if k == .none, t == Tone(dark: t.dark, light: t.light) { var p = 0; for z in 0..<N { for y in 0..<N { for x in 0..<N { out[p] = Float(Double(x) / D); out[p + 1] = Float(Double(y) / D); out[p + 2] = Float(Double(z) / D); p += 4 } } }; return out }
        let C = spline(k.curve), S = spline([(0, 0), (0.3, 0.3 - 0.06 * t.contrast), (0.57, 0.57), (0.82, 0.82 + 0.045 * t.contrast), (1, 1)]), g = pow(2, t.expo / 3), g4 = pow(g, 4) - 1
        func tone(_ L: Double) -> Double { let L2 = L * L, v = L * g / pow(1 + L2 * L2 * g4, 0.25), u = max(0, 1 - v); return read(C, read(S, max(0, v - t.black * u * u * u) / t.white)) }
        var wr = 1 + 0.16 * t.warm + 0.04 * t.tint, wg = 1 - 0.05 * t.tint, wb = 1 - 0.2 * t.warm + 0.04 * t.tint; let wy = 0.2126 * wr + 0.7152 * wg + 0.0722 * wb; wr /= wy; wg /= wy; wb /= wy
        let hue = k.hue, low = k.low, high = k.high, dense = k.dense
        out.withUnsafeMutableBufferPointer { o in DispatchQueue.concurrentPerform(iterations: N) { z in var p = z * N * N * 4
            for y in 0..<N { for x in 0..<N { defer { p += 4 }
                let r0 = lin[x], g0 = lin[y], b0 = lin[z], r = (1.2249401763 * r0 - 0.2249401763 * g0) * wr, G = (-0.0420569547 * r0 + 1.0420569547 * g0) * wg, b = (-0.0196375546 * r0 - 0.0786360456 * g0 + 1.0982736001 * b0) * wb
                if k == .mono { let v = max(0, 0.38 * r + 0.5 * G + 0.12 * b), L = tone(cbrt(v)), e = Float(clamp(enc(L * L * L), 0, 1)); o[p] = e; o[p + 1] = e; o[p + 2] = e; continue }
                let l = cbrt(0.4122214708 * r + 0.5363325363 * G + 0.0514459929 * b), m = cbrt(0.2119034982 * r + 0.6806995451 * G + 0.1073969566 * b), s = cbrt(0.0883024619 * r + 0.2817188376 * G + 0.6299787005 * b)
                let L0 = max(1e-4, 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s), A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
                var c = hypot(A, B), h = atan2(B, A) * 180 / .pi, L = tone(L0), add = 0.0; c *= min(1.35, pow(max(0, L) / L0, 0.85))
                if let hue { let (dh, mm, dl) = byHue(hue, h), w = min(1, c / 0.05); h += dh * w; c *= 1 + (mm - 1) * w; add = dl * w }
                c *= 1 + t.sat * (t.sat > 0 ? 1.1 - min(1, c / 0.25) * 0.75 : 1); L = clamp(L + add - dense * c, 0, 1); let u = cos(h * .pi / 180), v = sin(h * .pi / 180)
                if c > 0.02 { var a = 0.0, e = 0.4; for _ in 0..<9 { let q = (a + e) / 2, f = toRgb(L, q * u, q * v), ok = min(f.0, f.1, f.2) >= -1e-4 && max(f.0, f.1, f.2) <= 1.0001; if ok { a = q } else { e = q } }; let f = c / max(a, 1e-3); if f > 0.72 { c = a * (0.72 + 0.28 * (1 - exp(-(f - 0.72) / 0.28))) } } // 형광빛 방지
                let dk = (1 - L) * (1 - L) * 1.6, lt = L * L * (1 - pow(L, 12)), f = toRgb(L, c * u + low.0 * dk + high.0 * lt, c * v + low.1 * dk + high.1 * lt)
                o[p] = Float(clamp(enc(f.0), 0, 1)); o[p + 1] = Float(clamp(enc(f.1), 0, 1)); o[p + 2] = Float(clamp(enc(f.2), 0, 1))
            } } } }
        return out
    }
    static func cube(_ v: [Float]) -> CIFilter { let n = Int((Double(v.count) / 4).squareRoot().squareRoot()), N = [17, 25, 33].min { abs($0 * $0 * $0 * 4 - v.count) < abs($1 * $1 * $1 * 4 - v.count) } ?? n
        let f = CIFilter.colorCubeWithColorSpace(); f.cubeDimension = Float(N); f.cubeData = v.withUnsafeBufferPointer { Data(buffer: $0) }; f.colorSpace = p3; return f }

    /// 사진마다 다른 기본값. im: 줄인 사진, subject: 주인공 상자(0~1)
    static func auto(_ im: Pixels, subject: Box?, kind: String) -> Tone {
        var all: [Float] = [], who: [Float] = [], R = 0.0, G = 0.0, B = 0.0, W = 0.0
        for y in stride(from: 0, to: im.h, by: 2) { for x in stride(from: 0, to: im.w, by: 2) { let j = (y * im.w + x) * 4, r = Double(im.d[j]) / 255, g = Double(im.d[j + 1]) / 255, b = Double(im.d[j + 2]) / 255, lr = dec(r), lg = dec(g), lb = dec(b), l = cbrt(0.2126 * lr + 0.7152 * lg + 0.0722 * lb), hi = max(r, g, b), lo = min(r, g, b); all.append(Float(l))
            if let s = subject, s.holds(Double(x) / Double(im.w), Double(y) / Double(im.h)) { who.append(Float(l)) }; let s = hi > 0 ? (hi - lo) / hi : 0; if l > 0.35, l < 0.95, s < 0.3 { let k = (1 - s / 0.3) * l; R += lr * k; G += lg * k; B += lb * k; W += k } } }
        all.sort(); who.sort(); let p1 = Double(percentile(all, 0.01)), p10 = Double(percentile(all, 0.1)), p50 = Double(percentile(all, 0.5)), p90 = Double(percentile(all, 0.9)), p99 = Double(percentile(all, 0.99)), me: Double? = who.count > 40 ? Double(percentile(who, 0.55)) : nil, night = p50 < 0.3 && p90 < 0.72
        let want = kind == "person" ? 0.67 : kind == "food" ? 0.64 : 0.59, now = me.map { kind == "person" ? $0 : 0.6 * $0 + 0.4 * p50 } ?? p50; var expo = 3 * log2(want / max(0.12, now)); expo = clamp(expo * (expo > 0 ? 0.36 : 0.2), -0.1, 0.6); if night { expo = clamp(expo, 0, 0.3) }; if p99 > 0.985, expo > 0 { expo *= 0.8 }
        let enough = W > Double(all.count) * 0.03, mean = max(1e-6, (R + G + B) / 3), cast = enough ? clamp((R - B) / mean / 0.5, -1, 1) : 0, green = enough ? clamp((G - (R + B) / 2) / mean / 0.15, -1, 1) : 0
        var t = Tone(); t.expo = expo; t.black = clamp((p1 - 0.06) * 0.8, 0, 0.13); t.white = p99 < 0.955 ? clamp(p99 + 0.035, 0.9, 1) : 1; t.contrast = clamp((0.5 - (p90 - p10)) * 1.2, -0.3, 0.5)
        t.warm = abs(cast) > 0.3 ? -(cast - (cast > 0 ? 0.3 : -0.3)) * (kind == "food" && cast > 0 ? 0.2 : 0.36) : 0; t.tint = abs(green) > 0.4 ? (green - (green > 0 ? 0.4 : -0.4)) * 0.25 : 0
        t.dark = clamp((0.42 - (me ?? p50)) * 1.3 + (night ? 0 : (0.24 - p10) * 0.6), 0, night ? 0.3 : 0.5); t.light = clamp((p99 - 0.97) * 8, 0, 0.3); return t
    }
    /// 고른 색감에 손으로 만진 값과 세기를 더해 사진에 입힌다
    static func dress(_ image: CIImage, _ e: Edit, _ auto: Tone, fast: Bool = false) -> CIImage {
        if e.look == .none, e.hand == Hand() { return image }
        let none = e.look == .none, k = e.power, h = e.hand, N = fast ? 25 : 33; var a = none ? Tone() : auto; let shade = (none ? 0 : a.dark * (e.look == .base ? k : 1)) + h.dark * 0.7, bright = (none ? 0 : a.light * (e.look == .base ? k : 1)) - h.light * 1.0
        a.expo += h.expo * 1.1; a.contrast += h.contrast * 0.9; a.warm += h.warm * 0.7; a.sat += h.sat * (h.sat < 0 ? 1 : 0.7); a.dark = 0; a.light = 0
        var lut = bake(e.look, a, N); if !none, k < 0.995 { var b = none ? Tone() : e.look == .base ? Tone() : a; if e.look == .base { b.expo = h.expo * 1.1; b.contrast = h.contrast * 0.9; b.warm = h.warm * 0.7; b.sat = a.sat }; let plain = bake(e.look == .base ? .none : .base, b, N); for i in lut.indices { lut[i] = plain[i] + (lut[i] - plain[i]) * Float(k) } }
        var im = image; let size = max(image.extent.width, image.extent.height)
        if abs(shade) > 0.01 || abs(bright) > 0.01 { let f = CIFilter.highlightShadowAdjust(); f.inputImage = im; f.shadowAmount = Float(clamp(shade * 0.9, -1, 1)); f.highlightAmount = Float(clamp(1 - bright * 0.6, 0, 1)); f.radius = Float(size / 90); im = f.outputImage?.cropped(to: image.extent) ?? im }
        let c = cube(lut); c.setValue(im, forKey: kCIInputImageKey); im = c.outputImage ?? im
        let glow = e.look.glow * k; if glow > 0.01, !fast { let b = CIFilter.bloom(); b.inputImage = im; b.radius = Float(size / 70); b.intensity = Float(glow * 0.28); im = b.outputImage?.cropped(to: image.extent) ?? im }
        if h.sharp > 0.01, !fast { let s = CIFilter.sharpenLuminance(); s.inputImage = im; s.sharpness = Float(h.sharp * 0.9); s.radius = Float(size / 2400); im = s.outputImage?.cropped(to: image.extent) ?? im }
        let grain = e.look.grain * k + max(0, h.grain) * 0.06; if grain > 0.002, !fast { im = addGrain(im, grain, size) }; return im
    }
    private static func addGrain(_ im: CIImage, _ amount: Double, _ size: CGFloat) -> CIImage {
        guard let n = CIFilter.randomGenerator().outputImage else { return im }; let s = max(1, size / 1500)
        let g = n.transformed(by: CGAffineTransform(scaleX: s, y: s)).applyingFilter("CIGaussianBlur", parameters: ["inputRadius": s * 0.45]).applyingFilter("CIColorMatrix", parameters: ["inputRVector": CIVector(x: 0, y: amount * 2.6, z: 0, w: 0), "inputGVector": CIVector(x: 0, y: amount * 2.6, z: 0, w: 0), "inputBVector": CIVector(x: 0, y: amount * 2.6, z: 0, w: 0), "inputAVector": CIVector(x: 0, y: 0, z: 0, w: 0), "inputBiasVector": CIVector(x: 0.5 - amount * 1.3, y: 0.5 - amount * 1.3, z: 0.5 - amount * 1.3, w: 1)]).cropped(to: im.extent)
        return g.applyingFilter("CISoftLightBlendMode", parameters: [kCIInputBackgroundImageKey: im]).cropped(to: im.extent)
    }
}

struct Hand: Codable, Equatable { var expo = 0.0, contrast = 0.0, light = 0.0, dark = 0.0, warm = 0.0, sat = 0.0, sharp = 0.0, grain = 0.0 } // −1 ~ 1
struct Edit: Codable, Equatable { var look: Style = .base, power = 1.0, hand = Hand(), ratio: Double? = nil, rot = 0.0, zoom = 1.0, dx = 0.0, dy = 0.0 }
