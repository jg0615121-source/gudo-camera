import Foundation
import CoreML

struct Plan { // 추천 틀. x, y: 가운데, w: 폭
    var x: Double, y: Double, w: Double, box: Box, kind: Kind, gap: Double, rate: Double, kept: Bool, partial: Bool, back: Bool, fitNow: Double, mirror: Double
}
enum Kind: String { case triangle, down, up, symmetry, center, thirds
    var name: String { switch self { case .triangle: return "삼각 구도"; case .down, .up: return "대각선 구도"; case .symmetry: return "대칭 구도"; case .center: return "중앙 구도"; case .thirds: return "삼분할 구도" } }
}
struct Look { var subjects: [Thing], rest: [Thing], faces: [Face], ar: Double, plan: Plan? }

/// 폰 안에서 도는 AI. 사진과 화면은 폰 밖으로 나가지 않는다.
///  detect  물체 인식 (YOLOX-S, 80가지) · face 얼굴 (YuNet) · salient 이름 모르는 주인공 (U²-Netp) · view + rank 틀마다 구도 점수 (GAIC)
final class Brain {
    static let shared = Brain()
    private let line = DispatchQueue(label: "brain", qos: .userInitiated)
    private var detect: MLModel?, face: MLModel?, eye: MLModel?, rank: MLModel?, view: [String: MLModel] = [:]
    private(set) var ready = false, failed: String?
    private let DET = 640; private var count = 0, spent = 0.0

    private func open(_ n: String) throws -> MLModel {
        let c = MLModelConfiguration()
        #if targetEnvironment(simulator)
        c.computeUnits = .cpuOnly
        #else
        c.computeUnits = .cpuAndNeuralEngine // 화면 그리기와 다투지 않게 뉴럴 엔진에서
        #endif
        guard let u = Bundle.main.url(forResource: n, withExtension: "mlmodelc", subdirectory: "ML") else { throw NSError(domain: "모델 없음 \(n)", code: 1) }; return try MLModel(contentsOf: u, configuration: c)
    }
    func load(_ done: @escaping () -> Void = {}) {
        line.async { [self] in
            guard !ready, failed == nil else { return done() }
            let t0 = Date(); do { detect = try open("detect"); face = try open("face"); eye = try open("salient"); rank = try open("rank"); view["352x256"] = try open("view_352x256"); ready = true; Log.add(String(format: "AI 준비 %.1f초", Date().timeIntervalSince(t0))) } catch { failed = "\(error)"; Log.add("AI 준비 실패 \(error)") }
            done()
        }
    }
    /// det: 640×640에 왼쪽 위로 맞춰 넣은 그림, small: 구도용 작은 그림(없으면 무엇이 있는지만)
    func look(det: Pixels, small: Pixels?, ar: Double, live: Bool, mode: String = "auto", pick: Spot? = nil, was: Thing? = nil, done: @escaping (Look?) -> Void) {
        line.async { [self] in
            guard ready else { return done(nil) }
            do {
                let t0 = Date(); let (things, faces) = try findThings(det, ar); var (subjects, rest) = choose(things, ar, mode, pick, was)
                (subjects, rest) = try findMain(det, ar, mode, pick, was, small != nil, things, subjects, rest)
                var p: Plan?; if let small { p = try plan(small, ar, live, &subjects, rest) }
                count += 1; spent += Date().timeIntervalSince(t0); if count % 40 == 1 { Log.add(String(format: "AI 한 번 %.0fms", spent / Double(count) * 1000)) }
                done(Look(subjects: subjects, rest: rest, faces: faces, ar: ar, plan: p))
            } catch { Log.add("AI 오류 \(error)"); done(nil) }
        }
    }

    private func run(_ m: MLModel?, _ input: [Float], _ shape: [Int]) throws -> [String: ([Float], [Int])] {
        guard let m else { throw NSError(domain: "모델 없음", code: 2) }
        let a = try MLMultiArray(shape: shape.map { NSNumber(value: $0) }, dataType: .float32); a.withUnsafeMutableBytes { p, _ in input.withUnsafeBytes { p.copyMemory(from: $0) } }
        let r = try m.prediction(from: MLDictionaryFeatureProvider(dictionary: ["x": MLFeatureValue(multiArray: a)])); var o: [String: ([Float], [Int])] = [:]
        for n in r.featureNames { if let v = r.featureValue(for: n)?.multiArrayValue { o[n] = (MLShapedArray<Float>(converting: v).scalars, v.shape.map(\.intValue)) } }; return o
    }

