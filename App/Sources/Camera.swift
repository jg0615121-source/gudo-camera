import AVFoundation
import CoreImage
import UIKit

enum CameraState { case off, running, denied, missing }
struct Captured { var data: Data; var ext: String; var meta: [String: Any]; var iso: Double, time: Double, size: CGSize; var proxy = false } // proxy: 마무리 처리를 사진 앱이 이어서 하는 사진

/// 폰 카메라. 렌즈 전환, 초점·노출, 최고 화질 촬영
class Camera: NSObject {
    let session = AVCaptureSession(); let preview = AVCaptureVideoPreviewLayer()
    fileprivate let queue = DispatchQueue(label: "camera.session"); let frames = DispatchQueue(label: "camera.frames", qos: .userInteractive)
    private let photoOut = AVCapturePhotoOutput(), videoOut = AVCaptureVideoDataOutput()
    private var device: AVCaptureDevice?, input: AVCaptureDeviceInput?, rotation: AVCaptureDevice.RotationCoordinator?, watching: [NSKeyValueObservation] = [], jobs: [Int64: Shutter] = [:], userFocus = false
    fileprivate(set) var front = false, mult: CGFloat = 1, steps: [CGFloat] = [1], range: ClosedRange<CGFloat> = 1...5
    var onFrame: ((CVPixelBuffer) -> Void)?, onFocus: ((Bool) -> Void)?, onZoom: ((CGFloat) -> Void)?
    var isDemo: Bool { false }
    override init() { super.init(); preview.session = session; preview.videoGravity = .resizeAspectFill
        for n in [AVCaptureSession.runtimeErrorNotification, AVCaptureSession.interruptionEndedNotification] { alarms.append(NotificationCenter.default.addObserver(forName: n, object: session, queue: nil) { [weak self] m in Log.add("카메라 다시 \(m.name.rawValue) \(String(describing: m.userInfo?[AVCaptureSessionErrorKey]))"); self?.wake() }) } } // 전화나 오류로 멈추면 다시 켠다
    private var alarms: [NSObjectProtocol] = [], wanted = false
    private func wake() { queue.asyncAfter(deadline: .now() + 0.3) { [self] in if wanted, device != nil, !session.isRunning { session.startRunning() } } }

