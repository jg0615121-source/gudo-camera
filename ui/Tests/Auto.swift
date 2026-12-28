import XCTest
// 아이폰 사진 앱에서 사진마다 편집 → 자동 → 완료를 누른다
final class Auto: XCTestCase {
    let app = XCUIApplication(bundleIdentifier: "com.apple.mobileslideshow"), dir = "/tmp/out/"
    func note(_ s: String) { let l = "\(Int(Date().timeIntervalSince1970) % 100000) \(s)\n"; let u = URL(fileURLWithPath: dir + "ui.txt"); if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(l.data(using: .utf8)!); try? h.close() } else { try? l.write(to: u, atomically: true, encoding: .utf8) } }
    func see(_ n: String) { try? app.debugDescription.write(toFile: dir + n + ".txt", atomically: true, encoding: .utf8) }
    @discardableResult func tap(_ names: [String], _ wait: Double = 4) -> Bool {
        let end = Date().addingTimeInterval(wait)
        repeat { for n in names { let b = app.buttons[n].firstMatch; if b.exists && b.isHittable { b.tap(); return true } }; usleep(120_000) } while Date() < end
        return false
    }
    func photos() -> [XCUIElement] { app.images.matching(NSPredicate(format: "label BEGINSWITH 'Photo,'")).allElementsBoundByIndex }
    func press(_ e: XCUIElement) { e.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
    func testAll() throws {
        let many = Int(ProcessInfo.processInfo.environment["MANY"] ?? "3") ?? 3; app.launch(); note("안내 닫기 \(tap(["Continue", "Not Now"], 14))"); sleep(2)
        let l = photos(); note("사진 \(l.count)"); guard let c = l.last else { return }; press(c); if !app.buttons["Edit"].firstMatch.waitForExistence(timeout: 8) { tap(["Continue", "Not Now", "OK"], 3); if let c = photos().last { press(c) } }; var again = 0, done = 0, bad = 0
        for i in 0..<many {
            guard tap(["Edit"], 10) else { note("\(i) 편집 단추 없음"); if bad == 0 { see("lost\(i)") }; bad += 1; for n in ["Continue", "OK", "Cancel", "Discard Changes", "Discard"] { if tap([n], 0.5) { sleep(1) } }; if bad > 12 { break }; app.swipeRight(velocity: .fast); sleep(1); continue }
            let s = app.sliders["Enhancements"].firstMatch, d = app.buttons["Done"].firstMatch; guard s.waitForExistence(timeout: 12) else { note("\(i) 조절 없음"); see("edit\(i)"); tap(["Cancel"], 2); bad += 1; if bad > 6 { break }; continue }
            let v = s.value as? String ?? ""; if !v.contains("Off") { note("\(i) 이미 \(v)"); again += 1; tap(["Cancel"], 4); if again > 2 { break }; app.swipeRight(velocity: .fast); sleep(1); continue }
            press(s); let end = Date().addingTimeInterval(9); while Date() < end && !d.isEnabled { usleep(150_000) }; let w = s.value as? String ?? ""; if d.isEnabled { d.tap(); done += 1 } else { note("\(i) 안 바뀜 \(w)"); tap(["Cancel"], 3) }
            _ = app.buttons["Edit"].firstMatch.waitForExistence(timeout: 12); if i < 3 || i % 20 == 0 { note("\(i) \(v) → \(w)") }; app.swipeRight(velocity: .fast); usleep(700_000)
        }
        note("끝 \(done)"); sleep(5)
    }
}