    /* ---------- 물체와 얼굴 ---------- */
    private static let names: [(String, String)] = """
    사람 person|자전거 car|자동차 car|오토바이 car|비행기 car|버스 car|기차 car|트럭 car|배 car|신호등 etc|소화전 etc|표지판 etc|주차기 etc|벤치 room|새 pet|고양이 pet|강아지 pet|말 pet|양 pet|소 pet|코끼리 pet|곰 pet|얼룩말 pet|기린 pet|가방 etc|우산 etc|가방 etc|넥타이 etc|캐리어 etc|원반 etc|스키 etc|보드 etc|공 etc|연 etc|방망이 etc|글러브 etc|보드 etc|보드 etc|라켓 etc|병 glass|잔 glass|컵 cup|포크 tool|나이프 tool|숟가락 tool|그릇 dish|바나나 fruit|사과 fruit|샌드위치 cake|오렌지 fruit|브로콜리 fruit|당근 fruit|핫도그 cake|피자 dish|도넛 cake|케이크 cake|의자 room|소파 room|화분 plant|침대 room|테이블 table|변기 room|화면 desk|노트북 desk|마우스 tool|리모컨 tool|키보드 desk|휴대폰 tool|전자레인지 room|오븐 room|토스터 room|세면대 room|냉장고 room|책 desk|시계 etc|꽃병 plant|가위 tool|인형 etc|드라이어 tool|칫솔 tool
    """.split(separator: "|").map { let p = $0.split(separator: " "); return (String(p[0]).trimmingCharacters(in: .whitespaces), String(p[1]).trimmingCharacters(in: .whitespacesAndNewlines)) }
    private static let weight: [String: Double] = ["thing": 1, "person": 1.3, "pet": 1.3, "cake": 1.2, "dish": 1.1, "fruit": 0.9, "cup": 1.1, "glass": 1, "plant": 1, "car": 1, "etc": 0.8, "desk": 0.6, "tool": 0.4, "room": 0.22, "table": 0.06]
    private static let vague = ["도넛": "빵", "샌드위치": "빵", "케이크": "디저트", "핫도그": "음식", "피자": "음식", "바나나": "과일", "사과": "과일", "오렌지": "과일", "브로콜리": "채소", "당근": "채소"]
    static let tabletop: Set<String> = ["cake", "dish", "fruit", "cup", "glass", "plant", "desk", "tool"]
    private static let modes: [String: [String]] = ["person": ["person"], "food": ["cake", "dish", "fruit", "cup", "glass"], "pet": ["pet"], "item": ["etc", "desk", "tool", "cup", "glass", "plant", "cake", "dish", "fruit", "car"], "view": [], "room": []]

