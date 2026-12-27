import SwiftUI
import AVFoundation
import AVKit
import PhotosUI

let gold = Color(red: 1, green: 0.84, blue: 0.04)

struct PreviewHolder: UIViewRepresentable { let studio: Studio
    final class Box: UIView { let layer1: CALayer; let live: UIView; init(_ l: CALayer, _ v: UIView) { layer1 = l; live = v; super.init(frame: .zero); layer.addSublayer(l); addSubview(v) }; required init?(coder: NSCoder) { fatalError() }
        override func layoutSubviews() { super.layoutSubviews(); CATransaction.begin(); CATransaction.setDisableActions(true); layer1.frame = bounds; CATransaction.commit(); live.frame = bounds } }
    func makeUIView(context: Context) -> Box { Box(studio.cam.preview, studio.live) }; func updateUIView(_ v: Box, context: Context) {} }

struct Glass: ViewModifier { var shape: AnyShape = AnyShape(Capsule()); func body(content: Content) -> some View { if #available(iOS 26.0, *) { content.glassEffect(.regular, in: shape) } else { content.background(.ultraThinMaterial, in: shape) } } }
extension View { func glass(_ s: some Shape = Capsule()) -> some View { modifier(Glass(shape: AnyShape(s))) } }

struct CameraScreen: View {
    @StateObject private var s = Studio.shared; @StateObject private var shots = Shots.shared; @Environment(\.scenePhase) private var phase
    @State private var viewer = false; @State private var menu = false; @State private var item: PhotosPickerItem?; @State private var dragging = 0.0; @State private var firstPinch = true
    var body: some View {
        ZStack { Color.black.ignoresSafeArea()
            switch s.state { case .denied: blocked("카메라가 꺼져 있어요", "설정에서 구도 카메라의 카메라를 켜 주세요.", true); case .missing: blocked("카메라를 찾지 못했어요", "다른 카메라 앱을 끄고 다시 열어 주세요.", false)
            default: if s.ratio == .r916 { ZStack(alignment: .bottom) { VStack(spacing: 0) { top; finder }; VStack(spacing: 0) { dial; bottom }.background(LinearGradient(colors: [.black.opacity(0), .black.opacity(0.55)], startPoint: .top, endPoint: .bottom).ignoresSafeArea()) } } else { VStack(spacing: 0) { top; finder; Spacer(minLength: 0); dial; bottom } } } }
        .statusBarHidden(true).preferredColorScheme(.dark).onAppear { s.start() }
        .onChange(of: phase) { _, p in if p == .active { s.cam.resume() } else if p == .background { s.cam.stop() } }
        .fullScreenCover(isPresented: $viewer, onDismiss: { s.cam.resume() }) { Viewer() }.sheet(isPresented: $menu) { Settings().presentationDetents([.medium, .large]) }
        .onChange(of: item) { _, i in guard let i else { return }; Task { if let d = try? await i.loadTransferable(type: Data.self) { shots.add(Captured(data: d, ext: UIImage(data: d) == nil ? "heic" : "jpg", meta: [:], iso: 0, time: 0, size: .zero), edit: Edit(look: .base), main: nil, blurred: false, save: false); viewer = true }; item = nil } }
        .modifier(HardwareShutter { s.shutter() }).task { await script() }.onAppear { if s.demo.contains("-menu") { menu = true } }
    }
    private func blocked(_ a: String, _ b: String, _ go: Bool) -> some View { VStack(spacing: 10) { Text(a).font(.title3.weight(.semibold)); Text(b).foregroundStyle(.secondary).multilineTextAlignment(.center); if go { Button("설정 열기") { UIApplication.shared.open(URL(string: UIApplication.openSettingsURLString)!) }.font(.body.weight(.semibold)).foregroundStyle(gold).padding(.top, 8) } }.padding(40) }

