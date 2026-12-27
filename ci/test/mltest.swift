import CoreML
import Foundation
struct V: Decodable { let step: Int, n: Int, v: [Double] }
let dir = URL(fileURLWithPath: CommandLine.arguments[1]), T = try JSONDecoder().decode([String: [String: V]].self, from: Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[2])))
for units in [MLComputeUnits.cpuOnly, .all] { for name in T.keys.sorted() {
    let c = MLModelConfiguration(); c.computeUnits = units; let m = try MLModel(contentsOf: dir.appendingPathComponent(name + ".mlmodelc"), configuration: c), shape = m.modelDescription.inputDescriptionsByName["x"]!.multiArrayConstraint!.shape.map(\.intValue), a = try MLMultiArray(shape: shape.map { NSNumber(value: $0) }, dataType: .float32)
    a.withUnsafeMutableBytes { p, _ in let f = p.bindMemory(to: Float.self); if name == "rank" { for i in 0..<f.count { f[i] = Float(sin(Double(i) * 0.37)) * 1.2 } } else { let h = shape[2], w = shape[3]
        for c in 0..<3 { for y in 0..<h { for x in 0..<w { let X = Double(x), Y = Double(y), C = Double(c), v = 0.45 + 0.25 * sin(0.05 * X * (C + 1) + 0.3) * cos(0.033 * Y + C) + 0.2 * (floor(X / 40) + floor(Y / 56)).truncatingRemainder(dividingBy: 2); f[(c * h + y) * w + x] = Float(name == "detect" || name == "face" ? v * 255 : (v - 0.45) / 0.225) } } } } }
    let input = try MLDictionaryFeatureProvider(dictionary: ["x": MLFeatureValue(multiArray: a)]); var r = try m.prediction(from: input); let t = Date(); for _ in 0..<5 { r = try m.prediction(from: input) }; let ms = Date().timeIntervalSince(t) * 200
    var worst = 0.0, rel = 0.0; for (k, e) in T[name]! { let s = MLShapedArray<Float>(converting: r.featureValue(for: k)!.multiArrayValue!).scalars; if s.count != e.n { print("크기 다름", name, k, s.count, e.n) }; let top = e.v.map(abs).max()!; for (i, v) in e.v.enumerated() { let d = abs(Double(s[i * e.step]) - v); worst = max(worst, d); rel = max(rel, d / max(top, 1e-3)) } }
    print(units == .all ? "all" : "cpu", name, String(format: "최대 차이 %.4f (%.2f%%)  %.1fms", worst, rel * 100, ms)) } }
