import XCTest
// 아이폰 사진 앱에서 사진마다 편집 → 자동 → 완료를 누른다
final class Auto: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.apple.mobileslideshow"), dir = "/tmp/out/"
    func note(_ s: String) { let l = "\(Int(Date().timeIntervalSince1970) % 100000) \(s)\n"; let u = URL(fileURLWithPath: dir + "ui.txt"); if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(l.data(using: .utf8)!); try? h.close() } else { try? l.write(to: u, atomically: true, encoding: .utf8) } }
    func see(_ n: String) { try? app.debugDescription.write(toFile: dir + n + ".txt", atomically: true, encoding: .utf8); try? app.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: dir + n + ".png")) }
    @discardableResult func tap(_ names: [String], _ wait: Double = 4) -> Bool {
        let end = Date().addingTimeInterval(wait)
        repeat { for n in names { let b = app.buttons[n].firstMatch; if b.exists && b.isHittable { b.tap(); return true } }; usleep(120_000) } while Date() < end
        return false
    }
    func testLook() throws {
        app.launch(); sleep(4); see("0start"); for _ in 0..<4 { if !tap(["Continue", "Not Now", "Skip", "OK", "Close", "Done"], 1.5) { break }; sleep(1) }; see("1library")
        let cells = app.images.allElementsBoundByIndex; note("그림 \(cells.count)"); for (i, c) in cells.suffix(8).enumerated() { note("\(i) \(c.label) \(c.frame) \(c.isHittable)") }
        if let c = cells.last(where: { $0.isHittable && $0.frame.width > 60 }) { c.tap() }; sleep(2); see("2one")
        note("편집 \(tap(["Edit", "Adjust"], 4))"); sleep(3); for _ in 0..<2 { if !tap(["Continue", "Not Now", "OK", "Got It"], 1) { break } }; see("3edit")
        note("자동 \(tap(["Auto", "Auto Enhance", "Enhance"], 4))"); sleep(2); see("4auto")
        note("완료 \(tap(["Done", "Save"], 4))"); sleep(3); see("5done")
    }
}
