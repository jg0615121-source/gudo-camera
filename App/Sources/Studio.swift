import SwiftUI
import AVFoundation
import CoreMotion
import simd
import AVKit

enum Ratio: String, CaseIterable, Codable { case r34 = "3:4", r11 = "1:1", r45 = "4:5", r916 = "9:16"
    var value: Double { switch self { case .r34: return 0.75; case .r11: return 1; case .r45: return 0.8; case .r916: return 9.0 / 16 } } }

final class Overlay: ObservableObject { @Published var out = Guide.Out() }
struct Square: Equatable { var at: Spot, size: Double, born: Date, user: Bool }

/// 카메라 화면의 모든 상태
@MainActor final class Studio: ObservableObject {
    static let shared = Studio()
    @Published var state: CameraState = .off; @Published var zoom = 1.0; @Published var steps: [Double] = [1]; @Published var hint = ""; @Published var hintOn = false; @Published var title = ""; @Published var text = ""; @Published var ready = false; @Published var square: Square?; @Published var bias = 0.0; @Published var locked = false; @Published var spin = 0; @Published var night = false; @Published var nightOff = false; @Published var step: Double?; @Published var count: Int?; @Published var busy = false; @Published var blink = false; @Published var front = false; @Published var note: String?
    @AppStorage("look") var lookRaw = Style.none.rawValue
    @AppStorage("ratio") var ratioRaw = Ratio.r34.rawValue
    @AppStorage("flash") var flash = 0
    @AppStorage("timer") var timer = 0
    @AppStorage("grid") var grid = false
    @AppStorage("auto") var auto = false
    @AppStorage("guide") var guideOn = true
    @AppStorage("mirror") var mirror = true
    @AppStorage("autosave") var autosave = true
    var look: Style { Style(rawValue: lookRaw) ?? .none }
    var ratio: Ratio { Ratio(rawValue: ratioRaw) ?? .r34 }
    let overlay = Overlay(), cam: Camera, guide = Guide(), live = LiveView(), motion = CMMotionManager()
    private let frames: DispatchQueue; private var cube: CIFilter?, finder = CGSize(width: 390, height: 520), noteJob: Task<Void, Never>?, armed = false, autoAt = Date.distantPast, autoDone = false, dimAt = Date.distantPast
    let demo = ProcessInfo.processInfo.arguments

    init() {
        #if targetEnvironment(simulator)
        cam = DemoCamera()
        #else
        cam = Camera()
        #endif
        frames = cam.frames; let g = guide, f = frames, l = live
        g.back = { [weak g] job in f.async { if let g { job(g) } } }; g.enabled = guideOn; g.ar = ratio.value; g.trusting = demo.contains("-trust")
        cam.onFrame = { [weak self] pb in g.step(pb, CACurrentMediaTime()); if let c = self?.liveCube { l.show(pb, c, ar: g.ar) } }
        cam.onFocus = { a in f.async { g.adjusting = a } }; cam.onZoom = { [weak self] z in f.async { g.zoom = Double(z) }; DispatchQueue.main.async { self?.zoom = Double(z) } }
        g.emit = { [weak self] o in DispatchQueue.main.async { self?.show(o) } }; g.zoomTo = { [weak self] z in DispatchQueue.main.async { self?.cam.zoom(CGFloat(z), ramp: true) } }
        g.focusAt = { [weak self] p in DispatchQueue.main.async { guard let self, self.square?.user != true else { return }; self.cam.focus(self.sensor(p), user: false) } }
        g.locked = { [weak self] p, s in DispatchQueue.main.async { guard let self, self.square?.user != true || Date().timeIntervalSince(self.square!.born) > 1.5 else { return }; self.square = Square(at: p, size: s, born: Date(), user: false) } }
        g.tick = { DispatchQueue.main.async { UIImpactFeedbackGenerator(style: .light).impactOccurred() } }
        #if targetEnvironment(simulator)
        if !demo.contains("-nofollow") { (cam as? DemoCamera)?.follow = { [weak g] in guard let g, g.stage == .aim, let o = g.lastFrame else { return nil }; return (o.x - 0.5, (o.y - 0.5 / 0.75)) } }; (cam as? DemoCamera)?.arrange = { [weak g] in g?.moves ?? [] }
        #endif
        Shots.shared.complain = { [weak self] s in self?.say(s, 4) }; guide.boot(); setLook(look)
    }
    nonisolated(unsafe) private var liveCube: CIFilter?
    func start() {
        UIApplication.shared.isIdleTimerDisabled = true
        cam.start(front: front) { [weak self] s in guard let self else { return }; self.state = s; self.steps = self.cam.steps.map(Double.init); let st = self.steps, n = self.cam.near, fr = self.front, g = self.guide; self.frames.async { g.steps = st; g.near = n; g.front = fr; g.base = 1 } }
        if motion.isDeviceMotionAvailable { motion.deviceMotionUpdateInterval = 1 / 30; let q = OperationQueue(); q.underlyingQueue = frames; let g = guide; motion.startDeviceMotionUpdates(to: q) { m, _ in guard let m else { return }; let v = m.gravity, r = 180 / Double.pi, spin = hypot(m.rotationRate.x, hypot(m.rotationRate.y, m.rotationRate.z)), old = g.pose?.shake ?? 0; let a = m.attitude.rotationMatrix; var R = simd_double3x3(rows: [SIMD3(a.m11, a.m12, a.m13), SIMD3(a.m21, a.m22, a.m23), SIMD3(a.m31, a.m32, a.m33)]); if simd_length(-R.transpose.columns.2 - SIMD3(v.x, v.y, v.z)) > 0.3 { R = R.transpose } // 셋째 줄이 중력과 맞는 쪽으로
            g.pose = Pose(down: asin(clamp(g.front ? v.z : -v.z, -1, 1)) * r, roll: atan2(v.x, -v.y) * r, shake: old + (spin - old) * 0.3, R: R) } }
        else if demo.contains("-pose") { let g = guide, turn = demo.firstIndex(of: "-turn").flatMap { Double(demo[$0 + 1]) } ?? 0; frames.async { g.pose = Pose(down: 40, roll: turn + 0.5, shake: 0.02) } }
    }
    private func show(_ o: Guide.Out) {
        overlay.out = o; if spin != o.spin { spin = o.spin }; let h = note ?? o.hint, on = note == nil && o.on; if hint != h { hint = h }; if hintOn != on { hintOn = on }; if ready != o.ready { ready = o.ready; autoAt = Date(); if !ready { autoDone = false } }; if title != o.title { title = o.title }; if text != o.text { text = o.text }
        if Date().timeIntervalSince(dimAt) > 0.5, !busy { dimAt = Date(); let d = cam.dim; if d != night { night = d } }
        if auto, ready, !autoDone, !busy, !armed, count == nil, Date().timeIntervalSince(autoAt) > 0.6 { autoDone = true; shoot() }
    }
    func say(_ s: String, _ sec: Double = 2.4) { note = s; hint = s; hintOn = false; noteJob?.cancel(); noteJob = Task { try? await Task.sleep(for: .seconds(sec)); if !Task.isCancelled { note = nil } } }

