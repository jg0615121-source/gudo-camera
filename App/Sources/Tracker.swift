import Foundation

/// 화면이 움직여도 처음 본 장면의 위치를 따라가는 추적기.
/// 피라미드 Lucas-Kanade로 특징점을 맞추고, 전체 움직임을 이동·확대·회전 하나로 묶는다.
final class Tracker {
    struct Move { var a: Float = 1, b: Float = 0, x: Float = 0, y: Float = 0 // x' = a·x − b·y + x, y' = b·x + a·y + y
        static let none = Move()
        var scale: Float { hypotf(a, b) }
        func after(_ A: Move) -> Move { Move(a: a * A.a - b * A.b, b: b * A.a + a * A.b, x: a * A.x - b * A.y + x, y: b * A.x + a * A.y + y) }
    }
    private struct Level { var t: [Float], gx: [Float], gy: [Float], tt: Float, i11: Float, i12: Float, i22: Float }
    private struct Point { var x: Float, y: Float, lv: [Level?] }
    private struct Key { var pyr: [[Float]], pts: [Point] }
    private struct Fit { var T: Move, good: Int, seen: Int }

    let w: Int, h: Int
    private let levels = 3, R = 4, area = 81
    private var first: Key?, key: Key?, K = Move(), T = Move(), prev: [Float] = [], miss = 0, at0: Float = 1
    init(_ w: Int, _ h: Int) { self.w = w; self.h = h }

    var move: Move { T.after(K) }
    var lost: Bool { miss > 12 }
    private(set) var solid = false
    var spin: Float? // 처음 장면보다 화면이 돈 각(라디안). 폰 센서가 알려 주면 그대로 믿는다
    typealias Patch = (x1: Float, y1: Float, x2: Float, y2: Float)
    private var skip: [Patch] = []
    /// 사람이 옮기는 물건 위의 점은 빼고 배경만 보고 따라간다. 처음 장면 좌표(px)
    func ignore(_ l: [Patch]) {
        skip = l; if var f = first { f.pts = kept(f.pts, Move()); if f.pts.count >= 14 { first = f } }; if var k = key { k.pts = kept(k.pts, K); plain = k.pts.count < 14; if !plain { key = k } }
    }
    private(set) var plain = false // 물건을 빼면 배경에 따라갈 무늬가 없다
    var hold = false // 폰이 가만히 있으니 화면도 그대로라고 본다
    private func kept(_ p: [Point], _ M: Move) -> [Point] {
        if skip.isEmpty { return p }; let d = M.a * M.a + M.b * M.b
        return p.filter { q in let x = q.x - M.x, y = q.y - M.y, X = (M.a * x + M.b * y) / d, Y = (M.a * y - M.b * x) / d; return !skip.contains { X > $0.x1 && X < $0.x2 && Y > $0.y1 && Y < $0.y2 } }
    }

