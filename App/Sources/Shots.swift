import SwiftUI
import CoreImage
import Photos
import ImageIO
import UniformTypeIdentifiers

struct Shot: Codable, Identifiable, Equatable { var id: Int, ext: String, edit: Edit, box: Box?, kind: String, iso = 0.0, time = 0.0, w = 0, h = 0, saved = false, blurred = false, proxy = false, asset: String? = nil }

/// 찍은 사진. 원본은 앱 안에 두고, 색감을 입힌 결과를 사진 앱에 저장한다
@MainActor final class Shots: ObservableObject {
    static let shared = Shots(); @Published var list: [Shot] = []; @Published var thumbs: [Int: UIImage] = [:]; @Published var working = 0
    nonisolated static let dir: URL = { let u = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("shots"); try? FileManager.default.createDirectory(at: u, withIntermediateDirectories: true); return u }()
    nonisolated static let ctx = CIContext(options: [.workingFormat: CIFormat.RGBAh, .cacheIntermediates: false]); nonisolated static let line = DispatchQueue(label: "develop", qos: .userInitiated)
    nonisolated static func file(_ s: Shot) -> URL { dir.appendingPathComponent("\(s.id).\(s.ext)") }
    init() { if let d = try? Data(contentsOf: Shots.dir.appendingPathComponent("list.json")), let l = try? JSONDecoder().decode([Shot].self, from: d) { list = l.filter { FileManager.default.fileExists(atPath: Shots.file($0).path) } }; for s in list.prefix(60) { if let i = UIImage(contentsOfFile: Shots.dir.appendingPathComponent("\(s.id).thumb").path) { thumbs[s.id] = i } } }
    private func keep() { if let d = try? JSONEncoder().encode(list) { try? d.write(to: Shots.dir.appendingPathComponent("list.json")) } }

    func add(_ c: Captured, edit: Edit, main: Thing?, blurred: Bool, save: Bool) {
        var s = Shot(id: Int(Date().timeIntervalSince1970 * 1000), ext: c.ext, edit: edit, box: main?.face?.box ?? main?.box, kind: main?.kind ?? "", iso: c.iso, time: c.time, w: Int(c.size.width), h: Int(c.size.height)); s.blurred = blurred; s.proxy = c.proxy; try? c.data.write(to: Shots.file(s)); list.insert(s, at: 0); keep(); if list.count > 60 { for old in list.suffix(from: 60) { try? FileManager.default.removeItem(at: Shots.file(old)); try? FileManager.default.removeItem(at: Shots.dir.appendingPathComponent("\(old.id).thumb")); thumbs[old.id] = nil }; list = Array(list.prefix(60)); keep() } // 앱에는 최근 60장만. 나머지는 사진 앱에 있다
        if save { self.save(s) } else { refreshThumb(s) }
    }
    func update(_ s: Shot) { if let i = list.firstIndex(where: { $0.id == s.id }) { list[i] = s; keep() } }
    func drop(_ s: Shot) { list.removeAll { $0.id == s.id }; thumbs[s.id] = nil; try? FileManager.default.removeItem(at: Shots.file(s)); try? FileManager.default.removeItem(at: Shots.dir.appendingPathComponent("\(s.id).thumb")); keep() }
    func refreshThumb(_ s: Shot) { Shots.line.async { if let i = Shots.look(s, 360) { try? i.jpegData(compressionQuality: 0.85)?.write(to: Shots.dir.appendingPathComponent("\(s.id).thumb")); DispatchQueue.main.async { self.thumbs[s.id] = i } } } }

