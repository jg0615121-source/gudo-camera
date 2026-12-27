import CoreImage

extension CIImage {
    /// 줄여서 화소로 꺼낸다. canvas가 있으면 그 크기 판의 왼쪽 위에 놓고 나머지는 회색
    func pixels(_ ctx: CIContext, _ w: Int, _ h: Int, canvas: Int? = nil) -> Pixels {
        let W = canvas ?? w, H = canvas ?? h, s = transformed(by: CGAffineTransform(translationX: -extent.minX, y: -extent.minY)).transformed(by: CGAffineTransform(scaleX: CGFloat(w) / extent.width, y: CGFloat(h) / extent.height)).transformed(by: CGAffineTransform(translationX: 0, y: CGFloat(H - h))), gray = CIColor(red: 114.0 / 255, green: 114.0 / 255, blue: 114.0 / 255, alpha: 1, colorSpace: Looks.srgb) ?? .gray
        var d = [UInt8](repeating: 0, count: W * H * 4); ctx.render(s.composited(over: CIImage(color: gray).cropped(to: CGRect(x: 0, y: 0, width: W, height: H))), toBitmap: &d, rowBytes: W * 4, bounds: CGRect(x: 0, y: 0, width: W, height: H), format: .RGBA8, colorSpace: Looks.srgb); return Pixels(w: W, h: H, d: d)
    }
}

/// 찍은 사진을 보고 고칠 점 하나와 더 나은 자르기를 찾는다
enum Review {
    struct Result { var note: String? = nil, crop: Edit? = nil }
    static func run(_ s: Shot, _ done: @escaping (Result) -> Void) {
        Shots.line.async {
            guard let i = Shots.open(s, 2048) else { return }; let W = Double(i.extent.width), H = Double(i.extent.height), a = W / H, dw = a >= 1 ? 640 : Int((640 * a).rounded()), dh = a >= 1 ? Int((640 / a).rounded()) : 640, sizes: [(Int, Int)] = [(256, 352), (256, 256), (256, 320), (256, 448), (352, 256), (320, 256), (448, 256)], near = sizes.min { abs(log(Double($0.0) / Double($0.1) / a)) < abs(log(Double($1.0) / Double($1.1) / a)) }!
            Brain.shared.look(det: i.pixels(Shots.ctx, dw, dh, canvas: 640), small: i.pixels(Shots.ctx, near.0, near.1), ar: a, live: false) { l in
                guard let l, let p = l.plan else { return }; var r = Result(); let main = l.subjects.first, b = main?.face?.box ?? main?.box ?? Box(0.2, 0.2 / a, 0.8, 0.8 / a), side = min(900, max(64, min(b.w, b.h) * W)), x = clamp(b.cx * W - side / 2, 0, W - side), y = clamp(b.cy * W - side / 2, 0, H - side)
                let cut = i.cropped(to: CGRect(x: x, y: H - y - side, width: side, height: side)).pixels(Shots.ctx, Int(side), Int(side)), g = cut.luma().map { UInt8(clamp($0, 0, 255)) }, n = Int(side), q = g.withUnsafeBufferPointer { Sharp.measure($0.baseAddress!, n, n, n, n / 2, n / 2, n, face: main?.face != nil) }, w = Int((27648 * a).squareRoot()), m = Coach.measure(i.pixels(Shots.ctx, w, Int(Double(w) / a)), main)
                if s.blurred || q.0 != .none && q.1 < (main?.face != nil ? 0.43 : 0.45) { r.note = s.time > 0.04 ? "손이 흔들려 흐려요. 팔꿈치를 몸에 붙이고 찍어 보세요." : "초점이 나갔어요. 조금 떨어져서 다시 찍어 보세요." } else if let t = Coach.light(m, main) { r.note = t + "." }
                if p.gap > 0.22, p.w < 0.88 || hypot(p.x - 0.5, p.y * a - 0.5) > 0.06 { var e = Edit(); e.zoom = 1 / p.w; e.dx = p.x - 0.5; e.dy = 0.5 - p.y * a; r.crop = e }
                DispatchQueue.main.async { done(r) } }
        }
    }
}
