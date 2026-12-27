import UIKit

/// 문제가 생겼을 때 볼 기록. 사진 내용은 담지 않는다. 폰 밖으로 보내지 않고, 설정에서 복사할 때만 나간다
enum Log {
    private static let line = DispatchQueue(label: "log")
    private static let url = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0].appendingPathComponent("log.txt")
    private static var rows: [String] = []
    private static var last = ""
    static func start() {
        rows = (try? String(contentsOf: url, encoding: .utf8))?.split(separator: "\n").suffix(150).map(String.init) ?? []; var u = utsname(); uname(&u); let model = withUnsafeBytes(of: &u.machine) { String(decoding: $0.prefix { $0 != 0 }, as: UTF8.self) }
        add("켬 \(model) iOS \(UIDevice.current.systemVersion) 앱 \(Bundle.main.infoDictionary?["CFBundleShortVersionString"] ?? "")")
        NSSetUncaughtExceptionHandler { e in Log.rows.append("멈춤 \(e.name.rawValue) \(e.reason ?? "") \(e.callStackSymbols.prefix(12).joined(separator: " | "))"); try? Log.rows.joined(separator: "\n").write(to: Log.url, atomically: true, encoding: .utf8) }
    }
    static func add(_ s: String) { print(s); let t = Date().formatted(.dateTime.month().day().hour().minute().second()); line.async { if s == last { return }; last = s; rows.append("\(t) \(s)"); if rows.count > 300 { rows.removeFirst(100) }; try? rows.joined(separator: "\n").write(to: url, atomically: true, encoding: .utf8) } }
    static var text: String { line.sync { rows.suffix(120).joined(separator: "\n") } }
}
