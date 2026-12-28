import XCTest
// 카메라 허용 창: 사파리, 홈 화면 아이콘, 설정을 바꾼 뒤
final class Ask: XCTestCase {
    let dir = "/tmp/out/", link = URL(string: "https://jg0615121-source.github.io/gudo-camera/")!
    let safari = XCUIApplication(bundleIdentifier: "com.apple.mobilesafari"), home = XCUIApplication(bundleIdentifier: "com.apple.springboard"), set = XCUIApplication(bundleIdentifier: "com.apple.Preferences"), web = XCUIApplication(bundleIdentifier: "com.apple.webapp")
    var n = 0
    func note(_ s: String) { let l = "\(Int(Date().timeIntervalSince1970) % 100000) \(s)\n"; let u = URL(fileURLWithPath: dir + "ui.txt"); if let h = try? FileHandle(forWritingTo: u) { h.seekToEndOfFile(); h.write(l.data(using: .utf8)!); try? h.close() } else { try? l.write(to: u, atomically: true, encoding: .utf8) } }
    func shot(_ s: String) { try? XCUIScreen.main.screenshot().pngRepresentation.write(to: URL(fileURLWithPath: dir + String(format: "%02d-", n) + s + ".png")); n += 1 }
    func see(_ a: XCUIApplication, _ s: String) { try? a.debugDescription.write(toFile: dir + s + ".txt", atomically: true, encoding: .utf8) }
    func find(_ a: XCUIApplication, _ names: [String]) -> XCUIElement? { for x in names { for e in a.descendants(matching: .any).matching(NSPredicate(format: "label == %@ OR identifier == %@", x, x)).allElementsBoundByIndex where e.isHittable { return e } }; return nil }
    @discardableResult func go(_ a: XCUIApplication, _ names: [String], wait: Double = 5, swipe: Int = 0) -> Bool {
        let end = Date().addingTimeInterval(wait); var left = swipe
        repeat { if let e = find(a, names) { e.tap(); return true }; if left > 0 { a.swipeUp(); left -= 1 }; usleep(300_000) } while Date() < end || left > 0
        note("못 찾음 \(names)"); return false
    }
    func asked(_ a: XCUIApplication, _ secs: Double) -> Bool { let end = Date().addingTimeInterval(secs); repeat { if a.buttons["허용"].firstMatch.exists || a.buttons["Allow"].firstMatch.exists { return true }; usleep(300_000) } while Date() < end; return false }
    func icon() -> XCUIElement { home.icons["구도 카메라"].firstMatch }
    func openIcon(_ s: String) -> Bool { // 아이콘으로 새로 켜서 허용 창이 뜨는지
        web.terminate(); sleep(2); XCUIDevice.shared.press(.home); sleep(2); guard icon().waitForExistence(timeout: 6) else { note("아이콘 없음"); see(home, "home"); shot("아이콘없음"); return false }
        icon().tap(); sleep(4); let a = asked(web, 8); note("\(s): 허용 창 \(a ? "뜸" : "안 뜸"), 상태 \(web.state.rawValue)"); shot(s); if n < 14 { see(web, "web\(n)") }; return a
    }
    func testAll() throws {
        continueAfterFailure = true; safari.launch(); sleep(3); shot("사파리"); for x in ["계속", "Continue", "지금 안 함", "Not Now", "닫기"] { if let e = find(safari, [x]) { e.tap(); sleep(1) } }
        XCUIDevice.shared.system.open(link); sleep(6); note("사파리 첫 방문: 허용 창 \(asked(safari, 12) ? "뜸" : "안 뜸")"); shot("사파리첫방문"); see(safari, "safari1")
        go(safari, ["허용", "Allow"]); sleep(6); shot("사파리허용뒤"); see(safari, "safari2")
        // 홈 화면에 추가
        if go(safari, ["더 보기", "추가 메뉴", "MoreMenuButton", "More"]) { sleep(1); shot("더보기"); see(safari, "more") }
        go(safari, ["공유", "공유하기", "Share", "ShareButton"]); sleep(2); shot("공유"); see(safari, "share")
        if !go(safari, ["홈 화면에 추가", "Add to Home Screen"], wait: 3, swipe: 3) { go(safari, ["더 보기", "More"]); sleep(1); go(safari, ["홈 화면에 추가", "Add to Home Screen"], wait: 3, swipe: 3) }
        sleep(2); shot("홈화면추가"); see(safari, "add"); go(safari, ["추가", "Add"]); sleep(3); shot("추가뒤")
        let a1 = openIcon("아이콘첫실행"); if a1 { go(web, ["허용", "Allow"]); sleep(5); shot("아이콘허용뒤") }
        let a2 = openIcon("아이콘다시실행"); if a2 { go(web, ["허용", "Allow"]); sleep(3) }; web.terminate()
        // 설정 → 앱 → Safari → 카메라 → 허용
        set.launch(); sleep(3); shot("설정"); see(set, "set1"); go(set, ["앱", "Apps"], wait: 3, swipe: 8); sleep(2); shot("설정앱"); go(set, ["Safari"], wait: 3, swipe: 12); sleep(2); shot("설정사파리"); see(set, "set2")
        go(set, ["카메라", "Camera"], wait: 3, swipe: 10); sleep(2); shot("설정카메라"); see(set, "set3"); go(set, ["허용", "Allow"]); sleep(1); shot("설정허용"); see(set, "set4"); set.terminate()
        _ = openIcon("바꾼뒤1"); _ = openIcon("바꾼뒤2")
        XCUIDevice.shared.system.open(link); sleep(5); note("바꾼 뒤 사파리: 허용 창 \(asked(safari, 6) ? "뜸" : "안 뜸")"); shot("바꾼뒤사파리"); note("끝")
    }
}