    /* ---------- 조작 ---------- */
    func resize(_ s: CGSize) { finder = s }
    private func sensor(_ p: Spot) -> CGPoint { let W = finder.width, H = finder.height, cw = max(W, H * 0.75), ch = cw / 0.75; return cam.devicePoint(CGPoint(x: p.x * W + (cw - W) / 2, y: p.y * W + (ch - H) / 2)) }
    func tap(_ at: CGPoint) { let p = Spot(x: at.x / finder.width, y: at.y / finder.width); square = Square(at: p, size: 0.2, born: Date(), user: true); bias = 0; locked = false; cam.focus(sensor(p), user: true); let g = guide, a = g.spinPoint(p); frames.async { g.choose(a) }; tick() }
    func hold(_ at: CGPoint) { let p = Spot(x: at.x / finder.width, y: at.y / finder.width); square = Square(at: p, size: 0.2, born: Date(), user: true); locked = true; cam.focus(sensor(p), user: true, lock: true); say("초점과 밝기 고정"); tick(.medium) }
    func expose(_ v: Double) { bias = clamp(v, -2, 2); cam.bias(Float(bias)); if square != nil { square!.born = Date() } }
    func pick(_ z: Double) { let g = guide; frames.async { g.base = z; g.wait(true) }; cam.zoom(CGFloat(z), ramp: true); tick() }
    private var pinch = 1.0
    func pinching(_ k: Double, _ first: Bool) { if first { pinch = zoom }; cam.zoom(CGFloat(pinch * k), ramp: false) }
    func pinched() { let g = guide, z = zoom; frames.async { g.base = z; g.wait(true) } }
    func setLook(_ s: Style) { lookRaw = s.rawValue; cam.original = s == .none; if s == .none { liveCube = nil; live.isHidden = !cam.isDemo } else { liveCube = Looks.cube(Looks.bake(s, Tone(), 25)); live.isHidden = false }; if cam.isDemo, s == .none { liveCube = Looks.cube(Looks.bake(.none, Tone(), 17)) } }
    func turnLook(_ d: Int) { let a = Style.dial; if let i = a.firstIndex(of: look), a.indices.contains(i + d) { setLook(a[i + d]); tick() } }
    func nextRatio() { let a = Ratio.allCases, i = a.firstIndex(of: ratio)!; ratioRaw = a[(i + 1) % a.count].rawValue; let g = guide, v = ratio.value; frames.async { g.ar = v }; tick() }
    func toggleGuide() { guideOn.toggle(); let g = guide, on = guideOn; frames.async { g.enabled = on }; say(on ? "구도 추천 켬" : "구도 추천 끔", 1.2); tick() }
    func flip() { front.toggle(); square = nil; bias = 0; let g = guide; frames.async { g.front = !g.front; g.wait(true) }; start(); tick() }
    func tick(_ s: UIImpactFeedbackGenerator.FeedbackStyle = .light) { UIImpactFeedbackGenerator(style: s).impactOccurred() }
    func shutter() { if armed { armed = false; count = nil } else { shoot() } }
    private func shoot() {
        guard !busy, state == .running else { return }
        Task { if timer > 0 { armed = true; for i in stride(from: timer, to: 0, by: -1) { count = i; tick(); try? await Task.sleep(for: .seconds(1)); if !armed { count = nil; return } }; count = nil; armed = false }; capture() }
    }
    private func capture() {
        busy = true; let snap = guide.snapshot(), e = Edit(look: look, ratio: ratio == .r34 ? nil : ratio.value); tick(.medium)
        func flick() { blink = true; withAnimation(.easeOut(duration: 0.16)) { self.blink = false } }
        func took(_ c: Captured?) { busy = false; guard let c else { return say("찍히지 않았어요. 한 번 더 눌러 주세요") }; Shots.shared.add(c, edit: e, main: snap.main, blurred: snap.blur, save: autosave); if snap.blur { say("방금 사진은 흐려요. 한 장 더", 3) } }
        guard night, !nightOff, flash != 2 else { return cam.capture(flash: [.off, .auto, .on][clamp(flash, 0, 2)], mirror: mirror, blink: flick, done: took) }
        let n = 6; step = 0; say("그대로 들고 계세요", 9)
        cam.burst(n, still: (guide.pose?.shake ?? 1) < 0.015, mirror: mirror, blink: flick, step: { i in withAnimation(.linear(duration: 0.3)) { self.step = Double(i + 1) / Double(n + 1) } }) { [self] l in
            guard l.count > 1 else { step = nil; note = nil; return took(l.first) }
            var over = false; func finish(_ c: Captured) { if over { return }; over = true; step = nil; note = nil; took(c) }
            let t0 = Date(); Shots.line.async { var out = l[0]; if let r = Night.merge(l.map(\.data), Shots.ctx), r.used > 1, let d = Hdr.write(Night.lift(r.image, Shots.ctx), map: nil, Shots.ctx) { out.data = d; out.ext = "heic"; out.proxy = false; out.size = r.image.extent.size; Log.add(String(format: "밤 %d장 겹침 %.1f초", r.used, Date().timeIntervalSince(t0))) }; DispatchQueue.main.async { finish(out) } }
            DispatchQueue.main.asyncAfter(deadline: .now() + 20) { finish(l[0]) } // 겹치기가 막혀도 사진 한 장은 남긴다
        }
    }
}
extension Style { static let dial: [Style] = [.none, .base, .film, .clear, .deep, .old, .mono] }
extension Guide { var lastFrame: (x: Double, y: Double)? { guard let p = seen?.plan else { return nil }; let c = place(p.x, p.y); return (c.x, c.y) } }

