import Foundation
import CoreImage
import CoreVideo
import Accelerate

/// 화면을 보고 추천하는 두뇌. 초점 → 틀 맞추기 → 당기기 → 배치. 모든 계산은 카메라 프레임 줄에서 한다
final class Guide {
    enum Stage { case off, load, look, ask, aim, place }
    struct Out { // 화면에 그릴 것. 좌표는 보이는 화면 폭 = 1
        var stage: Stage = .off, frame: (x: Double, y: Double, w: Double, turn: Double)?, ar = 0.75, kind: Kind?, places: [Coach.Place] = [], tri: [Spot] = []
        var matched = false, ready = false, hint = "", on = false, title = "", text = "", spin = 0, seeking = false, spot: Spot?, size = 0.2, blur = false, pose: Pose?
    }
    var emit: ((Out) -> Void)?, zoomTo: ((Double) -> Void)?, focusAt: ((Spot) -> Void)?, locked: ((Spot, Double) -> Void)?, tick: (() -> Void)?
    // 바깥에서 넣어 주는 값
    var enabled = true { didSet { if enabled != oldValue { enabled ? wait(true) : halt() } } }
    var ar = 0.75 { didSet { if ar != oldValue { wait(true) } } }
    var front = false, adjusting = false, zoom = 1.0, steps: [Double] = [1], near: Double?, pose: Pose?, base = 1.0, autoShoot = false, trusting = false
    private(set) var stage: Stage = .off, main: Thing?, seen: Look?, light: Coach.Light?
    private let ctx = CIContext(options: [.cacheIntermediates: false])
    private var tw = 144, th = 192, last: [Float] = [], tr: Tracker?, next: Tracker?, zoom0 = 1.0, zoomN = 1.0, turn = 0, asking = false, calm = 0, moveAmt = 9.0, spin = 0
    private var t = 0.0, waitAt = 0.0, holdAt = 0.0, lostAt = 0.0, seenAt = 0.0, sharpAt = 0.0, lightAt = 0.0, blurAt = 0.0, placeAt = 0.0, goodAt = 0.0, focusAtT = 0.0, still = 0, grade: Sharp.Grade = .soft, badN = 0, pick: Spot?, places: [Coach.Place] = [], kind: Kind = .thirds, words = "", matched = false, wasReady = false, lockShown = false, tips: [String: (since: Double, last: Double, ms: Double)] = [:], zoomed = 1.0, sharpN = 0

    func boot() { stage = enabled ? .load : .off; Brain.shared.load() }
    private func halt() { turn += 1; stage = .off; tr = nil; seen = nil; main = nil; places = []; matched = false }
    func wait(_ fresh: Bool) { guard enabled else { return }; if stage != .load { stage = .look }; turn += 1; asking = false; next = nil; waitAt = t; calm = 0; matched = false; holdAt = 0; lostAt = 0; places = []; words = ""; if fresh { seen = nil; main = nil; tr = nil; tips = [:]; pick = nil; lockShown = false } }
    func choose(_ p: Spot) { wait(true); pick = p; focusAtT = t }
    func shot() { if enabled, stage != .load { wait(false); if abs(zoom - base) > 0.03 { zoomTo?(base) } } }

