import Foundation
import CoreGraphics

@inline(__always) func clamp<T: Comparable>(_ v: T, _ a: T, _ b: T) -> T { min(b, max(a, v)) }

/// 좌표는 모두 "보이는 화면 폭 = 1" 기준. x는 0~1, y는 0~세로/가로
struct Box: Equatable, Codable {
    var x1: Double, y1: Double, x2: Double, y2: Double
    var w: Double { x2 - x1 }
    var h: Double { y2 - y1 }
    var cx: Double { (x1 + x2) / 2 }
    var cy: Double { (y1 + y2) / 2 }
    var area: Double { max(0, w) * max(0, h) }
    init(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) { self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2 }
    func common(_ b: Box) -> Box { Box(max(x1, b.x1), max(y1, b.y1), min(x2, b.x2), min(y2, b.y2)) }
    func overlap(_ b: Box) -> Double { let c = common(b).area; let u = area + b.area - c; return u > 0 ? c / u : 0 }
    func holds(_ x: Double, _ y: Double) -> Bool { x > x1 && x < x2 && y > y1 && y < y2 }
    static func union(_ l: [Box]) -> Box { Box(l.map(\.x1).min()!, l.map(\.y1).min()!, l.map(\.x2).max()!, l.map(\.y2).max()!) }
}

struct Spot: Equatable, Codable { var x: Double, y: Double }

struct Face: Equatable, Codable { var p: Double; var box: Box; var at: [Spot] } // at: 왼눈, 오른눈, 코, 입꼬리 둘 (화면에서 왼쪽부터)

struct Thing: Equatable, Codable {
    var name: String, kind: String, p: Double, box: Box
    var face: Face? = nil
    var big = 0.0, rate = 0.0
    var legs = false, hand = false, many = false, cut = false
}

/// 받침에 맞춰 조사를 고른다: josa("컵", "을", "를") → 컵을
func josa(_ word: String, _ a: String, _ b: String) -> String {
    guard let u = word.unicodeScalars.last?.value, u >= 0xac00, u < 0xac00 + 11172 else { return word + b }
    return word + ((u - 0xac00) % 28 == 0 ? b : a)
}
/// ~으로/로 (ㄹ 받침은 '로')
func toward(_ word: String) -> String {
    guard let u = word.unicodeScalars.last?.value, u >= 0xac00, u < 0xac00 + 11172 else { return word + "로" }
    let t = (u - 0xac00) % 28; return word + (t == 0 || t == 8 ? "로" : "으로")
}

func percentile(_ sorted: [Float], _ q: Double) -> Float { sorted.isEmpty ? 0 : sorted[clamp(Int(Double(sorted.count) * q), 0, sorted.count - 1)] }

/// 줄인 그림. 한 픽셀 4바이트(RGBA)
struct Pixels { var w: Int, h: Int, d: [UInt8]
    func luma() -> [Float] { var g = [Float](repeating: 0, count: w * h); d.withUnsafeBufferPointer { p in for i in 0..<w * h { g[i] = Float(p[i * 4]) * 0.3 + Float(p[i * 4 + 1]) * 0.59 + Float(p[i * 4 + 2]) * 0.11 } }; return g }
}