/// 색감을 입힌 화면. 카메라 프레임을 바로 그린다
final class LiveView: UIView {
    override class var layerClass: AnyClass { CAMetalLayer.self }
    private let device = MTLCreateSystemDefaultDevice()!, metal: CAMetalLayer; private lazy var queue = device.makeCommandQueue()!; private lazy var ctx = CIContext(mtlCommandQueue: queue, options: [.cacheIntermediates: false]); private var size = CGSize.zero
    override init(frame: CGRect) { metal = CAMetalLayer(); super.init(frame: frame); let m = layer as! CAMetalLayer; m.device = device; m.pixelFormat = .bgra8Unorm; m.framebufferOnly = false; m.colorspace = Looks.p3; m.isOpaque = true; isUserInteractionEnabled = false; backgroundColor = .black }
    required init?(coder: NSCoder) { fatalError() }
    override func layoutSubviews() { super.layoutSubviews(); let k = min(2, window?.screen.scale ?? 2); size = CGSize(width: bounds.width * k, height: bounds.height * k); (layer as! CAMetalLayer).drawableSize = size; m = layer as? CAMetalLayer }
    private var m: CAMetalLayer?
    func show(_ pb: CVPixelBuffer, _ cube: CIFilter, ar: Double) {
        let s = size; guard s.width > 1, let m, let d = m.nextDrawable(), let b = queue.makeCommandBuffer() else { return }; let i = CIImage(cvPixelBuffer: pb), k = max(s.width / i.extent.width, s.height / i.extent.height)
        let j = i.transformed(by: CGAffineTransform(scaleX: k, y: k)).transformed(by: CGAffineTransform(translationX: (s.width - i.extent.width * k) / 2, y: (s.height - i.extent.height * k) / 2)); cube.setValue(j, forKey: kCIInputImageKey); guard let o = cube.outputImage else { return }
        ctx.render(o, to: d.texture, commandBuffer: b, bounds: CGRect(origin: .zero, size: s), colorSpace: Looks.p3); b.present(d); b.commit()
    }
}