    private func findThings(_ im: Pixels, _ ar: Double) throws -> ([Thing], [Face]) {
        let n = DET * DET; var x = [Float](repeating: 0, count: 3 * n)
        im.d.withUnsafeBufferPointer { p in x.withUnsafeMutableBufferPointer { x in for i in 0..<n { let j = i * 4; x[i] = Float(p[j + 2]); x[n + i] = Float(p[j + 1]); x[2 * n + i] = Float(p[j]) } } }
        let unit = ar >= 1 ? Double(DET) : Double(DET) * ar, all = 1 / ar; func fit(_ a: Double, _ b: Double, _ c: Double, _ d: Double) -> Box { Box(clamp(a / unit, 0, 1), clamp(b / unit, 0, all), clamp(c / unit, 0, 1), clamp(d / unit, 0, all)) }
        let o = try run(detect, x, [1, 3, DET, DET]).values.first!.0; var found: [Thing] = [], k = 0
        for s in [8, 16, 32] { let g = DET / s; for gy in 0..<g { for gx in 0..<g { defer { k += 85 }
            if o[k + 4] < 0.25 { continue }; var c = 0; var p: Float = 0; for i in 0..<80 where o[k + 5 + i] > p { p = o[k + 5 + i]; c = i }; p *= o[k + 4]; if p < 0.33 { continue }
            let S = Double(s), cx = (Double(o[k]) + Double(gx)) * S, cy = (Double(o[k + 1]) + Double(gy)) * S, w = exp(Double(o[k + 2])) * S / 2, h = exp(Double(o[k + 3])) * S / 2, b = fit(cx - w, cy - h, cx + w, cy + h)
            if b.w > 0.02, b.h > 0.02 { found.append(Thing(name: Brain.names[c].0, kind: Brain.names[c].1, p: Double(p), box: b)) }
        } } }
        found.sort { $0.p > $1.p }; var things: [Thing] = []; for f in found where !things.contains(where: { $0.box.overlap(f.box) > ($0.name == f.name ? 0.45 : 0.75) }) { things.append(f) }

        let F = try run(face, x, [1, 3, DET, DET]); var all2: [Face] = [], faces: [Face] = []
        for s in [8, 16, 32] { guard let c = F["cls_\(s)"]?.0, let ob = F["obj_\(s)"]?.0, let b = F["bbox_\(s)"]?.0, let q = F["kps_\(s)"]?.0 else { continue }; let g = DET / s, S = Double(s)
            for i in 0..<c.count { let p = Double(sqrtf(clamp(c[i], 0, 1) * clamp(ob[i], 0, 1))); if p < 0.6 { continue }
                let gx = Double(i % g), gy = Double(i / g), cx = (gx + Double(b[4 * i])) * S, cy = (gy + Double(b[4 * i + 1])) * S, w = exp(Double(b[4 * i + 2])) * S / 2, h = exp(Double(b[4 * i + 3])) * S / 2
                all2.append(Face(p: p, box: fit(cx - w, cy - h, cx + w, cy + h), at: (0..<5).map { j in Spot(x: (Double(q[10 * i + 2 * j]) + gx) * S / unit, y: (Double(q[10 * i + 2 * j + 1]) + gy) * S / unit) })) } }
        all2.sort { $0.p > $1.p }; let people = things.filter { $0.name == "사람" }
        for f in all2 { let inside = people.contains { $0.box.common(f.box).area > 0.6 * f.box.area }; if f.p < (inside ? 0.6 : 0.8) || faces.contains(where: { $0.box.overlap(f.box) > 0.3 }) { continue }; faces.append(f)
            if !inside { let b = f.box; things.append(Thing(name: "사람", kind: "person", p: f.p, box: Box(clamp(b.x1 - b.w * 0.6, 0, 1), clamp(b.y1 - b.h * 0.35, 0, all), clamp(b.x2 + b.w * 0.6, 0, 1), clamp(b.y2 + b.h * 1.6, 0, all)))) } }
        for i in things.indices where things[i].kind == "person" { things[i].face = faces.filter { things[i].box.common($0.box).area > 0.6 * $0.box.area }.max { $0.box.area < $1.box.area } }
        return (things, faces)
    }
    private func salient(_ im: Pixels, _ ar: Double) throws -> [(box: Box, size: Double, rate: Double)] { // 눈에 띄는 덩어리들. 큰 것부터
        let N = 256, w = ar >= 1 ? Double(DET) : Double(DET) * ar, h = ar >= 1 ? Double(DET) / ar : Double(DET), M: [Double] = [0.485, 0.456, 0.406], S: [Double] = [0.229, 0.224, 0.225]
        var x = [Float](repeating: 0, count: 3 * N * N), top = 1.0; for i in stride(from: 0, to: im.d.count, by: 16) { top = max(top, Double(im.d[i]), Double(im.d[i + 1]), Double(im.d[i + 2])) }
        im.d.withUnsafeBufferPointer { p in for v in 0..<N { for u in 0..<N {
            let X = min(w - 1.01, (Double(u) + 0.5) * w / Double(N)), Y = min(h - 1.01, (Double(v) + 0.5) * h / Double(N)), a = Int(X), b = Int(Y), f = X - Double(a), g = Y - Double(b), j = (b * DET + a) * 4, r = DET * 4
            for c in 0..<3 { let t = Double(p[j + c]) * (1 - f) + Double(p[j + 4 + c]) * f, q = Double(p[j + r + c]) * (1 - f) + Double(p[j + r + 4 + c]) * f; x[(c * N + v) * N + u] = Float(((t * (1 - g) + q * g) / top - M[c]) / S[c]) }
        } } }
        let m = try run(eye, x, [1, 3, N, N])["mask"]!.0; var seen = [Bool](repeating: false, count: N * N), out: [(box: Box, size: Double, rate: Double)] = [], stack: [Int] = []
        for s in 0..<N * N where !seen[s] && m[s] >= 0.5 {
            var n = 0, sum = 0.0, x1 = N, y1 = N, x2 = 0, y2 = 0; stack = [s]; seen[s] = true
            while let i = stack.popLast() { let u = i % N, v = i / N; n += 1; sum += Double(m[i]); x1 = min(x1, u); x2 = max(x2, u); y1 = min(y1, v); y2 = max(y2, v)
                for k in [u > 0 ? i - 1 : -1, u < N - 1 ? i + 1 : -1, i - N, i + N] where k >= 0 && k < N * N && !seen[k] && m[k] >= 0.5 { seen[k] = true; stack.append(k) } }
            let D = Double(N), size = Double(n) / D / D, off = hypot(Double(x1 + x2) / 2 / D - 0.5, Double(y1 + y2) / 2 / D - 0.5)
            if size > 0.008, size < 0.75, sum / Double(n) > 0.75 { out.append((Box(Double(x1) / D, Double(y1) / D / ar, Double(x2 + 1) / D, Double(y2 + 1) / D / ar), size, sum * (1.2 - 0.7 * off))) }
        }
        return out.sorted { $0.rate > $1.rate }
    }
    private func findMain(_ im: Pixels, _ ar: Double, _ mode: String, _ pick: Spot?, _ was: Thing?, _ full: Bool, _ things: [Thing], _ s0: [Thing], _ r0: [Thing]) throws -> ([Thing], [Thing]) { // 아는 물건이 없으면 눈에 띄는 것을 주인공으로
        let main = s0.first, all = 1 / ar, name = ["food": "음식", "item": "제품"][mode] ?? "주인공", kind = ["food": "dish", "item": "etc"][mode] ?? "thing"
        let lost = pick != nil && main?.name == "주인공", vague = main.map { pick == nil && $0.p < 0.55 && ["fruit", "cake", "dish"].contains($0.kind) } ?? false
        if ["view", "room"].contains(mode) && pick == nil || mode == "person" && pick == nil || main != nil && !lost && !vague && main!.kind != "plant" { return (s0, r0) }
        if main == nil, let was, !full { return ([Thing(name: name, kind: kind, p: 0.9, box: was.box, big: was.box.area / all, rate: 1)], things.filter { $0.box.common(was.box).area < 0.6 * $0.box.area }) }
        let list = try salient(im, ar); guard let hit = lost ? list.first(where: { $0.box.holds(pick!.x, pick!.y) }) : list.first else { return (s0, r0) }
        if vague, var m = main {
            if hit.box.common(m.box).area > 0.5 * m.box.area, hit.box.area > 2.5 * m.box.area { m.name = "음식"; m.kind = "dish"; m.box = hit.box; m.big = hit.box.area / all; m.p = 0.8 }
            return ([m] + s0.dropFirst().filter { $0.box.common(m.box).area < 0.5 * $0.box.area }, r0.filter { $0.box.common(m.box).area < 0.6 * $0.box.area })
        }
        if var m = main, !lost { if let j = list.first(where: { $0.box.common(m.box).area > 0.5 * m.box.area }) { m.box = Box.union([m.box, j.box]); m.big = m.box.area / all }; return ([m] + s0.dropFirst(), r0) } // 꽃병은 꽃까지 한 덩어리로
        if !lost, things.contains(where: { $0.legs && $0.box.common(hit.box).area > 0.5 * hit.box.area }) { return (s0, r0) }
        return ([Thing(name: name, kind: kind, p: 0.9, box: hit.box, big: hit.box.area / all, rate: 1)], things.filter { $0.box.common(hit.box).area < 0.6 * $0.box.area })
    }
    private func choose(_ t0: [Thing], _ ar: Double, _ mode: String, _ pick: Spot?, _ was: Thing?) -> ([Thing], [Thing]) { // 주인공 최대 셋, 나머지는 곁다리
        let all = 1 / ar; func bottom(_ b: Box) -> Bool { b.y2 > all - 0.015 }
        let things: [Thing] = t0.map { t in var t = t; let b = t.box, off = hypot(b.cx - 0.5, b.cy * ar - 0.5); t.big = b.area / all; t.rate = (Brain.weight[t.kind] ?? 0.5) * t.p * t.big.squareRoot() * (1.15 - 0.6 * off)
            if t.p < 0.6, let v = Brain.vague[t.name] { t.name = t.big > 0.14 && ["fruit", "dish"].contains(t.kind) ? "음식" : v }
            if let was, t.kind == was.kind, b.overlap(was.box) > 0.35 { t.rate *= 1.7 }
            t.legs = t.kind == "person" && t.face == nil && bottom(b) && b.y1 * ar > 0.52; t.hand = t.kind == "person" && t.face == nil && mode != "person" && t.big < 0.1 && (b.x1 < 0.012 || b.x2 > 0.988 || bottom(b)); return t }
        if let pick {
            if let hit = things.filter({ $0.kind != "table" && $0.box.holds(pick.x, pick.y) }).min(by: { $0.big < $1.big }) { return ([hit], things.filter { $0 != hit }) }
            return ([Thing(name: "주인공", kind: "etc", p: 1, box: Box(clamp(pick.x - 0.15, 0, 1), clamp(pick.y - 0.15, 0, all), clamp(pick.x + 0.15, 0, 1), clamp(pick.y + 0.15, 0, all)))], things)
        }
        let only = Brain.modes[mode]; if let only, only.isEmpty { return ([], things.filter { !$0.legs }) }
        let onTable = things.contains { $0.p > 0.42 && $0.big > 0.012 && ["cake", "dish", "cup", "glass"].contains($0.kind) }
        var by = things.filter { $0.big > 0.006 && $0.rate > 0.035 && !$0.legs && !$0.hand && $0.kind != "table" }.sorted { $0.rate > $1.rate }; if let only { by = by.filter { only.contains($0.kind) } }
        guard var main = by.first else { return ([], things) }
        if only == nil, onTable, !Brain.tabletop.contains(main.kind), !(main.kind == "person" && (main.big > 0.16 || (main.face.map { $0.box.area * ar > 0.012 } ?? false))) { main = by.first { Brain.tabletop.contains($0.kind) } ?? main }
        let people = by.filter { $0.kind == "person" && $0.big > main.big * 0.3 && $0.box.x1 > 0.01 && $0.box.x2 < 0.99 }
        if main.kind == "person", people.count > 2 { var c = main; c.name = "사람들"; c.box = Box.union(people.map(\.box)); c.many = true; return ([c], things.filter { $0.kind != "person" }) }
        var subjects = [main]
        for t in by { if subjects.count == 3 { break }; if t == main || t.rate < main.rate * 0.42 || t.kind == "table" || t.kind == "room" || Brain.tabletop.contains(main.kind) != Brain.tabletop.contains(t.kind) { continue }
            if subjects.contains(where: { $0.box.common(t.box).area > 0.7 * min($0.box.area, t.box.area) }) { continue }; subjects.append(t) }
        return (subjects, things.filter { !subjects.contains($0) })
    }