    func start(front: Bool, done: @escaping (CameraState) -> Void) {
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .notDetermined: AVCaptureDevice.requestAccess(for: .video) { ok in if ok { self.open(front, done) } else { DispatchQueue.main.async { done(.denied) } } }
        case .authorized: open(front, done)
        default: done(.denied)
        }
    }
    private func open(_ front: Bool, _ done: @escaping (CameraState) -> Void) {
        queue.async { [self] in
            func end(_ s: CameraState) { DispatchQueue.main.async { done(s) } }
            let types: [AVCaptureDevice.DeviceType] = front ? [.builtInTrueDepthCamera, .builtInWideAngleCamera] : [.builtInTripleCamera, .builtInDualWideCamera, .builtInDualCamera, .builtInWideAngleCamera]
            let found = AVCaptureDevice.DiscoverySession(deviceTypes: types, mediaType: .video, position: front ? .front : .back).devices
            guard let d = types.compactMap({ t in found.first { $0.deviceType == t } }).first, let i = try? AVCaptureDeviceInput(device: d) else { return end(.missing) }
            session.beginConfiguration(); session.sessionPreset = .photo; if let input { session.removeInput(input) }
            guard session.canAddInput(i) else { session.commitConfiguration(); return end(.missing) }; session.addInput(i); input = i; device = d; self.front = front
            if !session.outputs.contains(photoOut), session.canAddOutput(photoOut) { session.addOutput(photoOut) }
            if !session.outputs.contains(videoOut), session.canAddOutput(videoOut) { videoOut.alwaysDiscardsLateVideoFrames = true; videoOut.videoSettings = [kCVPixelBufferPixelFormatTypeKey as String: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange]; videoOut.setSampleBufferDelegate(self, queue: frames); session.addOutput(videoOut) }
            photoOut.maxPhotoQualityPrioritization = .quality; defer24()
            if photoOut.isResponsiveCaptureSupported { photoOut.isResponsiveCaptureEnabled = true }
            if let c = videoOut.connection(with: .video) { if c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }; if c.isVideoMirroringSupported { c.automaticallyAdjustsVideoMirroring = false; c.isVideoMirrored = front } }
            session.commitConfiguration()
            if let best = d.activeFormat.supportedMaxPhotoDimensions.filter({ Int($0.width) * Int($0.height) <= 26_000_000 }).max(by: { $0.width * $0.height < $1.width * $1.height }) { photoOut.maxPhotoDimensions = best } // 2400만 화소가 되는 폰은 2400만으로
            Log.add("카메라 \(d.localizedName) 사진 \(photoOut.maxPhotoDimensions.width)x\(photoOut.maxPhotoDimensions.height) 이어처리 \(photoOut.isAutoDeferredPhotoDeliveryEnabled) 연속 \(photoOut.isResponsiveCaptureEnabled)")
            lenses(d); tune(d) { $0.isSubjectAreaChangeMonitoringEnabled = true; if $0.isLowLightBoostSupported { $0.automaticallyEnablesLowLightBoostWhenAvailable = true } }; set(1); watch(d)
            wanted = true; if !session.isRunning { session.startRunning() }
            DispatchQueue.main.async { [self] in rotation = AVCaptureDevice.RotationCoordinator(device: d, previewLayer: preview); if let c = preview.connection, c.isVideoRotationAngleSupported(90) { c.videoRotationAngle = 90 }; done(.running) }
        }
    }
    /// 원본으로 찍을 때만 켠다. 2400만 화소는 애플이 이 길로만 내준다. 색감을 입힐 때는 완성된 사진이 바로 있어야 해서 끈다
    var original = true { didSet { if original != oldValue { queue.async { [self] in guard photoOut.isAutoDeferredPhotoDeliverySupported, photoOut.isAutoDeferredPhotoDeliveryEnabled != original else { return }; session.beginConfiguration(); defer24(); session.commitConfiguration() } } } }
    private func defer24() { if photoOut.isAutoDeferredPhotoDeliverySupported { photoOut.isAutoDeferredPhotoDeliveryEnabled = original } }
    func stop() { queue.async { [self] in wanted = false; if session.isRunning { session.stopRunning() } } }
    func resume() { queue.async { [self] in wanted = true; if device != nil, !session.isRunning { session.startRunning() } } }

    private func lenses(_ d: AVCaptureDevice) { // 화면에 보일 배율: 렌즈가 바뀌는 곳과, 센서 가운데를 그대로 쓰는 2×
        let ultra = d.isVirtualDevice && d.constituentDevices.contains { $0.deviceType == .builtInUltraWideCamera }
        if #available(iOS 18.0, *) { mult = d.displayVideoZoomFactorMultiplier } else { mult = ultra ? 0.5 : 1 }
        var s: [CGFloat] = [d.minAvailableVideoZoomFactor * mult, 1] + d.virtualDeviceSwitchOverVideoZoomFactors.map { CGFloat(truncating: $0) * mult } + d.activeFormat.secondaryNativeResolutionZoomFactors.map { $0 * mult }
        s = s.map { ($0 * 10).rounded() / 10 }; var u: [CGFloat] = []; for z in s.sorted() where z >= 0.4 && z <= 10 && !u.contains(where: { abs($0 - z) < 0.15 }) { u.append(z) }; steps = front ? [1] : Array(u.prefix(5)); range = d.minAvailableVideoZoomFactor * mult...min(d.maxAvailableVideoZoomFactor * mult, max(5, (steps.last ?? 1) * 3))
    }
    private func tune(_ d: AVCaptureDevice, _ f: (AVCaptureDevice) -> Void) { do { try d.lockForConfiguration(); f(d); d.unlockForConfiguration() } catch { Log.add("카메라 설정 실패 \(error)") } }
    private func watch(_ d: AVCaptureDevice) {
        watching = [d.observe(\.isAdjustingFocus, options: [.initial, .new]) { [weak self] d, _ in self?.onFocus?(d.isAdjustingFocus) }, d.observe(\.videoZoomFactor, options: [.initial, .new]) { [weak self] d, _ in guard let self else { return }; self.onZoom?(d.videoZoomFactor * self.mult) }]
        NotificationCenter.default.removeObserver(self); NotificationCenter.default.addObserver(forName: AVCaptureDevice.subjectAreaDidChangeNotification, object: d, queue: nil) { [weak self] _ in guard let self, self.userFocus else { return }; self.focus(nil, user: false) }
    }
    private func set(_ z: CGFloat) { guard let d = device else { return }; tune(d) { $0.videoZoomFactor = clamp(z / mult, $0.minAvailableVideoZoomFactor, $0.maxAvailableVideoZoomFactor) } }
    func zoom(_ z: CGFloat, ramp: Bool) { queue.async { [self] in guard let d = device else { return }; let to = clamp(z, range.lowerBound, range.upperBound) / mult; tune(d) { if ramp { $0.ramp(toVideoZoomFactor: clamp(to, $0.minAvailableVideoZoomFactor, $0.maxAvailableVideoZoomFactor), withRate: 2.4) } else { $0.cancelVideoZoomRamp(); $0.videoZoomFactor = clamp(to, $0.minAvailableVideoZoomFactor, $0.maxAvailableVideoZoomFactor) } } } }
    /// at: 센서 좌표(0~1). nil이면 가운데 자동. user: 손가락으로 고른 자리
    func focus(_ at: CGPoint?, user: Bool, lock: Bool = false) {
        queue.async { [self] in guard let d = device else { return }; userFocus = user && !lock; let p = at ?? CGPoint(x: 0.5, y: 0.5)
            tune(d) { d in
                if d.isFocusPointOfInterestSupported { d.focusPointOfInterest = p }; let f: AVCaptureDevice.FocusMode = lock || user ? .autoFocus : .continuousAutoFocus; if d.isFocusModeSupported(f) { d.focusMode = f }
                if d.isExposurePointOfInterestSupported { d.exposurePointOfInterest = p }; let e: AVCaptureDevice.ExposureMode = lock ? .autoExpose : .continuousAutoExposure; if d.isExposureModeSupported(e) { d.exposureMode = e }
                d.isSubjectAreaChangeMonitoringEnabled = user && !lock; if !user { d.setExposureTargetBias(0) } }
        }
    }
    func bias(_ v: Float) { queue.async { [self] in guard let d = device else { return }; tune(d) { $0.setExposureTargetBias(clamp(v, $0.minExposureTargetBias, $0.maxExposureTargetBias)) } } }
    var near: Double? { guard let d = device?.activePrimaryConstituent ?? device, d.minimumFocusDistance > 0 else { return nil }; return Double(d.minimumFocusDistance) / 10 } // cm
    /// 화면의 점 → 센서 좌표. layer: 미리보기 층 안의 점
    func devicePoint(_ p: CGPoint) -> CGPoint { preview.captureDevicePointConverted(fromLayerPoint: p) }
    var hasFlash: Bool { device?.hasFlash ?? false }

    /// 여러 장을 겹쳐야 할 만큼 어두운지
    var dim: Bool { guard let d = device else { return false }; return d.iso > 1200 && d.exposureDuration.seconds > 0.02 }
    /// 어두운 곳: 셔터를 더 오래 열 수 있게 해 두고 같은 장면을 n장
    func burst(_ n: Int, still: Bool, mirror: Bool, blink: @escaping () -> Void, step: @escaping (Int) -> Void, done: @escaping ([Captured]) -> Void) {
        slow(still ? 3 : 8); var got: [Captured] = []
        func next(_ i: Int) { if i == n { slow(nil); return done(got) }; step(i); capture(flash: .off, mirror: mirror, quality: .balanced, blink: { if i == 0 { blink() } }) { c in if let c { got.append(c) }; next(i + 1) } }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.4) { next(0) }
    }
    func slow(_ fps: Int32?) { queue.async { [self] in guard let d = device else { return }; tune(d) { d in guard let fps, let most = d.activeFormat.videoSupportedFrameRateRanges.map(\.maxFrameDuration).max(by: { $0 < $1 }) else { d.activeVideoMaxFrameDuration = .invalid; return }; d.activeVideoMaxFrameDuration = min(CMTime(value: 1, timescale: fps), most) } } }

    func capture(flash: AVCaptureDevice.FlashMode, mirror: Bool, quality: AVCapturePhotoOutput.QualityPrioritization = .quality, blink: @escaping () -> Void, done: @escaping (Captured?) -> Void) {
        let angle = rotation?.videoRotationAngleForHorizonLevelCapture ?? 90
        queue.async { [self] in
            guard session.isRunning, let c = photoOut.connection(with: .video) else { return DispatchQueue.main.async { done(nil) } }
            if c.isVideoRotationAngleSupported(angle) { c.videoRotationAngle = angle }; if c.isVideoMirroringSupported { c.automaticallyAdjustsVideoMirroring = false; c.isVideoMirrored = front && mirror }
            let s = photoOut.availablePhotoCodecTypes.contains(.hevc) ? AVCapturePhotoSettings(format: [AVVideoCodecKey: AVVideoCodecType.hevc]) : AVCapturePhotoSettings()
            s.photoQualityPrioritization = quality; s.maxPhotoDimensions = photoOut.maxPhotoDimensions; if photoOut.supportedFlashModes.contains(flash) { s.flashMode = flash }
            let id = s.uniqueID; jobs[id] = Shutter(blink: { DispatchQueue.main.async(execute: blink) }) { [weak self] r in self?.queue.async { self?.jobs[id] = nil }; DispatchQueue.main.async { done(r) } }; photoOut.capturePhoto(with: s, delegate: jobs[id]!)
        }
    }
}
extension Camera: AVCaptureVideoDataOutputSampleBufferDelegate { func captureOutput(_ o: AVCaptureOutput, didOutput b: CMSampleBuffer, from c: AVCaptureConnection) { if let p = CMSampleBufferGetImageBuffer(b) { onFrame?(p) } } }
private final class Shutter: NSObject, AVCapturePhotoCaptureDelegate {
    let blink: () -> Void, done: (Captured?) -> Void; var got: Captured?
    init(blink: @escaping () -> Void, done: @escaping (Captured?) -> Void) { self.blink = blink; self.done = done }
    func photoOutput(_ o: AVCapturePhotoOutput, willCapturePhotoFor s: AVCaptureResolvedPhotoSettings) { blink() }
    func photoOutput(_ o: AVCapturePhotoOutput, didFinishProcessingPhoto p: AVCapturePhoto, error: Error?) { if error == nil { take(p, false) } else { Log.add("촬영 실패 \(String(describing: error))") } }
    func photoOutput(_ o: AVCapturePhotoOutput, didFinishCapturingDeferredPhotoProxy p: AVCaptureDeferredPhotoProxy?, error: Error?) { if error == nil, let p { take(p, true) } else { Log.add("촬영 실패 \(String(describing: error))") } }
    private func take(_ p: AVCapturePhoto, _ proxy: Bool) {
        guard let d = p.fileDataRepresentation() else { return }; let ex = p.metadata[kCGImagePropertyExifDictionary as String] as? [String: Any], iso = (ex?[kCGImagePropertyExifISOSpeedRatings as String] as? [NSNumber])?.first?.doubleValue ?? 0, t = (ex?[kCGImagePropertyExifExposureTime as String] as? NSNumber)?.doubleValue ?? 0, z = p.resolvedSettings.photoDimensions
        Log.add("찍음 \(z.width)x\(z.height) \(d.count / 1000)KB ISO \(Int(iso)) \(t)초 이어처리 \(proxy)"); got = Captured(data: d, ext: p.resolvedSettings.photoDimensions.width > 0 && d.starts(with: [0xff, 0xd8]) ? "jpg" : "heic", meta: p.metadata, iso: iso, time: t, size: CGSize(width: Int(z.width), height: Int(z.height)), proxy: proxy)
    }
    func photoOutput(_ o: AVCapturePhotoOutput, didFinishCaptureFor s: AVCaptureResolvedPhotoSettings, error: Error?) { done(got) }
}