    /* ---------- 화면 읽기 ---------- */
    private func region(_ W: Int, _ H: Int) -> CGRect { let a = Double(W) / Double(H); let w = ar <= a ? Double(H) * ar : Double(W), h = w / ar; return CGRect(x: (Double(W) - w) / 2, y: (Double(H) - h) / 2, width: w, height: h) } // 화면 비율로 잘라 보이는 자리
    private var shape: Double { spin == 0 ? ar : 1 / ar } // 바로 세운 그림의 비율
    private func gray(_ pb: CVPixelBuffer) -> [Float] {
        let W = CVPixelBufferGetWidth(pb), H = CVPixelBufferGetHeight(pb), r = region(W, H), a = shape; let w = Int((27648 * a).squareRoot() / 4 + 0.5) * 4, h = Int((Double(w) / a).rounded()); if w != tw || h != th { tw = w; th = h; last = [] }
        let sw = spin == 0 ? w : h, sh = spin == 0 ? h : w; CVPixelBufferLockBaseAddress(pb, .readOnly); defer { CVPixelBufferUnlockBaseAddress(pb, .readOnly) }
        let p = CVPixelBufferGetBaseAddressOfPlane(pb, 0)!.assumingMemoryBound(to: UInt8.self), s = CVPixelBufferGetBytesPerRowOfPlane(pb, 0); var src = vImage_Buffer(data: UnsafeMutableRawPointer(mutating: p + Int(r.minY) * s + Int(r.minX)), height: vImagePixelCount(r.height), width: vImagePixelCount(r.width), rowBytes: s), small = [UInt8](repeating: 0, count: sw * sh)
        small.withUnsafeMutableBytes { b in var d = vImage_Buffer(data: b.baseAddress!, height: vImagePixelCount(sh), width: vImagePixelCount(sw), rowBytes: sw); vImageScale_Planar8(&src, &d, nil, vImage_Flags(kvImageNoFlags)) }
        if spin == 0 { return small.map(Float.init) }
        var o = [Float](repeating: 0, count: w * h); for y in 0..<h { for x in 0..<w { o[y * w + x] = Float(spin == 90 ? small[(sh - 1 - x) * sw + y] : small[x * sw + (sw - 1 - y)]) } }; return o // 옆으로 든 폰: 바로 세운다
    }
    private func upright(_ pb: CVPixelBuffer) -> CIImage { let W = CVPixelBufferGetWidth(pb), H = CVPixelBufferGetHeight(pb), r = region(W, H); var i = CIImage(cvPixelBuffer: pb).cropped(to: CGRect(x: r.minX, y: CGFloat(H) - r.maxY, width: r.width, height: r.height)); if spin != 0 { i = i.oriented(spin == 90 ? .right : .left) }; return i.transformed(by: CGAffineTransform(translationX: -i.extent.minX, y: -i.extent.minY)) }
    func pixels(_ i: CIImage, _ w: Int, _ h: Int, canvas: Int? = nil) -> Pixels {
        let W = canvas ?? w, H = canvas ?? h, s = i.transformed(by: CGAffineTransform(scaleX: CGFloat(w) / i.extent.width, y: CGFloat(h) / i.extent.height)).transformed(by: CGAffineTransform(translationX: 0, y: CGFloat(H - h))), back = CIImage(color: CIColor(red: 114 / 255, green: 114 / 255, blue: 114 / 255, alpha: 1, colorSpace: Looks.srgb)!).cropped(to: CGRect(x: 0, y: 0, width: W, height: H)); var d = [UInt8](repeating: 0, count: W * H * 4)
        ctx.render(s.composited(over: back), toBitmap: &d, rowBytes: W * 4, bounds: CGRect(x: 0, y: 0, width: W, height: H), format: .RGBA8, colorSpace: Looks.srgb); return Pixels(w: W, h: H, d: d)
    }
    /// 화면 좌표 → 영상 픽셀
    private func toVideo(_ p: Spot, _ W: Int, _ H: Int) -> (Int, Int) { let r = region(W, H); var x = p.x, y = p.y * shape; if spin == 90 { (x, y) = (y, 1 - x) } else if spin == -90 { (x, y) = (1 - y, x) }; return (Int(r.minX + x * r.width), Int(r.minY + y * r.height)) }

    /* ---------- 추적 ---------- */
    private func moved(_ x: Double, _ y: Double) -> Spot { guard let m = tr?.move else { return Spot(x: x, y: y) }; let W = Double(tw), X = x * W - 0.5, Y = y * W - 0.5, a = Double(m.a), b = Double(m.b); return Spot(x: (a * X - b * Y + Double(m.x) + 0.5) / W, y: (b * X + a * Y + Double(m.y) + 0.5) / W) }
    private var growth: Double { Double(tr?.move.scale ?? 1) }
    private func movedBox(_ b: Box) -> Box { let c = moved(b.cx, b.cy), k = growth; return Box(c.x - b.w * k / 2, c.y - b.h * k / 2, c.x + b.w * k / 2, c.y + b.h * k / 2) }
    private func shift(_ q: Thing) -> Thing { var q = q; q.box = movedBox(q.box); if let f = q.face { q.face = Face(p: f.p, box: movedBox(f.box), at: f.at.map { moved($0.x, $0.y) }) }; return q }

