import CoreVideo

/// 초점: 주인공 자리를 크게 잘라 선이 또렷한지 잰다. 폰이 "맞았다"고 해도 너무 가까우면 흐리다
enum Sharp {
    enum Grade: Int { case none = 0, blur, soft, sharp }
    /// 밝기 판에서 (cx, cy) 둘레 N×N. 0.33 완전히 흐림 ~ 1 칼같음
    static func measure(_ p: UnsafePointer<UInt8>, _ stride: Int, _ W: Int, _ H: Int, _ cx: Int, _ cy: Int, _ N: Int, face: Bool) -> (Grade, Float) {
        let n = min(N, W, H), x0 = clamp(cx - n / 2, 0, W - n), y0 = clamp(cy - n / 2, 0, H - n); var worst: Float?
        for s in [1, stride] { var far: [(Float, Float)] = []; far.reserveCapacity(4000)
            for y in 4..<n - 4 { for x in 4..<n - 4 { let q = p + (y0 + y) * stride + x0 + x, a = abs(Int(q[3 * s]) - Int(q[-3 * s])); if a > 18 { far.append((Float(a), Float(abs(Int(q[s]) - Int(q[-s]))))) } } }
            if far.count < 80 { continue }; let cut = max(22, percentile(far.map { $0.0 }.sorted(), 0.8) * 0.8), r = far.filter { $0.0 >= cut }.map { min(1.2, $0.1 / $0.0) }; if r.count < 30 { continue }
            let v = percentile(r.sorted(), 0.78); worst = min(worst ?? 9, v) }
        guard let r = worst else { return (.none, 0) }; return (r >= (face ? 0.44 : 0.46) ? .sharp : r >= (face ? 0.375 : 0.385) ? .soft : .blur, r)
    }
}