    private var top: some View { HStack(spacing: 0) {
        icon(["bolt.slash", "bolt.badge.automatic", "bolt.fill"][clamp(s.flash, 0, 2)], s.flash == 2) { s.flash = (s.flash + 1) % 3; s.say(["플래시 끔", "플래시 자동", "플래시 켬"][s.flash], 1.2); s.tick() }.opacity(s.front ? 0 : 1)
        Button { s.nextRatio() } label: { Text(s.ratio.rawValue).font(.system(size: 15, weight: .semibold)).frame(width: 52, height: 48) }.tint(.white)
        if s.night { icon(s.nightOff ? "moon" : "moon.fill", !s.nightOff) { s.nightOff.toggle(); s.say(s.nightOff ? "밤 촬영 끔" : "밤 촬영: 여러 장을 겹쳐 찍어요", 1.8); s.tick() } }; Spacer()
        icon(s.guideOn ? "plus.viewfinder" : "viewfinder", s.guideOn) { s.toggleGuide() }; icon("ellipsis", false) { menu = true } }.padding(.horizontal, 8).frame(height: 48) }
    private func icon(_ n: String, _ on: Bool, _ f: @escaping () -> Void) -> some View { Button(action: f) { Image(systemName: n).font(.system(size: 19, weight: .medium)).foregroundStyle(on ? gold : Color.white).rotationEffect(.degrees(Double(-s.spin))).animation(.easeInOut(duration: 0.25), value: s.spin).frame(width: 48, height: 48).contentShape(Rectangle()) } }

    private var finder: some View { GeometryReader { g in
        let r = s.ratio.value, tall: CGFloat = s.ratio == .r916 ? 150 : 0, w = min(g.size.width, g.size.height * r), h = w / r, cw = max(w, h * 0.75)
        ZStack { PreviewHolder(studio: s).frame(width: cw, height: cw / 0.75); if s.grid { Thirds().stroke(.white.opacity(0.4), lineWidth: 0.7) }; GuideLayer(overlay: s.overlay, square: s.square, studio: s)
            if let c = s.count { Text("\(c)").font(.system(size: 120, weight: .thin)).shadow(radius: 12).id(c).transition(.scale(scale: 1.3).combined(with: .opacity)) }
            says(w, h); VStack { Spacer(); zooms }.padding(.vertical, 12).padding(.bottom, tall)
            Color.black.opacity(s.blink ? 1 : 0).allowsHitTesting(false) }
        .frame(width: w, height: h).clipped().contentShape(Rectangle())
        .gesture(SpatialTapGesture().onEnded { s.tap($0.location) }).simultaneousGesture(LongPressGesture(minimumDuration: 0.55).sequenced(before: DragGesture(minimumDistance: 0, coordinateSpace: .local)).onEnded { v in if case .second(true, let d) = v, let d { s.hold(d.location) } })
        .simultaneousGesture(DragGesture(minimumDistance: 14).onChanged { v in if let q = s.square, q.user, abs(v.translation.height) > abs(v.translation.width) { if dragging == 0 { dragging = s.bias + 1e-6 }; s.expose(dragging - v.translation.height / 130) } }.onEnded { v in if dragging == 0, abs(v.translation.width) > 60, abs(v.translation.width) > abs(v.translation.height) * 1.5 { s.turnLook(v.translation.width < 0 ? 1 : -1) }; dragging = 0 })
        .simultaneousGesture(MagnifyGesture().onChanged { v in s.pinching(v.magnification, firstPinch); firstPinch = false }.onEnded { _ in firstPinch = true; s.pinched() })
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: r > 0.76 ? .center : .top).onAppear { s.resize(CGSize(width: w, height: h)) }.onChange(of: CGSize(width: w, height: h)) { _, n in s.resize(n) } }.layoutPriority(1) }
    private func says(_ w: CGFloat, _ h: CGFloat) -> some View { let flat = s.spin != 0 // 안내 글. 폰을 눕히면 같이 눕는다
        return VStack(spacing: 10) { if !s.hint.isEmpty { Text(s.hint).font(.system(size: 15, weight: .medium)).foregroundStyle(s.hintOn ? Color.black : Color.white).padding(.horizontal, 13).padding(.vertical, 7).background(s.hintOn ? gold : Color.black.opacity(0.45), in: Capsule()).transition(.opacity.combined(with: .scale(scale: 0.94))) }; Spacer()
            if !s.text.isEmpty, s.note == nil { VStack(alignment: .leading, spacing: 3) { if !s.title.isEmpty { Text(s.title).font(.system(size: 13, weight: .semibold)).foregroundStyle(gold) }; Text(s.text).font(.system(size: 15)).lineSpacing(2).fixedSize(horizontal: false, vertical: true) }.frame(maxWidth: 420, alignment: .leading).padding(.horizontal, 14).padding(.vertical, 11).background(Color.black.opacity(0.5), in: RoundedRectangle(cornerRadius: 14, style: .continuous)).transition(.opacity.combined(with: .move(edge: .bottom))) } }
            .padding(12).padding(.bottom, flat ? 0 : 56 + (s.ratio == .r916 ? 150 : 0)).frame(width: flat ? h : w, height: flat ? w : h).rotationEffect(.degrees(Double(-s.spin))).frame(width: w, height: h).allowsHitTesting(false).animation(.easeOut(duration: 0.18), value: s.hint).animation(.easeOut(duration: 0.25), value: s.text) }
    private var zooms: some View { HStack(spacing: 2) { let near = s.steps.min { abs(log($0 / max(0.1, s.zoom))) < abs(log($1 / max(0.1, s.zoom))) }
        ForEach(s.steps, id: \.self) { z in let on = z == near, v = on ? (s.zoom * 10).rounded() / 10 : z, t = v.formatted(.number.precision(.fractionLength(0...1))).replacingOccurrences(of: "0.", with: "."); Button { s.pick(z) } label: { Text(on ? t + "×" : t).font(.system(size: on ? 14 : 12, weight: .semibold)).monospacedDigit().foregroundStyle(on ? gold : Color.white).rotationEffect(.degrees(Double(-s.spin))).frame(width: 40, height: 40).background(.black.opacity(on ? 0.35 : 0), in: Circle()) } } }.padding(3).glass().opacity(s.steps.count > 1 ? 1 : 0) }

