// HDR 지도가 색감·자르기 뒤에도 살아 있는지
import CoreImage
import Foundation
import ImageIO
let ctx = CIContext(options: [.workingFormat: CIFormat.RGBAh]), url = URL(fileURLWithPath: CommandLine.arguments[1])
func head(_ u: URL) -> String {
    guard let s = CGImageSourceCreateWithURL(u as CFURL, nil), let p = CGImageSourceCopyPropertiesAtIndex(s, 0, nil) as? [String: Any] else { return "못 읽음" }; let m = p["{MakerApple}"] as? [String: Any], a = CGImageSourceCopyAuxiliaryDataInfoAtIndex(s, 0, kCGImageAuxiliaryDataTypeHDRGainMap) != nil
    var iso = false; if #available(macOS 15.0, *) { iso = CGImageSourceCopyAuxiliaryDataInfoAtIndex(s, 0, kCGImageAuxiliaryDataTypeISOGainMap) != nil }
    var top: Float = 0; if let i = CIImage(contentsOf: u, options: [.expandToHDR: true]) { let r = i.applyingFilter("CIAreaMaximum", parameters: [kCIInputExtentKey: CIVector(cgRect: i.extent)]); var v = [Float](repeating: 0, count: 4); ctx.render(r, toBitmap: &v, rowBytes: 16, bounds: CGRect(x: 0, y: 0, width: 1, height: 1), format: .RGBAf, colorSpace: CGColorSpace(name: CGColorSpace.extendedLinearDisplayP3)!); top = max(v[0], v[1], v[2]) }
    return "지도 \(a) ISO지도 \(iso) 33=\(m?["33"] ?? "-") 48=\(m?["48"] ?? "-") 가장 밝은 값 \(top) 크기 \(p["PixelWidth"] ?? 0)x\(p["PixelHeight"] ?? 0) 방향 \(p["Orientation"] ?? 0)" }
print("원래:", head(url)); let i = CIImage(contentsOf: url, options: [.applyOrientationProperty: true])!, g = Hdr.map(url); print("그림", i.extent, "지도", g.map { "\($0.extent)" } ?? "없음")
func cut(_ i: CIImage) -> CIImage { let e = i.extent; return i.cropped(to: CGRect(x: e.width * 0.1, y: e.height * 0.1, width: e.width * 0.8, height: e.height * 0.6)).transformed(by: CGAffineTransform(translationX: -e.width * 0.1, y: -e.height * 0.1)) }
let d = Hdr.write(cut(i.applyingFilter("CIColorControls", parameters: [kCIInputSaturationKey: 0.8])), map: g.map(cut), ctx)!, u = URL(fileURLWithPath: "/tmp/hdr-out.heic"); try! d.write(to: u); print("색+자르기:", head(u)); let n = Hdr.write(cut(i), map: nil, ctx)!; try! n.write(to: u); print("지도 없이:", head(u))
