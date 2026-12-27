import Foundation
import simd

struct Pose: Equatable { var down: Double, roll: Double, shake: Double, R = matrix_identity_double3x3 // R: 폰이 놓인 방향
    /// 이 자세에서 to 자세로 가는 동안 화면이 돈 각(라디안, 시계 방향 +)
    func twist(_ to: Pose) -> Float { let r = R.transpose * to.R; return Float(atan2(r[0][1] - r[1][0], r[0][0] + r[1][1])) }
    /// 두 자세 사이의 각(라디안)
    func apart(_ to: Pose) -> Double { let r = R.transpose * to.R; return acos(clamp((r[0][0] + r[1][1] + r[2][2] - 1) / 2, -1, 1)) }
} // down 0 똑바로, 90 바로 위에서 내려다봄. roll 양수 = 오른쪽으로 기움

/// 사진가가 찍기 전에 보는 것(빛, 거리, 각도)을 재고, 물건을 어디에 두면 좋은지 정한다
enum Coach {
    struct Light { var mean = 0.0, burnt = 0.0, me = 0.0, me90 = 0.0, ring = 0.0, hot = 0.0, face: Double?, cheeks = 1.0, over = 1.0, low = 1.0, glare = 0.0, yellow = 0.0 }

    static func measure(_ im: Pixels, _ main: Thing?) -> Light {
        let w = im.w, h = im.h, n = w * h, L = im.luma(); var m = Light(), sum = 0.0, burnt = 0
        for i in 0..<n { sum += Double(L[i]); if im.d[i * 4] > 251, im.d[i * 4 + 1] > 251, im.d[i * 4 + 2] > 248 { burnt += 1 } }
        m.mean = sum / Double(n); m.burnt = Double(burnt) / Double(n); guard let main else { m.me = m.mean; m.ring = m.mean; return m }
        let W = Double(w), b = main.box, cx = b.cx * W, cy = b.cy * W, bw = max(1, b.w * W / 2), bh = max(1, b.h * W / 2); var me: [Float] = [], ring = 0.0, rn = 0.0, hot = 0
        for y in 0..<h { for x in 0..<w { let u = abs(Double(x) - cx) / bw, v = abs(Double(y) - cy) / bh, l = L[y * w + x]
            if u < 0.8, v < 0.8 { me.append(l); if l > 250 { hot += 1 } } else if u > 1.08 || v > 1.08, u < 1.9, v < 1.6 { ring += Double(l); rn += 1 } } }
        let s = me.sorted(); m.me = me.isEmpty ? m.mean : Double(me.reduce(0, +)) / Double(me.count); m.me90 = Double(percentile(s, 0.9)); m.ring = rn > 20 ? ring / rn : m.mean; m.hot = me.isEmpty ? 0 : Double(hot) / Double(me.count)
        if let f = main.face { faceLight(L, w, h, f, &m) }; return m
    }
    private static func faceLight(_ L: [Float], _ w: Int, _ h: Int, _ f: Face, _ m: inout Light) { // 얼굴 위 빛: 밝기, 좌우 차이, 위에서만 오는 빛
        let W = Double(w), P = f.at.map { ($0.x * W, $0.y * W) }, d = hypot(P[1].0 - P[0].0, P[1].1 - P[0].1); if d < 5 { return }
        let u = ((P[1].0 - P[0].0) / d, (P[1].1 - P[0].1) / d), v = (-u.1, u.0), mid = ((P[0].0 + P[1].0) / 2, (P[0].1 + P[1].1) / 2), r = max(1, Int((d * 0.13).rounded()))
        func spot(_ o: (Double, Double), _ a: Double, _ b: Double) -> Double { let X = Int((o.0 + u.0 * a * d + v.0 * b * d).rounded()), Y = Int((o.1 + u.1 * a * d + v.1 * b * d).rounded()); var s = 0.0, n = 0.0
            for y in Y - r...Y + r { for x in X - r...X + r where x >= 0 && y >= 0 && x < w && y < h { s += Double(L[y * w + x]); n += 1 } }; return n > 0 ? s / n : 0 }
        func mix(_ a: (Double, Double), _ b: (Double, Double), _ k: Double) -> (Double, Double) { (a.0 + (b.0 - a.0) * k, a.1 + (b.1 - a.1) * k) }
        let cl = spot(mix(P[0], P[3], 0.55), -0.14, 0), cr = spot(mix(P[1], P[4], 0.55), 0.14, 0), brow = spot(mid, 0, -0.6), under = (spot(P[0], 0, 0.26) + spot(P[1], 0, 0.26)) / 2, chin = spot(mix(P[3], P[4], 0.5), 0, 0.42)
        let turned = abs((P[2].0 - mid.0) * u.0 + (P[2].1 - mid.1) * u.1) / d > 0.32; m.face = (cl + cr + brow) / 3; m.cheeks = turned ? 1.2 : max(cl, cr) / max(12, min(cl, cr)); m.over = max(brow, 1) / max(12, under); m.low = brow / max(12, chin)
    }
    /// 빛에 큰 문제가 있을 때만 짧은 말
    static func light(_ m: Light, _ main: Thing?) -> String? {
        let me = m.face ?? m.me
        if m.mean < 38, me < 62 { return "어두워요. 밝은 쪽으로" }
        if m.face != nil {
            if m.ring - me > 38, me < 112 { return "빛을 등졌어요. 옆으로 도세요" }
            if m.over > 1.5, m.low > 1.18 { return "머리 위 빛이에요. 두 걸음 옆으로" }
            if m.cheeks > 2.1 { return "얼굴을 빛 쪽으로 조금" }; return nil
        }
        if main != nil, m.ring > 105, m.me90 < 118, m.ring > m.me * 2.1 { return "뒤가 더 밝아요. 옆으로 도세요" }
        let white = Brain.tabletop.contains(main?.kind ?? "") ? 2.0 : 1; if m.hot > 0.14 * white || m.burnt > 0.22 * white { return "밝은 곳이 날아가요. 살짝 돌리세요" }; return nil
    }