    @discardableResult func start(_ g: [Float]) -> Bool {
        let p = pyramid(g); let k = makeKey(p); first = k; key = k; K = Move(); T = Move(); prev = p[levels - 1]; miss = 0; at0 = 1; skip = []; plain = false; hold = false; solid = k.pts.count >= 12; return solid
    }
    /// scale: 렌즈 배율로 짐작한 처음 장면 대비 크기
    @discardableResult func step(_ g: [Float], scale: Float) -> Bool {
        guard let key, let first else { return false }
        if hold { let k = scale / at0; if abs(k - 1) > 0.002 { at0 = scale; T = Move(a: k, b: 0, x: (1 - k) * Float(w - 1) / 2, y: (1 - k) * Float(h - 1) / 2).after(T) }; prev = pyramid(g)[levels - 1]; miss = 0; return true }
        let cur = pyramid(g), top = cur[levels - 1], (dx, dy) = nudge(prev, top); prev = top
        var r = align(key, cur, Move(a: T.a, b: T.b, x: T.x + dx, y: T.y + dy))
        if r == nil, dx != 0 || dy != 0 { r = align(key, cur, T) }
        if r == nil { // 배율이 확 바뀐 화면: 가운데를 기준으로 그만큼 커졌다고 보고 다시 찾는다
            let k = scale / K.scale / T.scale
            if k > 1.04 || k < 0.96 { r = align(key, cur, Move(a: k, b: 0, x: (1 - k) * Float(w) / 2, y: (1 - k) * Float(h) / 2).after(T)) }
        }
        var base = key
        if r == nil, miss > 3 { // 놓쳤으면 처음 장면으로 돌아왔는지 본다
            let (ex, ey) = nudge(first.pyr[levels - 1], top); r = align(first, cur, Move(a: 1, b: 0, x: ex, y: ey), whole: true)
            if r != nil { base = first; self.key = first; K = Move() }
        }
        guard let r else { // 못 찾는 동안에도 배율이 바뀐 만큼은 가운데를 기준으로 따라간다
            miss += 1; let k = scale / at0; if abs(k - 1) > 0.002 { at0 = scale; T = Move(a: k, b: 0, x: (1 - k) * Float(w - 1) / 2, y: (1 - k) * Float(h - 1) / 2).after(T) }; return false
        }
        miss = 0; at0 = scale; T = r.T
        let W = Float(w), H = Float(h), s = T.scale
        let cx = T.a * W / 2 - T.b * H / 2 + T.x - W / 2, cy = T.b * W / 2 + T.a * H / 2 + T.y - H / 2
        if Float(r.good) < Float(base.pts.count) * 0.45 || s > 1.4 || s < 0.71 || hypotf(cx, cy) > W * 0.35 {
            var next = makeKey(cur); let clean = kept(next.pts, T.after(K)); if clean.count >= 10 { next.pts = clean }; if next.pts.count >= 10 { K = T.after(K); self.key = next; T = Move() }
        }
        return true
    }

