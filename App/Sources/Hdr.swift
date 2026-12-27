import CoreImage
import ImageIO

/// 아이폰 사진에는 밝은 곳을 더 밝게 보여 주는 지도(HDR)가 따로 들어 있다. 색을 입히거나 잘라도 이 지도를 같이 옮겨야 기본 카메라 사진처럼 빛난다
enum Hdr {
    static let quality = CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String)
    static func map(_ url: URL) -> CIImage? { CIImage(contentsOf: url, options: [.auxiliaryHDRGainMap: true, .applyOrientationProperty: true]) }
    static func write(_ image: CIImage, map: CIImage?, _ ctx: CIContext, _ q: Double = 0.94) -> Data? {
        var p = image.properties; p[kCGImagePropertyOrientation as String] = 1; if var t = p[kCGImagePropertyTIFFDictionary as String] as? [String: Any] { t[kCGImagePropertyTIFFOrientation as String] = 1; p[kCGImagePropertyTIFFDictionary as String] = t }
        let p3 = CGColorSpace(name: CGColorSpace.displayP3)!, out = image.settingProperties(p); var o: [CIImageRepresentationOption: Any] = [quality: q]; if let map { o[.hdrGainMapImage] = map }
        return ctx.heifRepresentation(of: out, format: .RGBA8, colorSpace: p3, options: o)
    }
}