    /* ---------- AI에게 보여주기 ---------- */
    private func ask(_ pb: CVPixelBuffer, _ g: [Float], full: Bool, _ then: @escaping (Look?) -> Void) {
        if full { turn += 1 }; let me = turn, a = shape, i = upright(pb), D = 640, dw = a >= 1 ? D : Int((Double(D) * a).rounded()), dh = a >= 1 ? Int((Double(D) / a).rounded()) : D; asking = true
        let det = pixels(i, dw, dh, canvas: D); var small: Pixels?; if full { func snap(_ v: Double) -> Int { Int((v / 32).rounded()) * 32 }; small = pixels(i, snap(a >= 1 ? 256 * a : 256), snap(a >= 1 ? 256 : 256 / a)); let n = Tracker(tw, th); n.start(g); next = n; zoomN = zoom }
        let was = tr?.lost == false ? main : nil, p = full ? pick.map { q in moved(q.x, q.y) } : nil
        Brain.shared.look(det: det, small: small, ar: a, live: true, pick: p, was: was) { [weak self] r in self?.back { s in if me != s.turn { return }; s.asking = false; s.seenAt = s.t; if full, r != nil { s.tr = s.next; s.zoom0 = s.zoomN; s.next = nil }; then(r) } }
    }
    var back: ((@escaping (Guide) -> Void) -> Void) = { _ in } // 프레임 줄로 돌아오기

    /* ---------- 매 프레임 ---------- */
    func step(_ pb: CVPixelBuffer, _ now: Double) {
        t = now; if stage == .load { if Brain.shared.ready { stage = .look; wait(true) } else if Brain.shared.failed != nil { stage = .off } }
        turnPhone(); let g = gray(pb); if last.count == g.count { var d: Float = 0; for i in stride(from: 0, to: g.count, by: 3) { d += abs(g[i] - last[i]) }; moveAmt += (Double(d) / Double(g.count / 3) - moveAmt) * 0.4 } else { moveAmt = 9 }; last = g
        tr?.step(g, scale: Float(zoom / zoom0)); next?.step(g, scale: Float(zoom / zoomN)); let W = CVPixelBufferGetWidth(pb), H = CVPixelBufferGetHeight(pb)
        if let s = seen, stage == .aim || stage == .place, t - lightAt > 0.25 { lightAt = t; main = s.subjects.first.map(shift); light = Coach.measure(pixels(upright(pb), tw, th), main) }
        if t - sharpAt > 0.18 { sharpAt = t; checkSharp(pb, W, H) }
        var o = Out(); o.ar = shape; o.spin = spin; o.pose = pose; think(pb, g, &o); o.stage = stage; emit?(o)
    }
    private func turnPhone() { guard let p = pose, abs(p.down) < 55 else { return }; let n = 90 * (p.roll / 90).rounded(), to = abs(n) == 90 && abs(p.roll - n) < 28 ? Int(n) : abs(p.roll) < 28 ? 0 : spin; if to != spin { spin = to; last = []; wait(true) } }
    private func checkSharp(_ pb: CVPixelBuffer, _ W: Int, _ H: Int) {
        let a = 0.5 / shape, f = main?.face?.box, b = f ?? main?.box; var spots: [Spot]
        if let b { let k = f != nil ? 0.2 : 0.27; spots = [(0, 0), (-1, -0.5), (1, -0.5), (-0.5, 1), (0.5, 1)].map { Spot(x: clamp(b.cx + $0.0 * b.w * k, 0.04, 0.96), y: clamp(b.cy + $0.1 * b.h * k, 0.04, 2 * a - 0.04)) } }
        else { let c = pick ?? Spot(x: 0.5, y: a), k = pick != nil ? 0.06 : 0.16; spots = [(0, 0), (-1, 0), (1, 0), (0, -1), (0, 1)].map { Spot(x: c.x + $0.0 * k, y: c.y + $0.1 * k) } }
        CVPixelBufferLockBaseAddress(pb, .readOnly); let p = CVPixelBufferGetBaseAddressOfPlane(pb, 0)!.assumingMemoryBound(to: UInt8.self), s = CVPixelBufferGetBytesPerRowOfPlane(pb, 0); var best = Sharp.Grade.none
        for q in spots { let (x, y) = toVideo(q, W, H), r = Sharp.measure(p, s, W, H, x, y, 200, face: f != nil).0; if r.rawValue > best.rawValue { best = r }; if best == .sharp { break } }; CVPixelBufferUnlockBaseAddress(pb, .readOnly)
        badN = best == .blur ? badN + 1 : 0; if best != .blur || badN > 2 { grade = best }; if adjusting { sharpN = 0 } else { sharpN += 1 }
        if clear, !lockShown, sharpN > 1 { lockShown = true; let c = b.map { Spot(x: $0.cx, y: $0.cy) } ?? spots[0]; locked?(c, b.map { clamp(max($0.w, $0.h) * (f != nil ? 1.15 : 0.5), 0.14, 0.42) } ?? 0.2) }; if !clear, blurAt > 0, t - blurAt > 0.5 { lockShown = false }
    }
    private var clear: Bool { trusting || !adjusting && grade != .blur } // 폰이 초점을 다 맞췄고, 실제로도 또렷함
    private var steady: Bool { moveAmt < 4.5 && (pose?.shake ?? 0) < 0.25 }
    private func blurry() -> String { if adjusting { return "초점 맞추는 중" }; if let b = main?.box, max(b.w, b.h * shape) < 0.28 { return "초점이 안 맞아요. 렌즈를 닦아 보세요" }; if let n = near, n >= 6, n <= 40 { return "초점이 안 맞아요. \(Int((n / 5).rounded(.up)) * 5)cm 넘게 떨어지세요" }; return "초점이 안 맞아요. 조금 떨어지세요" }
    private func reach(_ z: Double) -> Double { let b = steps.filter { $0 <= z * 1.04 }.max() ?? (steps.min() ?? 1); return min(z, b * 1.6) }