    nonisolated static func tone(_ s: Shot, _ i: CIImage) -> Tone { let k = 256 / max(i.extent.width, i.extent.height), w = Int(i.extent.width * k), h = Int(i.extent.height * k); var d = [UInt8](repeating: 0, count: w * h * 4); ctx.render(i.transformed(by: CGAffineTransform(scaleX: k, y: k)), toBitmap: &d, rowBytes: w * 4, bounds: CGRect(x: 0, y: 0, width: w, height: h), format: .RGBA8, colorSpace: Looks.srgb); let a = Double(w) / Double(h), b = s.box.map { Box($0.x1, $0.y1 * a, $0.x2, $0.y2 * a) }; return Looks.auto(Pixels(w: w, h: h, d: d), subject: b, kind: s.kind == "person" ? "person" : ["cake", "dish", "fruit", "cup", "glass"].contains(s.kind) ? "food" : "") }
    nonisolated static func open(_ s: Shot, _ side: CGFloat? = nil) -> CIImage? { // side: 줄여서 열기
        if let side, let src = CGImageSourceCreateWithURL(file(s) as CFURL, nil), let c = CGImageSourceCreateThumbnailAtIndex(src, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: side] as CFDictionary) { return CIImage(cgImage: c) }
        return CIImage(contentsOf: file(s), options: [.applyOrientationProperty: true])
    }
    /// 자르기·수평
    nonisolated static func crop(_ i: CIImage, _ e: Edit) -> CIImage {
        let W = Double(i.extent.width), H = Double(i.extent.height); if e.ratio == nil, e.rot == 0, e.zoom == 1 { return i }
        var r = W / H; if let q = e.ratio { r = W < H || q >= 1 ? q : 1 / q } // 가로 사진이면 비율도 눕힌다
        let rad = e.rot * .pi / 180, c = abs(cos(rad)), s = abs(sin(rad)); var w = min(W, H * r), h = w / r; let k = min(1.0, W / (w * c + h * s), H / (w * s + h * c)); w *= k / e.zoom; h *= k / e.zoom
        let mx = max(0.0, (W - (w * c + h * s)) / 2), my = max(0.0, (H - (w * s + h * c)) / 2), x = clamp(e.dx * W, -mx, mx), y = clamp(e.dy * H, -my, my)
        let j = i.transformed(by: CGAffineTransform(translationX: CGFloat(-W / 2), y: CGFloat(-H / 2))).transformed(by: CGAffineTransform(rotationAngle: CGFloat(rad)))
        return j.cropped(to: CGRect(x: x - w / 2, y: y - h / 2, width: w, height: h)).transformed(by: CGAffineTransform(translationX: CGFloat(w / 2 - x), y: CGFloat(h / 2 - y)))
    }
    nonisolated static func look(_ s: Shot, _ side: CGFloat) -> UIImage? { let t = Date(); defer { Log.add(String(format: "그리기 %.0f %@ %.2f초", side, s.edit.look.rawValue, Date().timeIntervalSince(t))) }; guard let i = open(s, side) else { return nil }; let o = Looks.dress(crop(i, s.edit), s.edit, s.edit.look == .none ? Tone() : tone(s, i), fast: side < 500); return ctx.createCGImage(o, from: o.extent.integral, format: .RGBA8, colorSpace: Looks.p3).map { UIImage(cgImage: $0) } }
    nonisolated static func untouched(_ e: Edit) -> Bool { e.look == .none && e.hand == Hand() && e.ratio == nil && e.rot == 0 && e.zoom == 1 }
    /// 원래 크기로 만든 파일. 손대지 않았으면 찍힌 파일 그대로
    nonisolated static func export(_ s: Shot) -> (Data, String)? {
        guard let raw = try? Data(contentsOf: file(s)) else { return nil }; if untouched(s.edit) { return (raw, s.ext) }; guard let i = open(s) else { return nil }
        var o = Looks.dress(crop(i, s.edit), s.edit, s.edit.look == .none ? Tone() : tone(s, i)); var p = i.properties; p[kCGImagePropertyOrientation as String] = 1; if var t = p[kCGImagePropertyTIFFDictionary as String] as? [String: Any] { t[kCGImagePropertyTIFFOrientation as String] = 1; p[kCGImagePropertyTIFFDictionary as String] = t }; o = o.settingProperties(p)
        let q = CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String)
        if let d = ctx.heifRepresentation(of: o, format: .RGBA8, colorSpace: Looks.p3, options: [q: 0.94]) { return (d, "heic") }; return ctx.jpegRepresentation(of: o, colorSpace: Looks.p3, options: [q: 0.95]).map { ($0, "jpg") }
    }
    /// 원본으로 찍은 2400만 화소 사진은 사진 앱이 마무리한다. 색을 입히려면 마무리된 것을 받아 온다
    nonisolated static func finish(_ s: Shot, _ go: @escaping () -> Void) {
        guard s.proxy, !untouched(s.edit), let id = s.asset else { return go() }
        PHPhotoLibrary.requestAuthorization(for: .readWrite) { a in guard a == .authorized || a == .limited, let x = PHAsset.fetchAssets(withLocalIdentifiers: [id], options: nil).firstObject else { return go() }
            let o = PHImageRequestOptions(); o.isNetworkAccessAllowed = true; o.deliveryMode = .highQualityFormat; o.version = .original
            PHImageManager.default().requestImageDataAndOrientation(for: x, options: o) { d, _, _, _ in if let d { try? d.write(to: file(s)); DispatchQueue.main.async { if var n = shared.list.first(where: { $0.id == s.id }) { n.proxy = false; shared.update(n) } } }; go() } }
    }
    func save(_ s: Shot, done: ((Bool) -> Void)? = nil) {
        working += 1; Shots.finish(s) { Shots.line.async { let r = Shots.export(s); if let i = Shots.look(s, 360) { try? i.jpegData(compressionQuality: 0.85)?.write(to: Shots.dir.appendingPathComponent("\(s.id).thumb")); DispatchQueue.main.async { self.thumbs[s.id] = i } }
            guard let (d, ext) = r else { return DispatchQueue.main.async { self.working -= 1; done?(false) } }
            PHPhotoLibrary.requestAuthorization(for: .addOnly) { a in
                guard a == .authorized || a == .limited else { return DispatchQueue.main.async { self.working -= 1; done?(false) } }
                var made: String?; PHPhotoLibrary.shared().performChanges({ let q = PHAssetCreationRequest.forAsset(), o = PHAssetResourceCreationOptions(); if s.proxy, Shots.untouched(s.edit) { q.addResource(with: .photoProxy, data: d, options: nil) } else { o.uniformTypeIdentifier = ext == "heic" ? UTType.heic.identifier : UTType.jpeg.identifier; q.addResource(with: .photo, data: d, options: o) }; made = q.placeholderForCreatedAsset?.localIdentifier }) { ok, e in if let e { Log.add("저장 실패 \(e)") }
                    DispatchQueue.main.async { self.working -= 1; if ok, var n = self.list.first(where: { $0.id == s.id }) { n.saved = n.edit == s.edit; if Shots.untouched(s.edit) { n.asset = made }; self.update(n) }; done?(ok) } }
            } } }
    }
}
