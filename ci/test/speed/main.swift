// 색감 입히는 데 걸리는 시간을 단계별로
import CoreImage
import Foundation
import ImageIO
let ctx = CIContext(options: [.workingFormat: CIFormat.RGBAh, .cacheIntermediates: false]), u = URL(fileURLWithPath: CommandLine.arguments[1]); func ms(_ t: Date) -> String { String(format: "%.0fms", Date().timeIntervalSince(t) * 1000) }
for side in [360, 1600, 4032] { var t = Date(); let c = CGImageSourceCreateThumbnailAtIndex(CGImageSourceCreateWithURL(u as CFURL, nil)!, 0, [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: side] as CFDictionary)!, i = CIImage(cgImage: c); print("== \(side)", c.width, c.height, "열기", ms(t))
    for k in Style.allCases { t = Date(); let lut = Looks.bake(k, Tone(expo: 0.1), 33), b = ms(t); t = Date(); let o = Looks.dress(i, Edit(look: k), Tone(expo: 0.1, dark: 0.2, light: 0.1)); _ = ctx.createCGImage(o, from: o.extent.integral, format: .RGBA8, colorSpace: Looks.p3)!; print(k.name, "표 \(b)(\(lut.count))", "전체 \(ms(t))") } }