    private func think(_ pb: CVPixelBuffer, _ g: [Float], _ o: inout Out) {
        if clear { blurAt = 0 } else if blurAt == 0 { blurAt = t }; let sharp = clear || t - blurAt < 0.35, bad = blurAt > 0 ? t - blurAt : 0; o.blur = !sharp; o.seeking = bad > 0.4; o.spot = main.map { Spot(x: $0.box.cx, y: $0.box.cy) }
        if bad > 0.9, stage != .off { o.hint = blurry() }
        switch stage {
        case .off: return
        case .load: o.hint = "구도 추천 준비 중"
        case .look:
            calm = moveAmt < 4.5 ? calm + 1 : 0
            if sharp, calm >= 4, !asking, abs(zoom - base) < 0.06 || t - waitAt > 1.5 { stage = .ask; ask(pb, g, full: true) { [self] r in guard stage == .ask else { return }; guard let r, let p = r.plan else { return wait(false) }; seen = r; main = r.subjects.first
                    if let m = main { focusAt?(m.face.map { Spot(x: $0.box.cx, y: $0.box.cy) } ?? Spot(x: m.box.cx, y: m.box.cy)); focusAtT = t }; stage = p.kept ? .place : .aim; holdAt = 0; if p.kept { zoomed = 1; arrange() } } }
        case .ask: break
        case .aim, .place: guide(pb, g, sharp, &o)
        }
    }
    private func guide(_ pb: CVPixelBuffer, _ g: [Float], _ sharp: Bool, _ o: inout Out) {
        guard let s = seen, let p = s.plan else { return wait(true) }
        if tr?.lost == true { if lostAt == 0 { lostAt = t }; if t - lostAt > 0.45 { return wait(true) } } else { lostAt = 0 }
        let c = moved(p.x, p.y), w = p.w * growth, off = hypot(c.x - 0.5, c.y - 0.5 / s.ar), m = tr?.move ?? .none; let tilt = atan2(Double(m.b), Double(m.a))
        if sharp, lostAt == 0 { o.frame = (c.x, c.y, w, tilt); o.kind = stage == .place ? kind : p.kind }
        if stage == .aim {
            if sharp, off < 0.05, lostAt == 0 { if holdAt == 0 { holdAt = t }
                if t - holdAt > 0.18 { if p.partial { return wait(false) }; let z = reach(zoom / w); zoomed = z / zoom; if abs(zoomed - 1) > 0.02 { zoomTo?(z) }; stage = .place; placeAt = t; tick?(); arrange() } } else { holdAt = 0 }
            if o.hint.isEmpty, sharp { o.hint = tip() ?? "노란 십자를 가운데로 맞추세요" }; return
        }
        // 당긴 뒤: 물건 배치와 한마디
        if !asking, steady, t - seenAt > (places.contains { $0.move > 0 } ? 0.45 : 1.4), t - placeAt > 0.7 { ask(pb, g, full: false) { [self] r in guard stage == .place, let r else { return }; refresh(r) } }
        let need = places.filter { !$0.way.isEmpty }; matched = need.isEmpty; if matched, goodAt < placeAt { goodAt = t }
        o.title = p.kind == .thirds && s.subjects.isEmpty ? "삼분할 구도" : kind.name; o.text = words; o.places = places
        let hit = sharp && lostAt == 0 && off < 0.09 && w < 1.16; o.matched = hit && matched; o.ready = hit && steady && (matched || t - placeAt > 5) && t - placeAt > 0.5
        if o.ready != wasReady { wasReady = o.ready; if o.ready { goodAt = t; tick?() } }
        if o.hint.isEmpty, sharp { if o.ready, t - goodAt < 1.8 { o.hint = "지금 찍으세요"; o.on = true } else if let q = tip() { o.hint = q } else if w > 1.16 { o.hint = "한 걸음 뒤로" } }
        if off > 0.16, steady, t - placeAt > 1.2 { wait(true) } // 다른 곳을 보고 멈췄으면 새로 추천
    }
    private func arrange() { // 지금 보이는 것들로 배치와 말을 정한다
        guard let s = seen, let p = s.plan else { return }; placeAt = max(placeAt, t); let (k, l) = Coach.places(s.subjects, p.box, ar: s.ar); places = l; kind = l.contains { !$0.way.isEmpty } ? k : p.kind; words = Coach.words(s.subjects, p, kind, l, zoomed: zoomed)
    }
    private func refresh(_ r: Look) { // 물건을 옮기는 동안 지금 자리를 따라간다. 목표 자리는 그대로 둔다
        guard let s = seen, let p = s.plan, let m = tr?.move, tr?.lost == false else { return }; let W = Double(tw), a = Double(m.a), b = Double(m.b), d = a * a + b * b
        func inv(_ q: Box) -> Box { let X = q.cx * W - 0.5 - Double(m.x), Y = q.cy * W - 0.5 - Double(m.y), x = ((a * X + b * Y) / d + 0.5) / W, y = ((-b * X + a * Y) / d + 0.5) / W, k = 1 / d.squareRoot(); return Box(x - q.w * k / 2, y - q.h * k / 2, x + q.w * k / 2, y + q.h * k / 2) }
        let all = (r.subjects + r.rest).map { q -> Thing in var q = q; q.box = inv(q.box); return q }; var used = Set<Int>()
        for i in places.indices { let want = s.subjects[i]; guard let j = all.indices.filter({ !used.contains($0) && all[$0].kind == want.kind }).min(by: { hypot(all[$0].box.cx - want.box.cx, all[$0].box.cy - want.box.cy) < hypot(all[$1].box.cx - want.box.cx, all[$1].box.cy - want.box.cy) }) else { continue }
            used.insert(j); let now = Brain.inCrop(all[j].box, p.box); places[i].now = now; let dx = places[i].to.cx - now.cx, dy = places[i].to.cy - now.cy
            if places[i].move > 0 { let left = hypot(dx, dy); if left < 0.075 { places[i].way = ""; places[i].move = 0; tick?() } } else if hypot(dx, dy) > 0.2, i == 0 { return wait(true) } }
    }
    private func tip() -> String? { // 반 초 넘게 이어진 문제만, 한 장면에서 5초까지만 말한다
        let rule = Coach.rule(main, front: front), list: [(String, String?)] = [("light", light.flatMap { Coach.light($0, main) }), ("near", main?.face.flatMap { f in !front && main?.many != true && Coach.distance(f, zoom: zoom, ar: shape) < 1.05 && zoom < 1.8 ? "두 걸음 물러나서 2×로" : nil }), ("angle", Coach.angle(pose, rule))]
        for (k, s) in list { guard let s else { continue }; var h = tips[k + s] ?? (t, t, 0); if t - h.last > 0.7 { h.since = t }; h.ms += min(0.2, t - h.last); h.last = t; tips[k + s] = h; if t - h.since > 0.5, h.ms < 5 { return s } }; return nil
    }
    func place(_ x: Double, _ y: Double) -> Spot { moved(x, y) }
    /// 손가락으로 누른 화면 좌표 → 바로 세운 그림의 좌표
    func spinPoint(_ p: Spot) -> Spot { let h = 1 / ar; if spin == 90 { return Spot(x: (h - p.y) / h, y: p.x / h) }; if spin == -90 { return Spot(x: p.y / h, y: (1 - p.x) / h) }; return p }
    /// 찍는 순간의 정보
    func snapshot() -> (main: Thing?, blur: Bool) { (main, !clear) }
}