    /// 종류별로 잘 나오는 각도 (기준, 허용폭)
    static let angles: [String: [(Double, Double)]] = ["person": [(2, 10)], "full": [(0, 8)], "many": [(2, 10)], "selfie": [(8, 12)], "pet": [(3, 15)], "dish": [(45, 11), (89, 6)], "cake": [(15, 16)], "cup": [(38, 15), (89, 6)], "glass": [(8, 14)], "fruit": [(45, 13), (89, 6)], "plant": [(8, 18)], "item": [(28, 16), (3, 9), (89, 6)], "car": [(0, 11)], "view": [(0, 16)]]
    static func rule(_ main: Thing?, front: Bool) -> String { if front { return "selfie" }; guard let m = main else { return "view" }; if m.many { return "many" }; if m.kind == "person" { return m.box.h / max(0.01, m.box.w) > 2.1 ? "full" : "person" }
        if ["etc", "desk", "tool"].contains(m.kind) { return "item" }; return angles[m.kind] != nil ? m.kind : "thing" }
    static func angle(_ pose: Pose?, _ rule: String) -> String? {
        guard let pose, let l = angles[rule], let a = l.min(by: { max(0, abs(pose.down - $0.0) - $0.1) < max(0, abs(pose.down - $1.0) - $1.1) }) else { return nil }
        let off = pose.down - a.0; if abs(off) <= a.1 + 3 { return nil }; if a.0 > 70 { return "폰을 바닥과 나란히" }
        if off > 0 { return rule == "pet" ? "동물 눈높이까지 낮추세요" : a.0 < 20 ? "더 낮은 곳에서 똑바로" : "폰을 조금 더 세우세요" }; return a.0 < 20 ? "폰을 높이 들고 똑바로" : "조금 더 위에서 내려다보세요"
    }
    /// 얼굴 크기로 어림한 거리(m)
    static func distance(_ f: Face, zoom: Double, ar: Double) -> Double { 0.15 * (ar < 1 ? 1.083 : 0.722) * zoom / max(0.01, f.box.w) }