    private func size(_ l: Int) -> (Int, Int) { (w >> l, h >> l) }
    private func pyramid(_ g: [Float]) -> [[Float]] {
        var t = [Float](repeating: 0, count: w * h), o = t
        g.withUnsafeBufferPointer { g in t.withUnsafeMutableBufferPointer { t in for y in 0..<h { for x in 0..<w { let i = y * w + x; t[i] = (g[x > 0 ? i - 1 : i] + 2 * g[i] + g[x < w - 1 ? i + 1 : i]) / 4 } } } }
        t.withUnsafeBufferPointer { t in o.withUnsafeMutableBufferPointer { o in for y in 0..<h { for x in 0..<w { let i = y * w + x; o[i] = (t[y > 0 ? i - w : i] + 2 * t[i] + t[y < h - 1 ? i + w : i]) / 4 } } } }
        var p = [o]
        for l in 1..<levels { let (gw, gh) = size(l - 1); let W = gw >> 1, H = gh >> 1; var q = [Float](repeating: 0, count: W * H); let s = p[l - 1]
            s.withUnsafeBufferPointer { s in for y in 0..<H { for x in 0..<W { let i = 2 * y * gw + 2 * x; q[y * W + x] = (s[i] + s[i + 1] + s[i + gw] + s[i + gw + 1]) / 4 } } }; p.append(q) }
        return p
    }
    @inline(__always) private func at(_ g: UnsafeBufferPointer<Float>, _ gw: Int, _ gh: Int, _ x0: Float, _ y0: Float) -> Float {
        let x = min(max(x0, 0), Float(gw) - 1.001), y = min(max(y0, 0), Float(gh) - 1.001), ix = Int(x), iy = Int(y), fx = x - Float(ix), fy = y - Float(iy), i = iy * gw + ix
        return (g[i] * (1 - fx) + g[i + 1] * fx) * (1 - fy) + (g[i + gw] * (1 - fx) + g[i + gw + 1] * fx) * fy
    }
    private func corners(_ g: [Float]) -> [(Float, Float)] { // 칸마다 가장 또렷한 모서리 하나씩
        var gx = [Float](repeating: 0, count: w * h), gy = gx
        g.withUnsafeBufferPointer { g in for y in 1..<h - 1 { for x in 1..<w - 1 { let i = y * w + x; gx[i] = (g[i + 1] - g[i - 1]) / 2; gy[i] = (g[i + w] - g[i - w]) / 2 } } }
        let M = 6, cols = Int((Double(w) / 17).rounded()), rows = Int((Double(h) / 17).rounded()); var found: [(Int, Int, Float)] = []
        gx.withUnsafeBufferPointer { gx in gy.withUnsafeBufferPointer { gy in
            for r in 0..<rows { for c in 0..<cols {
                let x1 = max(M, c * w / cols), x2 = min(w - M, (c + 1) * w / cols), y1 = max(M, r * h / rows), y2 = min(h - M, (r + 1) * h / rows); var best: Float = 0, bx = 0, by = 0
                for y in stride(from: y1, to: y2, by: 2) { for x in stride(from: x1, to: x2, by: 2) {
                    var a: Float = 0, b: Float = 0, d: Float = 0
                    for v in -3...3 { for u in -3...3 { let i = (y + v) * w + x + u; a += gx[i] * gx[i]; b += gx[i] * gy[i]; d += gy[i] * gy[i] } }
                    let e = (a + d) / 2 - hypotf((a - d) / 2, b); if e > best { best = e; bx = x; by = y }
                } }
                if best > 0 { found.append((bx, by, best)) }
            } }
        } }
        let top = found.map { $0.2 }.max() ?? 0; return found.filter { $0.2 > max(60, top * 0.01) }.map { (Float($0.0), Float($0.1)) }
    }
    private func makeKey(_ pyr: [[Float]]) -> Key {
        let A = Float(area)
        let pts: [Point] = corners(pyr[0]).map { x, y in
            var lv: [Level?] = []
            for l in 0..<levels {
                let (gw, gh) = size(l), k = Float(1 << l), X = (x + 0.5) / k - 0.5, Y = (y + 0.5) / k - 0.5
                var t = [Float](repeating: 0, count: area), gx = t, gy = t, j = 0, m: Float = 0, mx: Float = 0, my: Float = 0
                pyr[l].withUnsafeBufferPointer { g in
                    for v in -R...R { for u in -R...R { let px = X + Float(u), py = Y + Float(v)
                        t[j] = at(g, gw, gh, px, py); gx[j] = (at(g, gw, gh, px + 1, py) - at(g, gw, gh, px - 1, py)) / 2; gy[j] = (at(g, gw, gh, px, py + 1) - at(g, gw, gh, px, py - 1)) / 2
                        m += t[j]; mx += gx[j]; my += gy[j]; j += 1 } }
                }
                m /= A; mx /= A; my /= A; var a: Float = 0, b: Float = 0, d: Float = 0, tt: Float = 0
                for j in 0..<area { t[j] -= m; gx[j] -= mx; gy[j] -= my; a += gx[j] * gx[j]; b += gx[j] * gy[j]; d += gy[j] * gy[j]; tt += t[j] * t[j] }
                let det = a * d - b * b; lv.append(det > 1 ? Level(t: t, gx: gx, gy: gy, tt: tt, i11: d / det, i12: -b / det, i22: a / det) : nil)
            }
            return Point(x: x, y: y, lv: lv)
        }
        return Key(pyr: pyr, pts: pts)
    }
    private func mid(_ v: [Float]) -> Float { v.sorted()[v.count >> 1] }
    private func fit(_ P: [(Float, Float)], _ Q: [(Float, Float)], _ T0: Move, _ aim: Float?) -> (Move, Int)? { // 튀는 점을 무시하면서 맞추기
        let n = P.count; if n < 6 { return nil }; var T = T0
        T.x += mid((0..<n).map { Q[$0].0 - (T0.a * P[$0].0 - T0.b * P[$0].1 + T0.x) }); T.y += mid((0..<n).map { Q[$0].1 - (T0.b * P[$0].0 + T0.a * P[$0].1 + T0.y) }); var good = 0
        for _ in 0..<8 {
            let err: [Float] = (0..<n).map { i in hypotf(T.a * P[i].0 - T.b * P[i].1 + T.x - Q[i].0, T.b * P[i].0 + T.a * P[i].1 + T.y - Q[i].1) }
            let cut = max(1.2, 4.7 * 1.48 * mid(err)); var W: Float = 0, x: Float = 0, y: Float = 0, X: Float = 0, Y: Float = 0
            let wt: [Float] = err.map { e in if e >= cut { return 0 }; let q = 1 - (e / cut) * (e / cut); return q * q }; good = err.filter { $0 < 1.5 }.count
            for i in 0..<n { W += wt[i]; x += wt[i] * P[i].0; y += wt[i] * P[i].1; X += wt[i] * Q[i].0; Y += wt[i] * Q[i].1 }
            if W < 3 { return nil }; x /= W; y /= W; X /= W; Y /= W; var s: Float = 0, A: Float = 0, B: Float = 0
            for i in 0..<n { let u = P[i].0 - x, v = P[i].1 - y, U = Q[i].0 - X, V = Q[i].1 - Y; s += wt[i] * (u * u + v * v); A += wt[i] * (u * U + v * V); B += wt[i] * (u * V - v * U) }
            if s < 50 { return nil }; A /= s; B /= s; if let aim { let r = hypotf(A, B); A = r * cosf(aim); B = r * sinf(aim) }; T = Move(a: A, b: B, x: X - (A * x - B * y), y: Y - (B * x + A * y))
        }
        return (T, good)
    }
    private func align(_ key: Key, _ cur: [[Float]], _ T0: Move, whole: Bool = false) -> Fit? {
        let aim = spin.map { $0 - (whole ? 0 : atan2f(K.b, K.a)) } // whole: 처음 장면에 바로 맞출 때
        var T = T0, res: Fit?; var buf = [Float](repeating: 0, count: area); let A = Float(area)
        for l in stride(from: levels - 1, through: 0, by: -1) {
            let k = Float(1 << l), (gw, gh) = size(l), a = T.a, b = T.b; var P: [(Float, Float)] = [], Q = P
            cur[l].withUnsafeBufferPointer { J in
                for p in key.pts {
                    let X = a * p.x - b * p.y + T.x, Y = b * p.x + a * p.y + T.y
                    guard let L = p.lv[l], X >= 2, Y >= 2, X <= Float(w - 3), Y <= Float(h - 3) else { continue }
                    var x = (X + 0.5) / k - 0.5, y = (Y + 0.5) / k - 0.5, m: Float = 0; let x0 = x, y0 = y
                    for _ in 0..<6 {
                        var j = 0; m = 0
                        for v in -R...R { for u in -R...R { let fu = Float(u), fv = Float(v); let q = at(J, gw, gh, x + a * fu - b * fv, y + b * fu + a * fv); buf[j] = q; m += q; j += 1 } }
                        m /= A; var ex: Float = 0, ey: Float = 0; for j in 0..<area { let d = buf[j] - m - L.t[j]; ex += d * L.gx[j]; ey += d * L.gy[j] }
                        let dx = L.i11 * ex + L.i12 * ey, dy = L.i12 * ex + L.i22 * ey; x -= a * dx - b * dy; y -= b * dx + a * dy; if dx * dx + dy * dy < 4e-4 { break }
                    }
                    if hypotf(x - x0, y - y0) > Float(2 * R) { continue }
                    var c: Float = 0, s: Float = 0; for j in 0..<area { let d = buf[j] - m; c += d * L.t[j]; s += d * d }
                    if c < 0.7 * sqrtf(s * L.tt) { continue }
                    P.append((p.x, p.y)); Q.append(((x + 0.5) * k - 0.5, (y + 0.5) * k - 0.5))
                }
            }
            guard let (F, good) = fit(P, Q, T, aim) else { return nil }
            let s = F.scale; if s < 0.4 || s > 2.5 { return nil }; T = F; res = Fit(T: F, good: good, seen: P.count)
        }
        guard let r = res, r.good >= 8, Double(r.good) >= Double(r.seen) * 0.4 else { return nil }; return r
    }
    private func nudge(_ a: [Float], _ b: [Float]) -> (Float, Float) { // 가장 작은 화면에서 크게 움직인 만큼만 먼저 찾는다
        let (gw, gh) = size(levels - 1); var best = Float.infinity, X = 0, Y = 0
        a.withUnsafeBufferPointer { a in b.withUnsafeBufferPointer { b in
            for dy in -9...9 { for dx in -8...8 { var s: Float = 0, n: Float = 0
                for y in stride(from: max(0, -dy), to: min(gh, gh - dy), by: 2) { for x in stride(from: max(0, -dx), to: min(gw, gw - dx), by: 2) { s += abs(a[y * gw + x] - b[(y + dy) * gw + x + dx]); n += 1 } }
                s = s / n + 0.03 * hypotf(Float(dx), Float(dy)); if s < best { best = s; X = dx; Y = dy } } }
        } }
        return (Float(X << (levels - 1)), Float(Y << (levels - 1)))
    }
}