    /* ---------- 구도 점수 ---------- */
    private func rateCrops(_ im: Pixels, _ ar: Double, _ crops: [Box]) throws -> [Float] {
        let w = im.w, h = im.h, n = w * h, M: [Float] = [0.485, 0.456, 0.406], S: [Float] = [0.229, 0.224, 0.225]; var x = [Float](repeating: 0, count: 3 * n)
        im.d.withUnsafeBufferPointer { p in for i in 0..<n { for c in 0..<3 { x[c * n + i] = (Float(p[i * 4 + c]) / 256 - M[c]) / S[c] } } }
        let key = "\(h)x\(w)"; if view[key] == nil { view[key] = try open("view_" + key) }; let (feat, dims) = try run(view[key], x, [1, 3, h, w])["feat"]!, fh = dims[2], fw = dims[3], N = 10, C = 8, sx = Double(w) / 16, sy = Double(h) * ar / 16
        var out = [Float](repeating: 0, count: crops.count * 2 * C * 81), raw = [Float](repeating: 0, count: 2 * C * N * N)
        for (n, r) in crops.enumerated() { // 틀 안쪽과 바깥쪽 특징을 10×10으로 뽑아 9×9로 평균
            for i in raw.indices { raw[i] = 0 }
            func put(_ ch: Int, _ i: Int, _ j: Int, _ hh: Double, _ ww: Double) { let y = min(Int(hh), fh - 2), x = min(Int(ww), fw - 2), a = Float(hh - Double(y)), b = Float(ww - Double(x))
                for c in 0..<C { let p = (c * fh + y) * fw + x; let t = feat[p] * (1 - b) + feat[p + 1] * b, q = feat[p + fw] * (1 - b) + feat[p + fw + 1] * b; raw[((ch + c) * N + i) * N + j] = t * (1 - a) + q * a } }
            let x1 = r.x1 * sx, y1 = r.y1 * sy, x2 = r.x2 * sx, y2 = r.y2 * sy, bh = (y2 - y1 + 1) / Double(N - 1), bw = (x2 - x1 + 1) / Double(N - 1)
            for i in 0..<N { for j in 0..<N { var hh = Double(i) * bh + y1, ww = Double(j) * bw + x1; if hh >= 0, hh < Double(fh), ww >= 0, ww < Double(fw) { put(0, i, j, hh, ww) }
                hh = Double(i) * (Double(fh) - 1.001) / Double(N - 1); ww = Double(j) * (Double(fw) - 1.001) / Double(N - 1); if !(hh >= y1 && hh <= y2 && ww >= x1 && ww <= x2) { put(C, i, j, hh, ww) } } }
            var o = n * 2 * C * 81; for c in 0..<2 * C { for i in 0..<9 { for j in 0..<9 { let p = (c * N + i) * N + j; out[o] = (raw[p] + raw[p + 1] + raw[p + N] + raw[p + N + 1]) / 4; o += 1 } } }
        }
        return try run(rank, out, [crops.count, 16, 9, 9])["score"]!.0
    }
    static func candidates(_ ar: Double) -> [Box] { var l: [Box] = []
        for s in [1, 0.92, 0.85, 0.78, 0.71, 0.64, 0.57, 0.5] { let m = Int(((1 - s) / 0.05).rounded()); for i in 0...m { for j in 0...m { let x = m > 0 ? (1 - s) * Double(i) / Double(m) : 0, y = m > 0 ? (1 - s) * Double(j) / Double(m) : 0; l.append(Box(x, y / ar, x + s, (y + s) / ar)) } } }
        return l }
    static func inCrop(_ b: Box, _ r: Box) -> Box { Box((b.x1 - r.x1) / r.w, (b.y1 - r.y1) / r.h, (b.x2 - r.x1) / r.w, (b.y2 - r.y1) / r.h) }
    private static func near(_ d: Double, _ w: Double) -> Double { exp(-(d / w) * (d / w)) }
    static func fits(_ s: [Thing], _ r: Box) -> Double { // 틀 안에서 주인공들이 얼마나 구도에 맞게 놓였는지 (0~1)
        let m = s.map { inCrop($0.box, r) }.map { ($0.cx, $0.cy) }
        if m.count >= 3 { let tri = abs((m[1].0 - m[0].0) * (m[2].1 - m[0].1) - (m[2].0 - m[0].0) * (m[1].1 - m[0].1)) / 2, cx = (m[0].0 + m[1].0 + m[2].0) / 3, cy = (m[0].1 + m[1].1 + m[2].1) / 3; return near(hypot(cx - 0.5, cy - 0.52), 0.14) * clamp(tri / 0.08, 0.5, 1) }
        if m.count == 2 { let slope = (m[1].0 - m[0].0) * (m[1].1 - m[0].1) > 0, d = m.reduce(0.0) { $0 + abs(slope ? $1.0 - $1.1 : $1.0 + $1.1 - 1) / 2.0.squareRoot() } / 2; return near(hypot((m[0].0 + m[1].0) / 2 - 0.5, (m[0].1 + m[1].1) / 2 - 0.52), 0.12) * (0.6 + 0.4 * near(d, 0.14)) }
        guard let t = s.first else { return 0 }; let (u, v) = m[0], b = inCrop(t.box, r), tall = b.h > 0.6
        if let q = person(t, r) { let side: Double = near(q.u - q.tu, 0.08) * (t.face.map { abs(gaze($0)) < 0.18 } ?? true && q.tu != 0.5 ? 0.85 : 1); return near(q.v - q.tv, standing(t) ? 0.07 : 0.1) * side }
        let thirds = min(abs(u - 1 / 3.0), abs(u - 2 / 3.0)), third = near(tall ? thirds : hypot(thirds, min(abs(v - 1 / 3.0), abs(v - 2 / 3.0))), 0.07), mid = near(hypot(u - 0.5, tall ? 0 : (v - 0.52) * 0.8), 0.08)
        return max(b.w > 0.5 ? 0 : third, 0.85 * mid)
    }
    static func standing(_ t: Thing) -> Bool { t.kind == "person" && !t.many && t.box.h / max(0.01, t.box.w) > 2.1 }
    /// 사람 한 명을 어디에 둘지. u, v: 지금 자리 (v는 눈높이, 온몸이면 발끝), tu, tv: 두면 좋은 자리
    static func person(_ t: Thing, _ r: Box) -> (u: Double, v: Double, tu: Double, tv: Double)? {
        guard t.kind == "person", !t.many else { return nil }; let b: Box = inCrop(t.box, r), turn: Double = t.face.map(gaze) ?? 0
        func side(_ u: Double) -> Double { turn > 0.18 ? lines[0] : turn < -0.18 ? lines[2] : line(u) } // 바라보는 쪽에 여백
        if standing(t) { let u: Double = t.face.map { inCrop($0.box, r).cx } ?? b.cx; return (u, b.y2, side(u), 0.94) }
        guard let f = t.face else { return nil }; let q: Box = inCrop(f.box, r), eye: Double = ((f.at[0].y + f.at[1].y) / 2 - r.y1) / r.h; return (q.cx, eye, side(q.cx), q.h > 0.34 ? 0.4 : 0.35)
    }
    static func gaze(_ f: Face) -> Double { let d = hypot(f.at[1].x - f.at[0].x, f.at[1].y - f.at[0].y); return d > 0 ? (f.at[2].x - (f.at[0].x + f.at[1].x) / 2) / d : 0 }
    private static func badCut(_ s: Thing, _ r: Box) -> Double { // 사람을 아래에서 자를 때 관절에 걸리는지
        guard let f = s.face, !s.many, s.box.y2 > r.y2 + 0.01 else { return 0 }; let h = f.box.h / 0.78, at = (r.y2 - (f.box.y2 - h)) / h; return [(0.8, 1.5), (3.7, 4.3), (5.2, 6.2), (6.9, 7.6)].contains { at > $0.0 && at < $0.1 } ? 1 : 0 }
    private func plan(_ small: Pixels, _ ar: Double, _ live: Bool, _ subjects: inout [Thing], _ rest: [Thing]) throws -> Plan {
        let crops = Brain.candidates(ar), base = try rateCrops(small, ar, crops), whole = subjects.isEmpty ? nil : Box.union(subjects.map(\.box)), main = subjects.first, all = 1 / ar; var score = [Double](repeating: 0, count: crops.count)
        for (i, r) in crops.enumerated() { var s = Double(base[i])
            for (k, q) in subjects.enumerated() { let inside = q.box.common(r).area / max(1e-6, q.box.area), b = Brain.inCrop(q.box, r)
                let upper = q.face != nil && !q.many && q.box.x1 >= r.x1 - 0.01 && q.box.x2 <= r.x2 + 0.01 && q.box.y1 >= r.y1 - 0.01 && q.box.y2 > r.y2 // 상반신만 담기
                if upper { s -= inside > 0.3 ? 0.12 + 0.45 * Brain.badCut(q, r) : 1 } else if inside < 0.985 { s -= (k > 0 ? 0.7 : 1.6) * min(1, (1 - inside) * 3 + 0.25) }
                else { let g1 = min(b.x1 + (q.box.x1 < 0.01 ? 1 : 0), b.y1 + (q.box.y1 < 0.01 ? 1 : 0)), g2 = min(1 - b.x2 + (q.box.x2 > 0.99 ? 1 : 0), 1 - b.y2 + (q.box.y2 * ar > 0.99 ? 1 : 0)); if min(g1, g2) < 0.035 { s -= 0.35 } } }
            if let main, let whole { let b = Brain.inCrop(whole, r), want = main.kind == "person" ? 0.8 : subjects.count > 1 ? 0.74 : 0.62; s -= 1.2 * max(0, want - max(b.w, b.h)) / want }
            for q in rest where q.p > 0.45 && q.kind != "table" && q.kind != "room" { let inside = q.box.common(r).area / max(1e-6, q.box.area); if q.legs { s -= 0.8 * inside } else if inside > 0.08, inside < 0.9 { s -= 0.12 } }
            score[i] = s + 0.75 * Brain.fits(subjects, r) }
        var best = score.indices.max { score[$0] < score[$1] } ?? 0; let gap = score[best] - score[0]; if gap < 0.16 { best = 0 }; var r = crops[best], back = false; let e = 0.012
        if let m = main, live { // 주인공이 화면 끝에서 잘려 있으면 그쪽으로 카메라를 옮기게 한다
            let b = m.box, l = b.x1 < e, t = b.y1 < e, rr = b.x2 > 1 - e, d = b.y2 > all - e, person = m.kind == "person"
            if let f = m.face, person, !m.many, !Brain.standing(m) { back = f.box.h * ar > 0.55; if back { r = Box(0, 0, 1, all) } } // 상반신은 팔이 잘려도 된다. 얼굴이 너무 클 때만 물러난다
            else if l && rr || t && d || (l || rr) && b.w > 0.8 || (t || d && !person) && b.h * ar > 0.85 { back = true; r = Box(0, 0, 1, all) } else if l || rr || t || d && !person { let dx = rr ? 0.16 : l ? -0.16 : 0, dy = (d && !person ? 0.14 : t ? -0.14 : 0) / ar; r = Box(dx, dy, 1 + dx, all + dy) }
        }
        if !back, r.x1 >= 0, r.y1 >= 0, r.x2 <= 1.001, r.y2 <= all + 0.001 { r = Brain.snap(r, Brain.kindOf(subjects, r, small, ar), subjects, all, live) }
        for i in subjects.indices { let b = subjects[i].box; subjects[i].cut = b.x1 < e && r.x1 < -e || b.x2 > 1 - e && r.x2 > 1 + e || b.y1 < e && r.y1 < -e || b.y2 > all - e && r.y2 > all + e }
        let partial = r.x1 < 0 || r.y1 < 0 || r.x2 > 1.001 || r.y2 > all + 0.001
        return Plan(x: r.cx, y: r.cy, w: r.w, box: r, kind: Brain.kindOf(subjects, r, small, ar), gap: gap, rate: Double(base[0]), kept: r.x1 == 0 && r.y1 == 0 && r.w == 1, partial: partial, back: back, fitNow: Brain.fits(subjects, crops[0]), mirror: Brain.mirror(small, crops[0], ar))
    }
    /// 고른 틀을 주인공이 구도 선에 딱 걸리도록 조금 민다
    private static let lines: [Double] = [1.0 / 3.0, 0.5, 2.0 / 3.0]
    private static func line(_ v: Double) -> Double { var best = lines[0]; for l in lines where abs(l - v) < abs(best - v) { best = l }; return best }
    private static func snap(_ r: Box, _ kind: Kind, _ s: [Thing], _ all: Double, _ live: Bool) -> Box {
        guard let t = s.first else { return r }
        if s.count == 1, let p = person(t, r) { // 사람: 눈높이나 발끝부터. 화면 밖으로 옮기는 것도 시킨다
            var dx: Double = p.u - p.tu, dy: Double = p.v - p.tv; if abs(dx) < 0.04 || abs(dx) > 0.28 { dx = 0 }; if abs(dy) < 0.05 || abs(dy) > 0.36 { dy = 0 }; dx *= r.w; dy *= r.h
            if !live { dx = clamp(dx, -r.x1, 1 - r.x2); dy = clamp(dy, -r.y1, all - r.y2) }
            func ok(_ q: Box) -> Bool { let b: Box = inCrop(t.box, q), a: Box = inCrop(t.box, r); if standing(t) { return b.y1 > min(0.02, a.y1) - 0.001 && b.x1 > min(0.02, a.x1) - 0.001 && 1 - b.x2 > min(0.02, 1 - a.x2) - 0.001 }; guard let f = t.face else { return true }; let c: Box = inCrop(f.box, q); return c.x1 > 0.03 && c.x2 < 0.97 && c.y1 > 0.03 } // 상반신은 얼굴만 다 들어오면 된다
            for (x, y) in [(dx, dy), (0, dy), (dx, 0)] { let q = Box(r.x1 + x, r.y1 + y, r.x2 + x, r.y2 + y); if ok(q) { return q } }; return r
        }
        let b: Box = inCrop(t.box, r); var u: Double = b.cx, v: Double = b.cy, tu: Double = u, tv: Double = v
        switch kind {
        case .center, .symmetry: tu = 0.5; tv = clamp(v, 0.46, 0.54)
        case .thirds:
            tu = u < 0.5 ? lines[0] : lines[2]; tv = b.h > 0.6 ? v : line(v)
        default:
            var su: Double = 0, sv: Double = 0; for q in s { let c: Box = inCrop(q.box, r); su += c.cx; sv += c.cy }
            u = su / Double(s.count); v = sv / Double(s.count); tu = 0.5; tv = 0.52
        }
        var dx: Double = u - tu, dy: Double = v - tv
        if abs(dx) < 0.03 || abs(dx) > 0.11 { dx = 0 }
        if abs(dy) < 0.045 || abs(dy) > 0.1 { dy = 0 }
        dx *= r.w; dy *= r.h
        if r.w < 0.999 || !live { dx = clamp(dx, -r.x1, 1 - r.x2); dy = clamp(dy, -r.y1, all - r.y2) } // 지금 화면 안에서 고른 틀은 화면 밖으로 나가지 않게
        let q = Box(r.x1 + dx, r.y1 + dy, r.x2 + dx, r.y2 + dy)
        func room(_ b: Box) -> Double { let x: Double = min(b.x1, 1 - b.x2), y: Double = min(b.y1, 1 - b.y2); return min(x, y) }
        for t in s where !t.many { if room(inCrop(t.box, q)) < min(0.02, room(inCrop(t.box, r))) { return r } } // 주인공을 자르게 되면 그대로 둔다
        return q
    }
    static func kindOf(_ s: [Thing], _ r: Box, _ im: Pixels, _ ar: Double) -> Kind {
        let m: [(Double, Double)] = s.map { t in let b = inCrop(t.box, r); return (t.face != nil && !t.many ? inCrop(t.face!.box, r).cx : b.cx, b.cy) }
        if m.count >= 3 { let t = abs((m[1].0 - m[0].0) * (m[2].1 - m[0].1) - (m[2].0 - m[0].0) * (m[1].1 - m[0].1)) / 2; if t > 0.025 { return .triangle } }
        if m.count >= 2 { let dx = m[1].0 - m[0].0, dy = m[1].1 - m[0].1; if abs(dx) > 0.14, abs(dy) > 0.1 { return dx * dy > 0 ? .down : .up } }
        if m.isEmpty || abs(m[0].0 - 0.5) < 0.09, mirror(im, r, ar) > 0.72 { return .symmetry }
        if let a = m.first, abs(a.0 - 0.5) < 0.1, abs(a.1 - 0.5) < 0.16 { return .center }; return .thirds
    }
    static func mirror(_ im: Pixels, _ r: Box, _ ar: Double) -> Double { // 좌우가 얼마나 닮았는지
        let G = 24; var v = [Double](repeating: 0, count: G * G)
        for y in 0..<G { for x in 0..<G { let px = clamp(Int((r.x1 + r.w * (Double(x) + 0.5) / Double(G)) * Double(im.w)), 0, im.w - 1), py = clamp(Int((r.y1 + r.h * (Double(y) + 0.5) / Double(G)) * ar * Double(im.h)), 0, im.h - 1), i = (py * im.w + px) * 4; v[y * G + x] = Double(im.d[i]) * 0.3 + Double(im.d[i + 1]) * 0.59 + Double(im.d[i + 2]) * 0.11 } }
        let mean = v.reduce(0, +) / Double(v.count); var ab = 0.0, aa = 0.0; for y in 0..<G { for x in 0..<G { let a = v[y * G + x] - mean, b = v[y * G + G - 1 - x] - mean; ab += a * b; aa += a * a } }; return aa / Double(v.count) < 90 ? 0 : ab / aa
    }
}