#if targetEnvironment(simulator)
/// 시뮬레이터에는 카메라가 없어 사진 한 장을 움직여 가며 흉내 낸다. 안내대로 움직이는 사람까지
final class DemoCamera: Camera {
    private let ctx = CIContext(options: [.cacheIntermediates: false]); private var photo: CIImage?, timer: DispatchSourceTimer?, pool: CVPixelBufferPool?
    var x = 0.5, y = 0.5, w = 0.72, z: CGFloat = 1, target: CGFloat = 1, blur = 0.0, roll = 0.0, vx = 0.0, vy = 0.0; private var t = 0.0
    var follow: (() -> (Double, Double)?)?, arrange: (() -> [(at: Spot, by: Spot)])?
    struct Item { var pic: CIImage, x: Double, y: Double, w: Double }; private var items: [Item] = [] // 상판 위의 물건들
    override var isDemo: Bool { true }
    override init() { super.init(); let a = ProcessInfo.processInfo.arguments; func v(_ k: String, _ d: Double) -> Double { a.firstIndex(of: "-" + k).flatMap { a.count > $0 + 1 ? Double(a[$0 + 1]) : nil } ?? d }
        x = v("x", 0.5); y = v("y", 0.5); w = v("w", 0.72); roll = v("turn", 0) * .pi / 180; blur = v("blur", 0); let n = a.firstIndex(of: "-photo").map { a[$0 + 1] } ?? "coffee"; if let u = Bundle.main.url(forResource: n, withExtension: "jpg") { photo = CIImage(contentsOf: u) }
        if n == "table", let k = a.firstIndex(of: "-items") { for q in a[k + 1].split(separator: ";") { let p = q.split(separator: ","); if let u = Bundle.main.url(forResource: String(p[0]), withExtension: "png"), let i = CIImage(contentsOf: u) { items.append(Item(pic: i, x: Double(p[1])!, y: Double(p[2])!, w: Double(p[3])!)) } } } }
    override func start(front: Bool, done: @escaping (CameraState) -> Void) {
        self.front = front; mult = 0.5; steps = front ? [1] : [0.5, 1, 2, 5]; range = 0.5...10; guard photo != nil else { return done(.missing) }
        CVPixelBufferPoolCreate(nil, nil, [kCVPixelBufferPixelFormatTypeKey: kCVPixelFormatType_420YpCbCr8BiPlanarFullRange, kCVPixelBufferWidthKey: 1080, kCVPixelBufferHeightKey: 1440, kCVPixelBufferIOSurfacePropertiesKey: [:] as [String: Any]] as CFDictionary, &pool)
        timer?.cancel(); let s = DispatchSource.makeTimerSource(queue: frames); s.schedule(deadline: .now(), repeating: 1 / 30.0); s.setEventHandler { [weak self] in self?.tick() }; s.resume(); timer = s; onZoom?(1); onFocus?(false); done(.running)
    }
    private var asleep = false, lastTick = 0.0
    override func stop() { if !asleep { asleep = true; timer?.suspend() } }; override func resume() { if asleep { asleep = false; timer?.resume() } }
    private func scene() -> CIImage? { // 상판 위에 물건을 올린다
        guard var p = photo else { return nil }; let e = p.extent
        for q in items { let s = CGFloat(q.w) / q.pic.extent.width, h = q.pic.extent.height * s, at = CGAffineTransform(translationX: CGFloat(q.x - q.w / 2), y: e.height - CGFloat(q.y) - h / 2); p = q.pic.transformed(by: CGAffineTransform(scaleX: s, y: s)).transformed(by: at).composited(over: p) }
        return p
    }
    private func view(_ W: CGFloat, _ H: CGFloat) -> CIImage? {
        guard let p = scene(), let e = photo?.extent else { return nil }; let k = W / (e.width * CGFloat(w) / z), sx: Double = sin(t * 1.7) * 0.0016, sy: Double = sin(t * 2.3 + 1) * 0.0016, cx = CGFloat(x + sx) * e.width, cy = CGFloat(1 - y + sy) * e.height
        var i = p.clampedToExtent().transformed(by: CGAffineTransform(translationX: -cx, y: -cy)); i = i.transformed(by: CGAffineTransform(rotationAngle: CGFloat(roll))); i = i.transformed(by: CGAffineTransform(scaleX: k, y: k)); i = i.transformed(by: CGAffineTransform(translationX: W / 2, y: H / 2))
        if blur > 0.2 { i = i.applyingGaussianBlur(sigma: blur * Double(W) / 1080) }; return i.cropped(to: CGRect(x: 0, y: 0, width: W, height: H))
    }
    private func tick() {
        let now = CACurrentMediaTime(), dt = clamp(now - lastTick, 0.01, 0.25); lastTick = now; t += dt; let slide = 1 - exp(-dt * 2.2); let e = photo?.extent ?? .zero, across: Double = Double(e.width) * w / Double(z), high: Double = Double(e.height)
        if let f = follow?() { vx += (f.0 - vx) * slide; vy += (f.1 - vy) * slide } else { vx *= 0.8; vy *= 0.8 }
        x += vx * across * slide * 0.8 / Double(e.width); y += vy * across * slide * 0.8 / high
        for m in arrange?() ?? [] { // 사람이 물건을 옮긴다
            let px: Double = x * Double(e.width) + (m.at.x - 0.5) * across, py: Double = y * high + (m.at.y - 0.5 / 0.75) * across; var near = -1, best = 1e9
            for i in items.indices { let d = hypot(items[i].x - px, items[i].y - py); if d < best { best = d; near = i } }
            if near >= 0 { items[near].x += m.by.x * across * slide * 0.2; items[near].y += m.by.y * across * slide * 0.2 }
        }
        if abs(target - z) > 0.002 { z += (target - z) * 0.18; onZoom?(z) }
        var b: CVPixelBuffer?; guard let pool, CVPixelBufferPoolCreatePixelBuffer(nil, pool, &b) == kCVReturnSuccess, let b, let i = view(1080, 1440) else { return }; ctx.render(i, to: b, bounds: CGRect(x: 0, y: 0, width: 1080, height: 1440), colorSpace: Looks.srgb); onFrame?(b)
    }
    override func zoom(_ v: CGFloat, ramp: Bool) { frames.async { [self] in target = clamp(v, 0.5, 10); if !ramp { z = target; onZoom?(z) } } }
    override func focus(_ at: CGPoint?, user: Bool, lock: Bool = false) { onFocus?(true); frames.asyncAfter(deadline: .now() + 0.35) { [self] in onFocus?(false) } }
    override func bias(_ v: Float) {}; override var near: Double? { 20 }; override func devicePoint(_ p: CGPoint) -> CGPoint { .zero }; override var hasFlash: Bool { true }; override var dim: Bool { ProcessInfo.processInfo.arguments.contains("-dim") }; override func slow(_ fps: Int32?) {}
    override func capture(flash: AVCaptureDevice.FlashMode, mirror: Bool, quality: AVCapturePhotoOutput.QualityPrioritization, blink: @escaping () -> Void, done: @escaping (Captured?) -> Void) { blink(); frames.async { [self] in let small = ProcessInfo.processInfo.arguments.contains("-small"), W: CGFloat = small ? 756 : 3024; guard let i = view(W, W / 0.75), let d = ctx.jpegRepresentation(of: i, colorSpace: Looks.srgb, options: [:]) else { return DispatchQueue.main.async { done(nil) } }; let c = Captured(data: d, ext: "jpg", meta: [:], iso: 80, time: 1 / 120, size: CGSize(width: W, height: W / 0.75)); DispatchQueue.main.asyncAfter(deadline: .now() + 0.25) { done(c) } } }
}
#endif