    private var dial: some View { GeometryReader { g in let all = Style.dial, i = all.firstIndex(of: s.look) ?? 0, w = 62.0
        HStack(spacing: 0) { ForEach(all) { k in Button { s.setLook(k); s.tick() } label: { Text(k.name).font(.system(size: 14, weight: k == s.look ? .semibold : .medium)).foregroundStyle(k == s.look ? gold : Color.white).frame(width: w, height: 44) } } }.offset(x: g.size.width / 2 - w * (Double(i) + 0.5)).animation(.snappy(duration: 0.25), value: i).frame(width: g.size.width, alignment: .leading) }
        .frame(height: 44).mask(LinearGradient(colors: [.clear, .black, .black, .clear], startPoint: .leading, endPoint: .trailing)).contentShape(Rectangle()).simultaneousGesture(DragGesture(minimumDistance: 20).onEnded { v in s.turnLook(v.translation.width < 0 ? 1 : -1) }) }
    private var bottom: some View { HStack { Group { if let f = shots.list.first { Button { viewer = true; s.cam.stop() } label: { ZStack { if let i = shots.thumbs[f.id] { Image(uiImage: i).resizable().scaledToFill() } else { Color(white: 0.12) } }.frame(width: 52, height: 52).clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous)).overlay { if shots.working > 0 { ProgressView().controlSize(.small).tint(.white) } } } } else { PhotosPicker(selection: $item, matching: .images) { Image(systemName: "photo.on.rectangle").font(.system(size: 19)).foregroundStyle(.white).frame(width: 52, height: 52).background(Color(white: 0.12), in: RoundedRectangle(cornerRadius: 10, style: .continuous)) } } }.frame(maxWidth: .infinity, alignment: .leading)
        Button { s.shutter() } label: { ZStack { Circle().stroke(s.ready ? gold : Color.white, lineWidth: 4).frame(width: 76, height: 76).opacity(s.step == nil ? 1 : 0.25); if let p = s.step { Circle().trim(from: 0, to: p).stroke(gold, style: StrokeStyle(lineWidth: 4, lineCap: .round)).rotationEffect(.degrees(-90)).frame(width: 76, height: 76) }; Circle().fill(.white).frame(width: 63, height: 63).scaleEffect(s.busy ? 0.88 : 1) }.animation(.easeOut(duration: 0.15), value: s.ready).animation(.easeOut(duration: 0.1), value: s.busy) }.buttonStyle(.plain).accessibilityLabel("찍기")
        Button { s.flip() } label: { Image(systemName: "arrow.triangle.2.circlepath").font(.system(size: 20, weight: .medium)).foregroundStyle(.white).frame(width: 52, height: 52).glass(Circle()) }.frame(maxWidth: .infinity, alignment: .trailing).accessibilityLabel("앞뒤 바꾸기") }.padding(.horizontal, 26).padding(.top, 4).padding(.bottom, 14) }

    private func script() async { // 시험용: 시뮬레이터에서 스스로 찍고 넘겨 본다
        guard s.demo.contains("-script") else { return }; var n = 0; while !s.ready, n < 240 { try? await Task.sleep(for: .milliseconds(150)); n += 1 }; print("준비", s.ready, n); try? await Task.sleep(for: .seconds(2.5)); s.shutter(); if s.demo.contains("-stay") { return }; try? await Task.sleep(for: .seconds(4)); viewer = true; s.cam.stop() }
}
struct Thirds: Shape { func path(in r: CGRect) -> Path { var p = Path(); for k in [1.0 / 3, 2.0 / 3] { p.move(to: CGPoint(x: r.width * k, y: 0)); p.addLine(to: CGPoint(x: r.width * k, y: r.height)); p.move(to: CGPoint(x: 0, y: r.height * k)); p.addLine(to: CGPoint(x: r.width, y: r.height * k)) }; return p } }
struct HardwareShutter: ViewModifier { let f: () -> Void; func body(content: Content) -> some View { if #available(iOS 18.0, *) { content.onCameraCaptureEvent { e in if e.phase == .ended { f() } } } else { content } } } // 음량 단추·카메라 컨트롤로도 찍는다

/// 카메라 위에 그리는 안내
struct GuideLayer: View { @ObservedObject var overlay: Overlay; let square: Square?; @ObservedObject var studio: Studio; @State private var show = 0.0
    var body: some View { TimelineView(.animation) { tl in Canvas { c, size in draw(&c, size, tl.date) } }.allowsHitTesting(false) }
    private func draw(_ c: inout GraphicsContext, _ size: CGSize, _ now: Date) {
        let o = overlay.out, base = size; var W = size.width, H = size.height; focus(&c, base, now); if o.spin != 0 { c.translateBy(x: W / 2, y: H / 2); c.rotate(by: .degrees(-Double(o.spin))); swap(&W, &H); c.translateBy(x: -W / 2, y: -H / 2) }
        level(&c, W, H, o); guard let f = o.frame else { return }; let w = f.w * W, h = w / o.ar, X = f.x * W, Y = f.y * W, whole = w > W * 0.985, color: Color = o.ready || o.matched && o.stage == .place ? gold : .white
        var g = c; g.addFilter(.shadow(color: .black.opacity(0.45), radius: 2)); let rot = CGAffineTransform(translationX: X, y: Y).rotated(by: f.turn), rect = Path(CGRect(x: -w / 2, y: -h / 2, width: w, height: h)).applying(rot)
        if !whole { var dim = Path(CGRect(x: -2, y: -2, width: W + 4, height: H + 4)); dim.addPath(rect); c.fill(dim, with: .color(.black.opacity(0.3)), style: FillStyle(eoFill: true)); g.stroke(rect, with: .color(color), lineWidth: 1.2) }
        func P(_ x: Double, _ y: Double) -> CGPoint { CGPoint(x: (x - 0.5) * w, y: (y - 0.5) * h).applying(rot) }
        if o.stage == .aim { rules(&g, o.kind, P, 0.4, [], o.eye); let cx = W / 2, cy = H / 2, m = 24.0; cross(&g, CGPoint(x: cx, y: cy), 13, 0, .white, 1.3)
            if X > m, Y > m, X < W - m, Y < H - m { cross(&g, CGPoint(x: X, y: Y), 17, f.turn, gold, 2) } else { let q = min((cx - m) / max(1e-6, abs(X - cx)), (cy - m) / max(1e-6, abs(Y - cy))); var a = Path(); a.move(to: CGPoint(x: -6, y: -10)); a.addLine(to: CGPoint(x: 5, y: 0)); a.addLine(to: CGPoint(x: -6, y: 10)); g.stroke(a.applying(CGAffineTransform(translationX: cx + (X - cx) * q, y: cy + (Y - cy) * q).rotated(by: atan2(Y - cy, X - cx))), with: .color(gold), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round)) }; return }
        // 배치: 어디에 두면 좋은지
        rules(&g, o.kind, P, o.ready ? 0.5 : 0.75, o.places, o.eye)
        for p in o.places { let need = !p.way.isEmpty, t = p.to, r = Path(roundedRect: CGRect(x: (t.x1 - 0.5) * w, y: (t.y1 - 0.5) * h, width: t.w * w, height: t.h * h), cornerRadius: 9).applying(rot); g.stroke(r, with: .color(gold), style: StrokeStyle(lineWidth: need ? 2 : 1.4, dash: need ? [7, 5] : []))
            let tag = c.resolve(Text(p.name).font(.system(size: 12, weight: .semibold)).foregroundStyle(.black)), z = tag.measure(in: CGSize(width: 200, height: 30)), at = P(t.x1, t.y1), small = t.h * h < 96, b = CGRect(x: clamp(at.x + (small ? 0 : 6), 4, W - z.width - 16), y: max(4, small ? at.y - z.height - 9 : at.y + 6), width: z.width + 12, height: z.height + 5); c.fill(Path(roundedRect: b, cornerRadius: 6), with: .color(gold)); c.draw(tag, at: CGPoint(x: b.midX, y: b.midY))
            if need { let a = P(p.now.cx, p.now.cy), e = P(t.cx, t.cy), d = hypot(e.x - a.x, e.y - a.y); if d > 22 { let u = CGPoint(x: (e.x - a.x) / d, y: (e.y - a.y) / d), k = 0.5 + 0.5 * sin(now.timeIntervalSinceReferenceDate * 3), s = CGPoint(x: a.x + u.x * 4 * k, y: a.y + u.y * 4 * k); var q = Path(); q.move(to: s); q.addLine(to: e); q.move(to: CGPoint(x: e.x - u.x * 10 - u.y * 6, y: e.y - u.y * 10 + u.x * 6)); q.addLine(to: e); q.addLine(to: CGPoint(x: e.x - u.x * 10 + u.y * 6, y: e.y - u.y * 10 - u.x * 6)); g.stroke(q, with: .color(.white), style: StrokeStyle(lineWidth: 2.4, lineCap: .round, lineJoin: .round)) } } }
        if o.ready, whole { g.stroke(Path(CGRect(x: 1, y: 1, width: W - 2, height: H - 2)), with: .color(gold), lineWidth: 2) }
    }
    private func cross(_ g: inout GraphicsContext, _ p: CGPoint, _ r: Double, _ a: Double, _ c: Color, _ w: Double) { var q = Path(); q.move(to: CGPoint(x: -r, y: 0)); q.addLine(to: CGPoint(x: r, y: 0)); q.move(to: CGPoint(x: 0, y: -r)); q.addLine(to: CGPoint(x: 0, y: r)); g.stroke(q.applying(CGAffineTransform(translationX: p.x, y: p.y).rotated(by: a)), with: .color(c), lineWidth: w) }
    private func rules(_ g: inout GraphicsContext, _ k: Kind?, _ P: (Double, Double) -> CGPoint, _ a: Double, _ places: [Coach.Place] = [], _ eye: Double? = nil) { // 구도 선
        guard let k else { return }; var q = Path(); func L(_ x: Double, _ y: Double, _ u: Double, _ v: Double) { q.move(to: P(x, y)); q.addLine(to: P(u, v)) }
        switch k { case .thirds: for t in [1.0 / 3, 2.0 / 3] { L(t, 0, t, 1); if eye == nil { L(0, t, 1, t) } }; if let eye { L(0, eye, 1, eye) }; case .symmetry: L(0.5, 0, 0.5, 1); case .center: let y = eye ?? 0.5; L(0.5, 0, 0.5, 1); L(0, y, 1, y); case .down: L(0, 0, 1, 1); case .up: L(0, 1, 1, 0)
        case .triangle: let t = places.min { $0.to.y1 < $1.to.y1 }?.to, x = t?.cx ?? 0.5, y = clamp((t?.y1 ?? 0.16) - 0.02, 0.03, 0.4); q.move(to: P(x, y)); q.addLine(to: P(0.98, 0.98)); q.addLine(to: P(0.02, 0.98)); q.closeSubpath() }
        g.stroke(q, with: .color(.white.opacity(a)), lineWidth: k == .thirds ? 0.8 : 1.5) }
    private func level(_ c: inout GraphicsContext, _ W: Double, _ H: Double, _ o: Guide.Out) { // 수평. 기울었을 때만
        guard let p = o.pose, o.stage != .aim, abs(p.down) < 60 else { return }; let r = (p.roll - Double(o.spin) + 540).truncatingRemainder(dividingBy: 360) - 180, l = abs(r); if l < 0.8 || l > 11 { return }; let a = clamp((l - 0.8) / 0.8, 0, 1) * 0.9; var q = Path(); q.move(to: CGPoint(x: -92, y: 0)); q.addLine(to: CGPoint(x: -62, y: 0)); q.move(to: CGPoint(x: 62, y: 0)); q.addLine(to: CGPoint(x: 92, y: 0)); var t = Path(); t.move(to: CGPoint(x: -54, y: 0)); t.addLine(to: CGPoint(x: 54, y: 0)); let m = CGAffineTransform(translationX: W / 2, y: H / 2); c.stroke(q.applying(m), with: .color(.white.opacity(a)), lineWidth: 1.3); c.stroke(t.applying(m.rotated(by: -r * .pi / 180)), with: .color(gold.opacity(a)), lineWidth: 1.3) }
    private func focus(_ c: inout GraphicsContext, _ size: CGSize, _ now: Date) { // 초점 네모와 밝기 해
        let W = size.width, o = overlay.out; if let q = square { let age = now.timeIntervalSince(q.born), life = q.user ? 4.0 : 1.3; if age < life || studio.locked && q.user { let k = 1 + 0.4 * pow(max(0, 1 - age / 0.2), 2), a = studio.locked && q.user ? 0.9 : clamp((life - age) / 0.5, 0, 1) * (age > 0.2 && age < 0.5 ? 0.55 + 0.45 * cos((age - 0.2) / 0.3 * .pi * 4) : 1); box(&c, CGPoint(x: q.at.x * W, y: q.at.y * W), q.size * W * k, gold.opacity(a)); if q.user { sun(&c, CGPoint(x: q.at.x * W, y: q.at.y * W), q.size * W, W, a) }; return } }
        if o.seeking, let p = o.spot, o.spin == 0 { box(&c, CGPoint(x: p.x * W, y: p.y * W), (0.2 + 0.012 * sin(now.timeIntervalSinceReferenceDate * 6)) * W, .white.opacity(0.85)) } }
    private func box(_ c: inout GraphicsContext, _ p: CGPoint, _ s: Double, _ color: Color) { let h = s / 2, n = s * 0.09; var q = Path(CGRect(x: p.x - h, y: p.y - h, width: s, height: s)); for (u, v) in [(0.0, -1.0), (0, 1), (-1, 0), (1, 0)] { q.move(to: CGPoint(x: p.x + u * h, y: p.y + v * h)); q.addLine(to: CGPoint(x: p.x + u * (h - n), y: p.y + v * (h - n))) }; c.stroke(q, with: .color(color), lineWidth: 1.3) }
    private func sun(_ c: inout GraphicsContext, _ p: CGPoint, _ s: Double, _ W: Double, _ a: Double) { let x = p.x + (p.x + s / 2 + 34 < W ? s / 2 + 20 : -s / 2 - 20), y = p.y - studio.bias / 2 * s * 0.62, i = c.resolve(Image(systemName: "sun.max.fill")); if abs(studio.bias) > 0.02 { var l = Path(); l.move(to: CGPoint(x: x, y: p.y - s * 0.72)); l.addLine(to: CGPoint(x: x, y: y - 13)); l.move(to: CGPoint(x: x, y: y + 13)); l.addLine(to: CGPoint(x: x, y: p.y + s * 0.72)); c.stroke(l, with: .color(gold.opacity(a * 0.9)), lineWidth: 1) }; var k = c; k.opacity = a; var j = i; j.shading = .color(gold); k.draw(j, in: CGRect(x: x - 11, y: y - 11, width: 22, height: 22)) }
}