    /* ---------- 배치: 물건을 어디에 두면 좋은지 ---------- */
    struct Place { var name: String, now: Box, to: Box, move: Double, way: String } // 최종 틀 안의 좌표(0~1)
    static let movable: Set<String> = ["cake", "dish", "fruit", "cup", "glass", "plant", "tool", "desk", "etc"]
    static func places(_ s: [Thing], _ r: Box, ar: Double) -> (Kind, [Place]) {
        let now = s.map { Brain.inCrop($0.box, r) }, c = now.map { ($0.cx, $0.cy) }; var to = c, kind: Kind = .thirds
        let free = s.allSatisfy { movable.contains($0.kind) }, names = called(s)
        if s.count >= 3, free { // 삼각형: 가장 높은(먼) 것이 위 꼭짓점
            kind = .triangle; let o = [0, 1, 2].sorted { c[$0].1 < c[$1].1 }, base = [o[1], o[2]].sorted { c[$0].0 < c[$1].0 }; to[o[0]] = (clamp(c[o[0]].0, 0.42, 0.6), 0.32); to[base[0]] = (0.31, 0.62); to[base[1]] = (0.69, 0.66)
        } else if s.count == 2, free { // 둘: 위에 있는 것은 위로, 앞의 것은 아래로 어긋나게
            let u = c[0].1 <= c[1].1 ? 0 : 1, l = 1 - u, left = c[u].0 <= c[l].0; to[u] = (left ? 0.36 : 0.64, 0.38); to[l] = (left ? 0.62 : 0.38, 0.62); kind = .triangle
        }
        let out: [Place] = s.indices.map { i in let b = now[i]; var dx = to[i].0 - c[i].0, dy = to[i].1 - c[i].1, d = hypot(dx, dy); if d > 0.2 { dx *= 0.2 / d; dy *= 0.2 / d; d = 0.2 } // 한 번에 많이 옮기라고 하지 않는다
            if d < 0.07 || !free || s.count < 2 { return Place(name: names[i], now: b, to: b, move: 0, way: "") }
            let way = [abs(dx) > 0.05 ? (dx > 0 ? "오른쪽" : "왼쪽") : nil, abs(dy) > 0.05 ? (dy > 0 ? "앞" : "뒤") : nil].compactMap { $0 }.joined(separator: " "); return Place(name: names[i], now: b, to: Box(b.x1 + dx, b.y1 + dy, b.x2 + dx, b.y2 + dy), move: d, way: way) }
        return (kind, out)
    }
    /// 같은 이름이 여럿이면 어느 것인지 붙여 부른다
    static func called(_ s: [Thing]) -> [String] {
        s.indices.map { i in let same = s.indices.filter { s[$0].name == s[i].name }; if same.count < 2 { return s[i].name }
            let x = same.map { s[$0].box.cx }, y = same.map { s[$0].box.cy }, wide = (x.max()! - x.min()!) >= (y.max()! - y.min()!), me = wide ? s[i].box.cx : s[i].box.cy, all = wide ? x : y
            return (me == all.min()! ? (wide ? "왼쪽 " : "뒤쪽 ") : me == all.max()! ? (wide ? "오른쪽 " : "앞쪽 ") : "가운데 ") + s[i].name }
    }
    private static func group(_ s: [Thing]) -> String? { // 컵과 오렌지 2개
        var names: [String] = []; for t in s where !names.contains(t.name) { names.append(t.name) }; if names.isEmpty { return nil }
        let l = names.map { n -> String in let c = s.filter { $0.name == n }.count; return c > 1 ? "\(n) \(c)개" : n }
        return l.dropLast().map { josa($0, "과", "와") }.joined(separator: " ") + (l.count > 1 ? " " : "") + l.last!
    }
    /// 이 장면에 맞춘 한마디
    static func words(_ s: [Thing], _ p: Plan, _ kind: Kind, _ places: [Place], zoomed: Double) -> String {
        let mv = places.filter { !$0.way.isEmpty }.sorted { $0.move > $1.move }
        if let m = mv.first { let rest = mv.dropFirst().first.map { ", \(josa($0.name, "은", "는")) \(toward($0.way))" } ?? ""; return "\(josa(m.name, "을", "를")) \(toward(m.way))\(rest) 조금 옮기면 \(kind.name)가 돼요." }
        if let m = s.first, m.kind == "person" { // 사람은 눈높이와 발끝이 먼저다
            if m.many { return "얼굴들이 비슷한 높이에 오게 서면 깔끔해요." }
            if m.box.h / max(0.01, m.box.w) > 2.1 { return "발끝을 화면 아래쪽에 가깝게 두면 다리가 길어 보여요." }
            return kind == .thirds ? "바라보는 쪽을 넓게 비워 두면 시선이 자연스러워요." : "눈을 위에서 3분의 1 선에 맞추면 얼굴로 시선이 가요."
        }
        let who = group(s), a = who.map { zoomed > 1.08 ? "\($0)만 남게 조금 좁혔어요. " : "" } ?? ""
        switch kind {
        case .triangle: return a + (s.count > 1 ? (a.isEmpty ? josa(who!, "이", "가") + " " : "") + "삼각형으로 잘 놓였어요." : "아래가 넓은 삼각 구도예요. 발밑을 조금 남기세요.")
        case .down, .up: return a + "비스듬한 선을 따라 눈이 움직여요. 이대로가 좋아요."
        case .symmetry: return "좌우가 닮은 장면이에요. 가운데 선에 맞추면 힘이 생겨요."
        case .center: return a.isEmpty ? (who.map { "\(josa($0, "을", "를")) 한가운데 두고 둘레를 비웠어요." } ?? "가운데에 힘을 준 구도예요.") : a + "한가운데 두면 돼요."
        case .thirds: return a.isEmpty ? (who.map { "\(josa($0, "을", "를")) 옆으로 비켜 두고 남은 쪽을 비웠어요." } ?? "하늘이나 바닥을 3분의 1만 담으면 편안해 보여요.") : a + "옆으로 비켜 두고 남은 쪽을 비우세요."
        }
    }
}
